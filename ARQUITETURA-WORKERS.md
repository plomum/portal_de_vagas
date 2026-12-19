# Arquitetura Workers — people.plomum.com

Data: 2026-12-19. Decisão executada, não proposta.

## Problema medido

- Limite de startup do Workers: **1 segundo** para parse + execução do
  global scope, em qualquer plano. Rejeição no deploy: erro **10021**
  ("Script startup exceeded CPU time limit").
  Fonte: https://developers.cloudflare.com/workers/platform/limits/
- O Harly via OpenNext gera um handler de servidor de ~56 MB e um
  middleware de ~7,8 MB. Com o bundling padrão, o wrangler funde tudo num
  módulo único de ~58–61 MB. Dynamic `import()` dentro desse módulo é
  apenas um wrapper: o arquivo inteiro é parseado no startup. Resultado:
  três deploys rejeitados com 10021, mesmo após lazy load no código-fonte.
- Limite de upload: 64 MiB não comprimido. O bundle fundido tinha
  61.076 KiB; qualquer divisão precisava caber nesse teto também.

## Alternativas avaliadas

1. **Poda agressiva de features** (MCP, SCIM, esign/PDF, IA, demo):
   reduziria o handler, mas o núcleo Next.js + rotas restantes continuaria
   na casa das dezenas de MB num módulo único. Parse de dezenas de MB não
   cabe em 1 s com folga, e o custo é perder feature. Rejeitada como
   solução principal; podas pontuais já feitas antes (snapshot de modelos
   de IA, catálogos de e-mail) permanecem.
2. **Múltiplos Workers por rota** (público / staff / jobs) com service
   bindings: service bindings são zero-custo e sem latência adicional
   (https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/),
   mas o Harly é um monolito Next.js: separar rotas exige dois builds do
   mesmo app, cada um com seu handler de dezenas de MB, o mesmo problema
   de startup em cada Worker, sessão/cookies compartilhados no mesmo
   domínio, e deploy coordenado. Não resolve a causa; multiplica a
   operação. Rejeitada agora; ver "Fase 2" abaixo.
