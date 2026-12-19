# Validação de segurança e E2E — people.plomum.com

Data: 2026-12-19. Escopo: código em `~/workspace/harly-mirror` (Harly v0.6.2 +
branding Plomum + config Workers), wrangler raiz/`apps/web`/`deploy/people-plomum`,
e uma sondagem HTTP somente-leitura ao domínio. Nenhum segredo foi lido ou exposto.
A suíte E2E **não foi executada contra produção** porque o portal ainda não está
servindo no domínio principal (achado C1); está pronta para rodar.

## Estado observado em produção (sondagem 2026-12-19 13:34 -03)

- `https://people.plomum.com/` → **301 para `https://people.plomum.com.br/`**
  (host errado; explica o webhook do Resend falhando com 301).
- `https://people.plomum.com.br/` → sem resposta útil na sondagem.
- `portal-de-vagas.metadax-ltda.workers.dev` → 404 (subdomínio workers.dev
  desligado, correto).

## Achados por severidade

### Crítico

**C1. Redirect 301 de people.plomum.com para people.plomum.com.br.**
Existe regra de redirect na zona plomum.com (provavelmente "www→apex" ou
similar aplicada ao subdomínio) capturando `people`. Enquanto existir, o
custom domain do Worker nunca recebe tráfego, o webhook do Resend recebe 301
(Resend não segue redirect em POST) e magic links apontam para host que não
serve. **Correção:** na zona plomum.com, excluir `people.plomum.com` das
Redirect Rules / Bulk Redirects / Page Rules; depois confirmar que o custom
domain `people.plomum.com` está anexado ao Worker portal-de-vagas. Os
redirects planejados são o inverso: `vagas.plomum.com.br` e
`pessoas.plomum.com.br` → `people.plomum.com` (301 preservando path/query).
O teste `gotoSameHost` da suíte E2E pega exatamente isso.

### Alto

**A1. Cloudflare Access ainda não configurado nas rotas admin.**
Decisão registrada: Access com Google METADAX, só @plomum.com/@plomum.com.br,
enquanto não há OIDC/SAML da Plomum. Hoje a única barreira é o login do
próprio Harly (Better Auth). **Correção:** criar aplicação Access
self-hosted para `people.plomum.com/dashboard*`, `/settings*`, `/admin*`,
`/account*`, `/people*`, `/onboarding*` (prefixos staff de
`apps/web/src/lib/proxy-routes.ts`), política Allow por domínio de e-mail
plomum.com/plomum.com.br via IdP Google METADAX. **Não** proteger `/`,
`/jobs*`, `/board*`, `/apply*`, `/portal*`, `/api/*` (candidatos, webhooks,
cron e API pública quebrariam). Atenção: `/login` fora do Access (senão o
candidato confunde) ou dentro, decisão de UX; recomendado fora, com o
dashboard atrás. O teste "rota admin sem sessão" aceita login ou Access.

**A2. Arquivo de segredos fora do .gitignore.**
`segredos-people-plomum.env` está untracked e **não** é ignorado pelo
`.gitignore` (que cobre `.env*`, não `segredos-*.env`). Um `git add .`
descuidado publica as cinco chaves aleatórias. **Correção:** adicionar
`segredos-*.env` ao `.gitignore` do fork e apagar o arquivo local depois de
guardar os valores no cofre de senhas (especialmente `AI_ENCRYPTION_KEY`,
que nunca pode mudar depois de usada).

