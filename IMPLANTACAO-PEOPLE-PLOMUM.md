# Implantação people.plomum.com — Harly em Cloudflare Workers + PostgreSQL gratuito

Data: 2026-12-19 · Código: Harly v0.6.2 (clone local = fork `plomum/portal_de_vagas`)
Decisão de Pedro: Cloudflare Workers + Postgres gratuito. Domínio principal **people.plomum.com**;
secundários **vagas.plomum.com.br** e **pessoas.plomum.com.br** redirecionando (301) para o principal.
Escopo desta preparação: nenhum deploy feito, nenhuma conta criada, nenhum segredo exposto.

## ⚠️ Correção de rota importante: Hyperdrive NÃO entra

A decisão foi "Workers + Hyperdrive + Postgres gratuito", mas a documentação do próprio Harly
(`apps/docs/deployment/cloudflare.mdx`, linha 15) diz o contrário:

> "Harly uses session-level locks and PostgreSQL notifications. Transaction poolers,
> including Hyperdrive, cannot preserve those behaviors."

O Harly depende de advisory locks de sessão, `FOR UPDATE SKIP LOCKED` e `LISTEN/NOTIFY`
(realtime, filas, scheduler). Hyperdrive é pooler transacional: quebra esses comportamentos.
O caminho oficial preview (`apps/docs/deployment/cloudflare-workers.mdx`) é:

- **Worker** (Next.js via OpenNext) conectando **direto** ao PostgreSQL, endpoint direto ou
  **session pooler** (porta 5432), com `sslmode=verify-full` — o `worker.js` recusa subir
  sem TLS verificado (responde 503).
- **Durable Objects** `HarlyJob` (scheduler, 19 jobs) e `HarlyRealtime` (live updates).
- **Cron Trigger** de 1 minuto que semeia os alarms dos Durable Objects.
- **Cloudflare Images** (binding `HARLY_IMAGES`) para conversão de imagens.
- **R2 privado via API S3** para currículos/anexos (não é binding R2; é `S3_*`).
- **Resend** para e-mail (SMTP/nodemailer não funciona em Workers).

Custo e esforço são os mesmos da estimativa anterior; só cai o Hyperdrive do desenho.
Latência Worker→Postgres fica mitigada escolhendo região próxima (Supabase São Paulo).

## ⚠️ Workers Paid é obrigatório (US$ 5/mês)

O `wrangler.jsonc` do upstream define `limits.cpu_ms: 300000` e a documentação pede
"Cloudflare account with Workers Paid and Images". No plano gratuito o limite é 10 ms de
CPU por requisição — o Harly não roda. Conta atual da Plomum/METADAX está no Free.
**Custo realista: US$ 5/mês (Workers Paid) + Postgres gratuito + R2 centavos + Resend
gratuito até 3 mil e-mails/mês ≈ R$ 27–35/mês.** Images tem cota no plano pago;
confirmar no painel ao habilitar.

## Arquivos preparados (sem segredos)

Em `deploy/people-plomum/`:

| Arquivo | O quê |
|---|---|
| `wrangler.jsonc` | Config do Worker `people-plomum`: main `cloudflare/worker.js`, assets `.open-next/assets`, self-reference, custom domain `people.plomum.com`, cron `* * * * *`, Images, Durable Objects + migration v1, vars públicas (HARLY_URL, app/org name, EMAIL_FROM). Copiar para `apps/web/wrangler.jsonc` no fork antes do deploy. |
| `redirect-worker.js` | Worker mínimo: 301 de vagas/pessoas.plomum.com.br preservando caminho e query. |
| `wrangler.redirect.jsonc` | Config do Worker `people-plomum-redirect` com os dois custom domains. Alternativa: Redirect Rules/Bulk Redirects no painel, sem Worker. |

## Variáveis e segredos do Worker

Públicas (já no `wrangler.jsonc`, em `vars`): `STORAGE_PROVIDER=s3`,
`RATE_LIMIT_STORE=database`, `HARLY_URL=https://people.plomum.com`,
`HARLY_APP_NAME`, `HARLY_ORG_NAME`, `EMAIL_FROM`.