3. **Divisão de módulos dentro do Worker** (escolhida): o handler OpenNext
   sobe como **módulos adicionais não-bundled**
   (`find_additional_modules` + `rules`), mecanismo oficial da Cloudflare
   para lazy loading de arquivos grandes: o arquivo só é carregado e
   executado quando importado
   (https://developers.cloudflare.com/workers/wrangler/bundling/).
   O entry importa o handler dentro da primeira requisição, onde o
   orçamento de CPU é `limits.cpu_ms` (300.000 ms, Workers Paid), não o
   1 s de startup.

## Arquitetura alvo executada

Um Worker de aplicação, módulos divididos, isolamento onde já existia:

| Peça | Onde roda | Startup |
| --- | --- | --- |
| Entry `apps/web/worker.js` (312 KB) | global scope | parse imediato, ~66 ms medidos localmente |
| Middleware OpenNext (5,3 MB minificado) | módulo adicional | primeiro `import()` na requisição |
| Handler Next.js (52,8 MB minificado) | módulo adicional | primeiro `import()` na requisição |
| Jobs (19) | Durable Object `HarlyJob` + cron 1 min | classe no entry, banco via dynamic import |
| Realtime | Durable Object `HarlyRealtime` | classe no entry |
| Assets (locales, fonte, pdfjs, estáticos) | Workers Assets | fora do script |
| Banco | Supabase Postgres (session pooler, TLS verificado) | conexão por requisição com escopo |
| Arquivos | R2 via API S3 | — |
| E-mail | Resend (webhook de eventos) | — |

Rotas: todas no mesmo Worker e domínio `people.plomum.com`.
Staff (`/dashboard*`, `/settings*`, `/admin*`, `/account*`,
`/onboarding*`) atrás de Cloudflare Access (Google METADAX,
@plomum.com/@plomum.com.br) mais o login do Harly. Público (vagas,
candidatura, portal do candidato, `/api/*`, `/login`) sem Access, com
Turnstile fail-closed no formulário e rate limit em banco.
Auth/sessão: Better Auth no próprio app, cookie no domínio único; sem
divisão de Workers não há sessão para compartilhar entre serviços.

Detalhes que fazem a divisão funcionar (todos verificados em runtime
local com workerd, não só dry-run):

- Entry na raiz do `base_dir` (`apps/web/worker.js`): o especificador
  `./.open-next/worker.js` precisa resolver dentro do registro de
  módulos enviados. Com entry em `cloudflare/`, `../.open-next/...`
  escapa da raiz e o runtime responde "Module not found".
- Duas regras ESModule: a primeira encontra os arquivos sob `base_dir`
  (lista estreita da cadeia de import, nunca `.open-next/**`, que
  somaria ~210 MB); a segunda casa com o especificador como escrito no
  entry, que é como o wrangler decide externalizar em vez de fundir.
  `fallthrough: true` na primeira é obrigatório.
- Cadeia completa de módulos declarada: worker OpenNext, `cloudflare/*.js`
  e `*.mjs` (inclui `next-env.mjs`), middleware + `open-next.config.mjs`,
  durable-objects do OpenNext, handler do servidor. Faltar um elo só
  aparece em runtime; por isso o teste local é obrigatório antes do push.
- Shim de `require` no entry (`createRequire`): o handler contém
  chamadas CommonJS que o bundler mascarava; sem bundle, `require` não
  existe em ESM.
- Minificação pós-build dos dois handlers em `cloudflare/build.sh`:
  módulos adicionais sobem sem passar pelo minify do wrangler. Sem isso
  o upload ficava a ~200 KiB do teto de 64 MiB; com isso, ~6 MB de folga.
- Guarda em `cloudflare/check-package.sh`: falha se o módulo entry
  passar de 2 MiB ou se o handler não estiver como módulo separado.
  Regressão de startup quebra no check, não no deploy.

## Medições (2026-12-19, build local idêntico ao da Cloudflare)

- Antes: script único 61.076 KiB, deploy rejeitado 10021 (3 vezes).
- Depois: upload total **59.580 KiB** / gzip 16.955 KiB (teto 65.536 KiB);
  entry **312.431 bytes**; 12 módulos.
- Startup local (`wrangler check startup`): janela de **66,5 ms**,
  ativo 49,5 ms, contra limite de 1.000 ms. CPU local difere da
  Cloudflare; a ordem de grandeza é a evidência, o deploy confirma.
- Runtime local (workerd): `GET /api/health/live` → 200
  `{"status":"ok"}`; primeira requisição paga o parse do handler
  (~3–4,5 s locais), seguintes respondem em dezenas de ms. Cold start
  maior por isolate é o custo aceito; orçamento de CPU por requisição
  é 300 s no plano pago.
- Raiz `/` local retorna 500 apenas por não haver Postgres local
  (ECONNREFUSED), comportamento esperado fora de produção.

## Deploy e rollback

- Deploy: push em `plomum/portal_de_vagas` main dispara o build da
  Cloudflare (build `pnpm build:workers`, deploy `pnpm deploy:workers`,
  que roda o check-package antes). Segredos ficam no Worker e sobrevivem
  a deploys; vars públicas declaradas no wrangler.
- Rollback: versões anteriores do Worker ficam disponíveis no painel /
  `wrangler rollback`. Como nada publicou ainda além do script padrão,
  o primeiro deploy bem-sucedido vira a primeira versão boa conhecida;
  registrar o ID da versão após publicar.
- Banco: migrations são passo separado do deploy do Worker e precisam
  rodar antes do primeiro cadastro (ver VALIDACAO-SUPABASE.md).

## Fase 2 (só se o tamanho voltar a pressionar)

Extrair para Worker separado via service binding, nesta ordem:
MCP (`/mcp`), esign/PDF e superfícies de IA. São rotas de baixo volume,
sem sessão de navegador, e o Worker alvo pode não ter rota pública
(só binding). Staff não se separa: duplicaria o handler e a sessão sem
ganho. Jobs já estão isolados em Durable Objects; mover o cron para um
Worker próprio só se o entry crescer.