**A3. Captcha/Turnstile não configurado → formulário público sem anti-bot.**
`verifyCaptchaToken` retorna `true` quando não há provider configurado
(fail-open por desenho, para self-host). Sem Turnstile, candidatura e
presign de currículo dependem só de rate limit por IP. **Correção:** criar
widget Turnstile para people.plomum.com e configurar
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` (var) + `TURNSTILE_SECRET_KEY` (secret),
ou as chaves nas configurações do workspace. É gratuito e nativo da
Cloudflare. Depois disso o comportamento vira fail-closed.

### Médio

**M1. CSP enforced é mínima; script-src só em Report-Only.**
`next.config.ts` aplica CSP enforced apenas com `frame-ancestors 'self'`,
`object-src 'none'`, `base-uri 'self'`; a política estrita
(`default-src/script-src 'unsafe-inline'`) é Report-Only, sem endpoint de
coleta. Headers presentes e bons: HSTS 1 ano + includeSubDomains (sem
preload no app; a borda já manda preload), nosniff, X-Frame-Options
SAMEORIGIN, Referrer-Policy strict-origin-when-cross-origin,
Permissions-Policy camera/mic/geo desligados. **Correção (pós-lançamento):**
coletar violações Report-Only por 1–2 semanas e promover script-src com
nonce via proxy; adicionar `report-to`/`report-uri`. Não bloquear o go-live.

**M2. IP do cliente vem de x-forwarded-for, não de cf-connecting-ip.**
`client-ip.ts` caminha o XFF da direita para a esquerda. Atrás da Cloudflare
isso funciona (a borda anexa o IP real à direita), mas `cf-connecting-ip` é
a fonte autoritativa e imune a XFF forjado em qualquer topologia.
**Correção:** preferir `cf-connecting-ip` quando presente (mudança pequena,
com teste). Impacta rate limit, allowlist de IP e auditoria.

**M3. Signup público aberto com verificação de e-mail não exigida.**
Better Auth com `emailAndPassword.enabled: true`,
`requireEmailVerification: false`, senha mínima 8. A criação de organização
é bloqueada após o setup (hook), então conta nova não vira workspace, mas
contas órfãs podem ser criadas em massa (spam/abuso de e-mail de reset).
**Correção:** após o setup inicial, avaliar `disableSignUp: true` ou
restringir por convite; subir senha mínima para 12; ligar verificação de
e-mail quando o Resend estiver verificado. Com Access (A1) o risco cai.

**M4. Sessão longa (30 dias) e cookieCache de 5 min.**
Aceitável para ATS interno, mas revogação demora até 5 min no cache.
**Correção:** reduzir `expiresIn` para 7 dias para papéis admin, ou manter
conscientemente. 2FA/passkey já existem e podem ser exigidos por workspace
(`require2fa`) — **ligar para o workspace Plomum** no primeiro acesso.

**M5. Superfície /api pública é grande por desenho; conferir cada uma.**
`PUBLIC_PATHS` libera `/api/public`, `/api/v1` (auth por API key na rota),
`/api/scim` (bearer), `/mcp` + OAuth, `/api/webhooks` (assinatura),
`/api/cron` (CRON_SECRET, desabilitado se ausente), `/api/updater`,
`/api/metrics` (METRICS_TOKEN, 401 sem token — confirmado no código),
`/api/health/*` (expõe versão e contagem do outbox de e-mail em
`/api/health/ready` — baixo risco, mas é fingerprint), `/api/storage/presign`
e `/api/storage/upload` e `/api/applications/resume/presign` (rate limit +
token de upload; validar tamanho/tipo no go-live), `/embed/widget.js`
(CORS `*`, por desenho), `/api/pdfjs` (asset público). Deny-by-default no
proxy para o resto de `/api` e `/uploads` — bom. **Correção:** rodar a
suíte `05-seguranca-headers` no go-live; considerar desligar `/mcp` e SCIM
se a Plomum não for usar (menos superfície), e proteger `/api/health/ready`
detalhado atrás de token mantendo `/live` público.

### Baixo / informativo

- **B1. Sourcemaps:** desligados em três camadas (`upload_source_maps:
  false` nos wrangler, `--no-upload-source-maps` nos scripts,
  `productionBrowserSourceMaps: false`). Conforme manual Plomum §17. OK.
- **B2. Segredos fora do repo:** wrangler só tem vars públicas (bucket,
  endpoint R2, e-mail admin, remetente). `.env.example` com placeholders.
  `git ls-files` sem `.env` real. Exceção é A2 (arquivo local).
- **B3. Setup inicial:** bem protegido — `HARLY_SETUP_SECRET` comparado em
  tempo constante, claim com TTL 15 min, cookie `__Host-` HttpOnly
  SameSite=Strict, rate limit 10/min por IP, 410 após concluído, e-mail do
  admin fixo por env. Após concluir o setup, remover/rotacionar
  `HARLY_SETUP_SECRET` do Worker.
- **B4. Rate limiting:** store em banco (`RATE_LIMIT_STORE=database`,
  correto para Workers), login throttle dedicado, limites nas rotas
  públicas (apply, presign, image, setup). Falta limite na borda:
  **correção barata** — regra de Rate Limiting da Cloudflare (plano
  gratuito permite 1 regra) para `/api/auth/*` e `/api/public/*`, e Bot
  Fight Mode ligado na zona.
- **B5. Webhook Resend:** verificação de assinatura presente, 401 genérico,
  segredo via env. Único webhook (limite do plano) é o de eventos — certo.
  Re-testar entrega após corrigir C1.
- **B6. Wrangler:** `compatibility_date 2026-11-27`, nodejs_compat,
  cpu_ms 300000 (Workers Paid), observability ligada, minify, cron 1 min,
  DOs com migration v1, Images, self-reference. Sem `workers_dev`/
  `preview_urls` explícitos no config — o painel desligou o subdomínio;
  **correção:** declarar `"workers_dev": false, "preview_urls": false`
  nos dois wrangler.jsonc para o deploy nunca reabrir por acidente.
  Preview URLs, se um dia ligadas, furam o Access do domínio principal.
- **B7. DATABASE_URL:** Worker exige `sslmode=verify-full`, senão 503 em
  tudo (fail-closed, bom). Confirmar o parâmetro na string salva.
- **B8. CORS `*`** em API pública/embed/MCP OAuth: por desenho, sem
  credenciais. OK.
- **B9. Trusted origins** do Better Auth = só HARLY_URL (+ dev). OK;
  redirects de vagas/pessoas não devem virar origem de auth.

## Checklist Cloudflare (painel) para o go-live

1. Remover redirect que captura `people.plomum.com` (C1) e confirmar custom domain no Worker.
2. Redirects 301: `vagas.plomum.com.br/*` e `pessoas.plomum.com.br/*` → `people.plomum.com/$1`.
3. Cloudflare Access nas rotas staff (A1), IdP Google METADAX, domínios plomum.com/plomum.com.br.
4. Turnstile no formulário de candidatura (A3).
5. Bot Fight Mode + 1 regra de rate limiting na borda para `/api/auth/*` (B4).
6. SSL/TLS Full (Strict), Always Use HTTPS, HSTS na zona (já presente na sondagem).
7. WAF managed rules (free) ligadas; Security Level médio.
8. Declarar `workers_dev:false`/`preview_urls:false` no wrangler (B6) no próximo commit.
9. Após setup: rotacionar/remover `HARLY_SETUP_SECRET`, exigir 2FA no workspace, apagar arquivo local de segredos (A2/B3).

## Suíte E2E Playwright — `e2e-people/`

56 testes (28 × desktop/mobile), somente leitura por padrão. Validada com
`playwright test --list` (deps instaladas localmente); **não executada**
contra produção por causa de C1 e por não haver navegador baixado nesta
máquina. Para rodar quando o portal estiver no ar:

```bash
cd ~/workspace/harly-mirror/e2e-people
npm install
npm run install:browsers
npm test            # https://people.plomum.com, desktop + mobile
npm run report
```

Cobertura: home/carreiras, lista e página de vaga (skip limpo sem vaga
publicada), formulário com validação sem submeter, candidatura de teste
marcada só com `E2E_SUBMIT_APPLICATION=1`, axe WCAG 2.1 AA (falha em
serious/critical, anexa JSON), foco de teclado, pt-BR, login admin com
credencial errada, `/dashboard` e `/portal/dashboard` sem sessão, tela de
magic link sem disparar e-mail, setup com token errado, rolagem horizontal,
orçamento de tempo da home, health live/ready, headers de segurança,
cookies, APIs recusando anônimo, cron/webhook sem segredo, sem
sourcemap/`.env`, HTTP→HTTPS no mesmo host.

## Ordem sugerida

C1 (redirect) → deploy responder em people.plomum.com → setup inicial →
A1 Access + A3 Turnstile + B4 borda → rodar E2E completo → publicar vagas
de estágio → rodar E2E de novo (testes de vaga saem do skip) → M1/M2/M3
como hardening pós-lançamento.