Segredos via `wrangler secret put <NOME>` (nunca no repo, nunca no build —
o `build.sh` usa fixtures próprias):

| Segredo | Origem |
|---|---|
| `DATABASE_URL` | Supabase/Neon: endpoint direto ou session pooler 5432 + `sslmode=verify-full` |
| `BETTER_AUTH_SECRET` | Gerar: `openssl rand -base64 32` |
| `AI_ENCRYPTION_KEY` | Gerar: `openssl rand -base64 32` (32 bytes base64; uma vez setada, nunca trocar) |
| `STORAGE_UPLOAD_SECRET` | Gerar: `openssl rand -base64 32` |
| `CRON_SECRET` | Gerar: `openssl rand -base64 32` |
| `HARLY_SETUP_SECRET` | Gerar: `openssl rand -base64 32` |
| `HARLY_INITIAL_ADMIN_EMAIL` | E-mail do primeiro admin (Pedro) |
| `S3_BUCKET` / `S3_REGION=auto` / `S3_ENDPOINT` | Bucket R2 privado + endpoint S3 da conta |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Chave S3 escopada ao bucket (leitura/escrita de objetos) |
| `RESEND_API_KEY` | Conta Resend, domínio verificado |
| `RESEND_WEBHOOK_SECRET` | Opcional: webhook de bounce/complaint do Resend |

Opcionais depois: Turnstile (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`/`TURNSTILE_SECRET_KEY`,
anti-bot no formulário público), OAuth Google/Microsoft/GitHub/LinkedIn.

## Passo a passo de implantação (quando Pedro liberar)

1. **Postgres gratuito** — Supabase (recomendado: região São Paulo, session pooler)
   ou Neon. Projeto dedicado, Data API desligada, SSL enforcement ligado.
   Pegar a URL direta/session (5432), percent-encodar a senha, acrescentar
   `?sslmode=verify-full`. Verificar: conexão TLS de fora funciona.
2. **R2** — bucket privado (ex.: `people-plomum-uploads`), chave S3 escopada ao
   bucket, CORS para a origem `https://people.plomum.com` com `PUT` e headers de
   presigned upload. Verificar: upload/download de teste via API S3.
3. **Resend** — conta, domínio `plomum.com.br` verificado (SPF/DKIM no DNS da
   Cloudflare), remetente `vagas@plomum.com.br`. Verificar: e-mail de teste entregue.
4. **Cloudflare** — habilitar Workers Paid + Images na conta; token de API com
   escopo Workers/DNS das zonas plomum.com e plomum.com.br (ou `wrangler login`).
5. **Poda do bundle** — **feita e verificada localmente em 2026-12-19**
   (ver "Poda do bundle" abaixo; check aprovado com 4.459 KiB de folga) e
   **build** (Node ≥22, pnpm 9.15.0, da raiz do fork):
   ```bash
   pnpm install --frozen-lockfile
   pnpm --filter web build:workers
   pnpm --filter web typecheck
   pnpm --filter web check:workers   # impõe o limite de 64 MiB do upload
   ```
6. **Segredos**: `wrangler secret put` para cada item da tabela acima
   (a partir de `apps/web`, com a config people-plomum no lugar).
7. **Migrations** (ambiente Node confiável, com `DATABASE_URL` de produção no
   ambiente do processo): `pnpm --filter web migrate:workers`.
8. **Deploy**: `pnpm --filter web deploy:workers` (roda o check de pacote e
   `wrangler deploy`). Custom domain `people.plomum.com` cria DNS + certificado.
9. **Redirects**: `wrangler deploy --config deploy/people-plomum/wrangler.redirect.jsonc`
   ou Redirect Rules no painel para vagas/pessoas.plomum.com.br → people.plomum.com.
10. **Primeiro acesso**: `GET /api/health/ready` verde → `/setup` reivindicar o
    owner com `HARLY_SETUP_SECRET` → login do admin → workspace Plomum com marca.
11. **Validação ponta a ponta**: publicar vaga de teste, candidatura sintética com
    currículo (upload privado, download, viewer de PDF), e-mail de confirmação,
    realtime no dashboard, jobs após período ocioso e após redeploy (registros de
    `cron_runs`), sessões simultâneas no Postgres durante os jobs.
12. **Conteúdo**: cadastrar as 7 vagas de estágio (tecnologia, produto, design,
    administrativo, comercial, marketing, segurança da informação) com perguntas
    de triagem; página pública de carreiras com a marca Plomum.
13. **Backup**: export agendado do Postgres + versionamento no R2; restore de
    teste em banco descartável antes de divulgar o portal.

Alternativa de CI: Workers Builds conectado ao fork (raiz do repo, build
`pnpm --filter web build:workers && pnpm --filter web typecheck`, deploy
`pnpm --filter web deploy:workers`), migrations rodadas antes do push que as exige.

## Verificação local do build

- `pnpm install --frozen-lockfile`: **OK** em 3m15s (Node 24.22.1, pnpm 9.15.0).
  Único aviso: módulo nativo `keytar` falhou ao compilar (dependência de ferramenta
  desktop, irrelevante para Workers).
- `pnpm --filter web build:workers`: ver resultado abaixo.

- `pnpm --filter web build:workers`: **build OK** (OpenNext completo,
  `.open-next/worker.js` gerado; ~15 min nesta máquina). Primeira tentativa com
  heap de 4 GB morreu por OOM (limite de 6 GB do ambiente); com
  `NODE_OPTIONS=--max-old-space-size=3072` passou. Avisos apenas de chave
  duplicada em chunk gerado, sem erro.
- `pnpm --filter web check:workers` (antes da poda): **FALHA por margem
  mínima** — upload total **65.767 KiB** contra o limite de **65.536 KiB
  (64 MiB)** da Cloudflare: excede por **231 KiB (0,35%)**, gzip 18.483 KiB.
  O `handler.mjs` sozinho tinha 61.071.615 bytes. Ou seja, do jeito que o
  upstream v0.6.2 está, o deploy seria recusado. **Resolvido pela poda
  abaixo.**
- `typecheck`: tentativa em 2026-12-19 com heap de 3.072 MB foi **morta por
  OOM** (exit 137, ~6,6 min) no limite de 6 GB desta máquina — não é erro de
  tipo conhecido, é falta de memória local. Rodar no CI do fork conforme a
  documentação. O build de produção compilou com sucesso (tipos ignorados
  nesse build por desenho do upstream: `typescript.ignoreBuildErrors` só no
  build Workers, com typecheck separado).

## Poda do bundle (2026-12-19, só local, sem deploy)

**Causa raiz (não era excesso de features):** o desenho do upstream já serve
os catálogos de idioma como static assets (`/_harly/locales/*.json`, injetados
por requisição como `HARLY_CATALOGS` em `cloudflare/worker.js`), mas a
substituição de módulo no `next.config.ts` só casava o import relativo
`./catalogs`. Quatro módulos importavam pelo alias `@/i18n/catalogs`
(`features/career-page/preset-copy.ts`, `preview-messages.ts`,
`widget-strings.ts`, `features/portal/notify.ts`), escapando da substituição
e embutindo os 6 catálogos (~4,4 MB de JSON) no script do Worker.

**Correção aplicada (perda funcional zero — nenhum idioma removido):**

1. `apps/web/next.config.ts` — regex da substituição ampliada para
   `/^(?:\.\/catalogs|@\/i18n\/catalogs)$/`.
2. `apps/web/src/i18n/catalogs-workers.ts` — novo export `catalogs` (Proxy
   preguiçoso sobre `HARLY_CATALOGS`, fallback inglês no prerender Node,
   mesmo comportamento de `messagesFor`), pois `preset-copy.ts` importa
   `catalogs` e a variante Workers só exportava `messagesFor`.
3. `CHANGELOG.md` — bullet em `[Unreleased] > Fixed` (regra do repo).

**Mudanças paralelas presentes na mesma árvore durante o build** (outra
frente de trabalho, não desta poda — branding Plomum People + poda
complementar): stub do snapshot de modelos de IA
(`apps/web/cloudflare/models-snapshot-stub.json`, ~755 KiB, fallback offline;
Workers busca o catálogo vivo), catálogos de e-mail es/de/fr/nl-NL substituídos
pelo inglês no build Workers (~50 KiB; pt-BR e en mantidos), e arquivos de
marca (`globals.css`, `layout.tsx`, `auth-shell.tsx`, `branding.server.ts`,
`career-page/config.ts`+`theme.ts`, `i18n/config.ts`,
`packages/emails/src/templates/*`, `apps/web/public/plomum/`). O tamanho final
abaixo reflete a árvore combinada; a correção de catálogos é a maior parte da
economia (handler: 61.071.615 → 56.273.235 bytes).

**Verificação (2026-12-19, heap 3.072 MB):**

- `pnpm --filter web build:workers`: **OK** (~18,5 min; compile webpack
  12,7 min; só avisos conhecidos de chave duplicada em chunk gerado).
- `pnpm --filter web check:workers`: **APROVADO** — `Total Upload:
  61076.62 KiB / gzip: 17439.41 KiB` contra o limite de 65.536 KiB:
  **folga de 4.459,38 KiB (~4,35 MiB)**, economia de ~4.690 KiB vs. antes.
- Conferência no artefato: strings de de/fr/nl/es ausentes do
  `handler.mjs` (0 ocorrências; en presente como fallback), e os 6 catálogos
  presentes em `.open-next/assets/_harly/locales/` — todos os idiomas seguem
  funcionando via assets, incluindo pt-BR.
- `typecheck`: OOM local (acima); sintaxe dos arquivos alterados validada e
  build de produção OK. Rodar typecheck completo no CI/máquina maior antes
  do deploy.

**Trade-offs/riscos:** nenhum funcional na correção de catálogos (mesmos
textos, servidos de assets como o upstream desenhou; jobs chamam o Worker via
self-reference, então `HARLY_CATALOGS` está presente). Risco residual: código
que leia `catalogs` fora de contexto de requisição no Worker cairia no
fallback inglês do prerender — nenhum chamador atual faz isso
(`presetCopyFor` só roda em páginas do dashboard). A poda complementar
paralela tem trade-off próprio: sem snapshot offline de modelos de IA e
e-mails es/de/fr/nl em inglês no Workers.

**Reverter:** nada foi commitado. `git diff` mostra tudo;
`git checkout -- apps/web/next.config.ts apps/web/src/i18n/catalogs-workers.ts CHANGELOG.md`
reverte esta poda (mas o `next.config.ts`/`CHANGELOG.md` também carregam a
poda complementar paralela — reverter arquivo inteiro desfaz as duas).
Arquivos tocados por esta poda: os 3 acima + este documento.

## O que falta do Pedro

1. **Decisão de custo**: aprovar Workers Paid (US$ 5/mês) + Images na conta
   Cloudflare — sem isso o Harly não roda em Workers. (Alternativas se recusar:
   Oracle Always Free / Hetzner com Docker, já apresentadas.)
2. **Conta Postgres**: criar projeto Supabase (São Paulo) ou Neon e entregar a
   connection string pelo cofre seguro — ou autorizar a criação assistida no
   navegador com o login dele. Nunca colar a senha no chat.
3. **Acesso Cloudflare para deploy**: `wrangler login` assistido ou token de API
   escopado (Workers Scripts edit, DNS edit nas zonas plomum.com/.com.br,
   R2 edit, Images) entregue pelo cofre.
4. **E-mail**: conta Resend + verificação do domínio plomum.com.br (registros
   SPF/DKIM eu preparo; a conta é dele) e confirmação do remetente
   (`vagas@plomum.com.br` proposto).
5. **Admin inicial**: confirmar o e-mail do primeiro administrador
   (`HARLY_INITIAL_ADMIN_EMAIL`).
6. **Marca**: nome público do portal ("Plomum People" proposto) e logo oficial
   para a página de carreiras (usar assinatura oficial, sem redesenho).

Nada foi publicado, nenhuma conta criada, nenhum segredo gerado ou exposto nesta preparação.
