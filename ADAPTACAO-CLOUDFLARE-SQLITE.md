# Harly na Cloudflare com SQLite (D1) — análise de adaptação

Data: 2026-12-19 · Código analisado: clone local de `Vytral/harly` v0.6.2 (commit `407a85a`, 2026-12-11), equivalente ao fork `plomum/portal_de_vagas`.
Escopo: só análise, nenhum código alterado. Decisão de Pedro: Cloudflare + adaptar para SQLite, em vez de PostgreSQL externo.

## Veredito em uma página

**A adaptação para D1/SQLite é viável tecnicamente, mas desproporcional.** Não é trocar o dialeto do ORM: é reescrever a camada de dados de um sistema com **148 tabelas, 173 migrations, 571 arquivos importando `@harly/db`, 115 arquivos com SQL cru via template `sql\`\``, 200 chamadas de transação em 92 arquivos e 740 arquivos de teste** — e depois manter esse fork divergindo do upstream para sempre, perdendo cada correção e feature nova do Harly ou pagando merge manual a cada release.

Estimativa honesta: **120–220 horas** para uma adaptação funcional e testada (3–6 semanas de trabalho focado), com risco residual alto em concorrência (locks), porque o D1 não tem transações interativas nem `SELECT ... FOR UPDATE`, dos quais o código depende em 80+ pontos.

**A alternativa já existe pronta no próprio repositório:** o Harly já traz um caminho oficial *preview* para Cloudflare Workers (`apps/web/wrangler.jsonc` + `apps/web/cloudflare/worker.js`, via OpenNext) com Durable Objects para jobs e realtime — só que apontando para **PostgreSQL externo** (Supabase/Neon). Com **Hyperdrive** (proxy de conexão da Cloudflare) ou conexão direta com TLS verificado, o esforço cai para **4–12 horas** de configuração, custo **R$ 0–25/mês** nos planos gratuitos, e o fork continua acompanhando o upstream sem divergência.

Recomendação: Workers + Hyperdrive + Postgres externo gratuito (Neon/Supabase). D1 puro só se houver uma exigência dura de "nenhum dado fora da Cloudflare" que justifique 3–6 semanas e a manutenção permanente do fork.

---

## 1) ORM e camada de dados atual

- **ORM: Drizzle ORM 0.45.4** (`drizzle-orm` + `drizzle-kit` 0.31), driver **`drizzle-orm/postgres-js`** sobre o cliente `postgres` (postgres.js). Não é Prisma.
- **Schema único**: `packages/db/src/schema.ts`, **7.005 linhas, 148 `pgTable`**, importa de `drizzle-orm/pg-core`. Tipos usados: `text` (938), `uuid` (291), `timestamp` (284), `jsonb` (172), `integer` (130), `boolean` (77), `bigint` (5), `doublePrecision` (7), arrays via `.array()` (8), **35 `pgEnum`**, 270 índices, 117 `uniqueIndex`, 37 `check`, 15 índices parciais (`.where(...)`).
- **Cliente**: `packages/db/src/client.ts` (203 linhas). Pool postgres.js (máx. 10 conexões no Node), proxy `db` global, e um mecanismo `withDatabaseScope()` com `AsyncLocalStorage` já feito para Workers: cada invocação abre pools próprios e limitados, porque conexão TCP em Worker pertence a uma única invocação. Ou seja, **o upstream já resolveu Workers — com Postgres**.
- **Migrations**: `packages/db/migrations/`, **173 arquivos SQL** gerados pelo drizzle-kit com `dialect: "postgresql"` (`drizzle.config.ts`). SQL de Postgres puro, incluindo `CREATE EXTENSION pg_trgm`.
- **Auth**: Better Auth 1.7 com `drizzleAdapter` (`packages/auth/src/auth.ts`) — o adapter suporta SQLite, mas o schema das tabelas de auth está no mesmo `schema.ts` em pg-core.
- **Acoplamento**: 13 arquivos importam `drizzle-orm/pg-core` ou `drizzle-orm/postgres-js` diretamente; **571 arquivos** importam `@harly/db`. A superfície de tipos (`AnyPgColumn`, retornos de `returning()`, etc.) vaza para o app inteiro.

## 2) Recursos específicos de Postgres, com contagens

Contagens sobre `apps/web/src`, `packages`, `tooling` e `apps/web/cloudflare` (`.ts`/`.tsx`), salvo indicação:

| Recurso | Ocorrências | Equivalente em SQLite/D1 |
|---|---|---|
| `returning()` | 553 (742 com SQL cru) | Suportado (`RETURNING` existe no SQLite) |
| `onConflictDo*` (upsert) | 206 | Suportado (`ON CONFLICT`) |
| Transações `db.transaction(...)` | 200 chamadas em 92 arquivos | **Sem transação interativa no D1**: o driver `drizzle-orm/d1` só faz `batch()`; código que lê dentro da transação e decide com base na leitura quebra |
| `sql\`\`` cru | 557 templates em 115 arquivos | Cada um precisa revisão manual |
| `now()` em SQL cru | 392 | `datetime('now')` / `CURRENT_TIMESTAMP`, semântica de fuso diferente |
| Casts `::int` / `::jsonb` / `::text` / `::uuid` / `::timestamptz` | 92 / 67 / 42 / 15 / 33 | Sintaxe inválida no SQLite; remover ou reescrever |
| `interval` (aritmética de datas) | 134 | Reescrever com `datetime(..., '+30 days')` |
| `ilike` | 90 em 18 arquivos | `LIKE` do SQLite é case-insensitive só para ASCII; acentos em português quebram a busca |
| `for("update")` / `FOR UPDATE` | 80 / 13 | **Não existe** no SQLite/D1 |
| Advisory locks (`pg_advisory_xact_lock`, `pg_advisory_lock`) | 11 | **Não existe**; substituir por Durable Object ou lock em tabela |
| `skip locked` | 4 | Não existe (filas/outbox dependem disso) |
| Operadores jsonb (`->>`, `@>`, `jsonb_*`) | 21 | JSON1 do SQLite cobre parte, sintaxe e semântica diferentes |
| `filter (where ...)` em agregações | 21 | SQLite suporta `FILTER` desde 3.30 — ok |
| `coalesce` | 52 | Ok |
| Regex `~`, `regexp_*` | 12 | Sem regex nativa no D1 |
| `pg_trgm` (busca fuzzy) | 1 migration (`0156_workspace_search_trgm_indexes.sql`), índices GIN | Sem equivalente; busca global degrada ou vai para FTS5 |
| `uuid` com `defaultRandom()` | 127 defaults | SQLite: `text` + `crypto.randomUUID()` na aplicação |
| `timestamp withTimezone` + `defaultNow()` | 284 colunas / 77 defaults | SQLite: `integer` (epoch) ou `text` ISO; muda ordenação e comparações |
| `pgEnum` | 35 | `text` + `check` |
| Arrays Postgres (`.array()`) | 8 colunas | JSON em `text` |
| `boolean` | 77 | `integer` 0/1 (Drizzle mapeia, mas SQL cru vê 0/1) |
| Embeddings de matching | jsonb float array (comentário explícito: "no pgvector") | JSON em text — um dos poucos pontos sem dor |

Pontos de dor estrutural, além da sintaxe:

- **Concorrência**: pipeline de candidatos (`pipeline-order.ts`), booking de entrevistas (`booking-lock.ts`), avaliações, webhooks e auth usam advisory lock transacional; filas (email outbox, webhooks, automações) usam `FOR UPDATE SKIP LOCKED`. No D1, escrita é serializada por banco (um escritor por vez) e não há lock de linha: ou se aceita contenção e retries, ou se move a coordenação para Durable Objects — redesenho, não tradução.
- **Transações interativas**: 200 chamadas. Muitas leem, decidem e escrevem dentro da mesma transação (ex.: mover candidato de etapa com reordenação). O `batch()` do D1 executa uma lista fechada de statements atomicamente, sem leitura intermediária. Cada uma dessas 200 precisa ser auditada e, em boa parte, reestruturada.
- **Tipos que vazam**: `Date` vs epoch, `boolean` vs 0/1, jsonb já parseado vs text — o TypeScript compila, o comportamento muda em runtime. Os 740 arquivos de teste foram escritos contra Postgres (há até `e2e-database-url.test.ts`); rodá-los contra D1 é parte do custo, não um detalhe.
- **Limites do D1**: banco único por binding (10 GB no plano pago), limites de linhas lidas/escritas por dia no plano gratuito, máx. de parâmetros por statement, sem extensões. Para portal de vagas o volume cabe; o problema não é escala, é semântica.

## 3) Scheduler / background jobs

Hoje há dois mundos, e o segundo já é Cloudflare:

- **Docker/self-hosted**: processo `scheduler` separado (`compose.yaml`, 256 MB) que chama rotas `/api/cron/*` do app nos intervalos definidos em `tooling/runtime/src/jobs.ts`: **19 jobs** (domain-events a cada 15 s, automations a cada 10 s, email-outbox/webhooks/esign/interview-sync a cada 60 s, mailbox-sync 120 s, lembretes, expirações, retenção, relatórios agendados, etc.). A exclusão mútua entre execuções é via **advisory lock de sessão** (`apps/web/src/server/cron-auth.ts`, pools dedicados em `client.ts`).
- **Workers (já implementado)**: `wrangler.jsonc` define Cron Trigger de 1 minuto que semeia **Durable Objects `HarlyJob`** (um por job, com `alarm()` no intervalo do job) e `HarlyRealtime` para realtime. Os jobs chamam o próprio Worker via `WORKER_SELF_REFERENCE`. Isso já resolve scheduler em Workers sem processo persistente.

O que muda com D1: os Durable Objects continuam servindo, mas (a) o lock de cron em Postgres some — o DO por job já serializa, então esse ponto até melhora; (b) os jobs em si executam as rotas `/api/cron/*`, que usam as transações/locks/`skip locked` do item 2 — o problema migra para dentro de cada job; (c) `apps/web/cloudflare/jobs.js` tem SQL cru Postgres (`::uuid`, `::jsonb`, `interval '30 days'`) para registrar `cron_runs`. Com Hyperdrive/Postgres externo, **nada muda**: é o desenho atual do upstream.

## 4) Storage de arquivos e e-mail

- **Storage**: `packages/storage` com dois adapters, `local` (disco) e `s3` (S3-compatível). Em Workers, `wrangler.jsonc` já força `STORAGE_PROVIDER: "s3"` — **R2 funciona hoje, sem adaptação**, via API S3 do R2. Currículos e anexos não são obstáculo em nenhum dos dois caminhos.
- **E-mail**: `packages/emails/src/sender.ts` suporta **Resend** (HTTP, funciona em Workers) e **SMTP via nodemailer** (TCP cru, não funciona em Workers). Usar Resend resolve; é configuração, não código. Inbound também tem provider Resend. Outbox de e-mail é tabela + job (item 3), então herda a questão de locks/fila do banco escolhido.
- **Imagens**: binding `HARLY_IMAGES` (Cloudflare Images) e renderização SVG própria já existem no caminho Workers.

## 5) Estratégia de adaptação para D1, o que quebra, esforço e riscos

Se a decisão for D1 mesmo assim, o caminho tecnicamente correto:

1. **Schema**: script de conversão `pg-core` → `sqlite-core` (148 tabelas): `uuid`→`text`, `timestamp`→`integer` epoch, `jsonb`→`text` com `mode: "json"`, `boolean`→`integer` mode boolean, `pgEnum`→`text`+check, arrays→JSON, defaults `defaultRandom/defaultNow`→funções de aplicação. Gerar **uma migration inicial nova** para D1 (as 173 atuais são descartadas; banco nasce vazio, o que para a Plomum hoje é aceitável).
2. **Cliente**: trocar `postgres-js` por `drizzle-orm/d1`, remover pools e `withDatabaseScope`, injetar o binding D1 via contexto do Worker. Better Auth: `provider: "sqlite"`.
3. **SQL cru**: revisar os 557 templates `sql\`\`` (115 arquivos): casts, `now()`, `interval`, operadores jsonb, regex.
4. **Concorrência**: substituir 11 advisory locks e 80 `FOR UPDATE`/`skip locked` por serialização via Durable Object ou por escrita condicional otimista (compare-and-swap em coluna de versão), caso a caso: pipeline, booking, outbox, webhooks, mailbox-sync, auth.
5. **Transações**: auditar as 200 chamadas; converter para `batch()` onde a lista de statements é fechada; reestruturar onde há leitura-decisão-escrita.
6. **Busca**: `ilike` (90) e `pg_trgm` → `LIKE` com normalização de acentos na aplicação ou FTS5; busca global perde qualidade ou ganha uma camada nova.
7. **Testes**: adaptar a suíte (740 arquivos) para rodar contra SQLite/D1 local (miniflare) e corrigir o que ela revelar — é aqui que o custo real aparece.

Esforço estimado (desenvolvedor sênior, trabalho focado, sem contar espera de revisão):

| Etapa | Horas |
|---|---|
| Schema + migration inicial + cliente D1 + auth | 16–24 |
| SQL cru (casts, datas, jsonb, ilike) | 24–40 |
| Transações → batch/reestruturação (200 pontos) | 32–56 |
| Locks e filas (advisory, FOR UPDATE, skip locked) | 24–40 |
| Busca (trgm/ilike → FTS5/normalização) | 8–16 |
| Jobs/cron SQL + realtime | 4–8 |
| Suíte de testes rodando e verde + correções | 24–40 |
| Deploy, seed das 7 vagas, teste ponta a ponta | 8–16 |
| **Total** | **140–240 h (4–6 semanas)** |

Riscos: (a) bugs silenciosos de semântica (fuso, boolean, JSON) que teste não pega; (b) contenção de escrita do D1 em jobs simultâneos (19 jobs, vários a cada 60 s); (c) **divergência permanente do upstream** — cada release do Harly vira merge manual sobre schema e queries reescritos, ou o portal congela na v0.6.2; (d) o caminho Workers do upstream é *preview*, então já há risco de plataforma mesmo sem trocar o banco; somar D1 multiplica as incógnitas.

## 6) Alternativa: Workers + Hyperdrive + Postgres externo vs D1 puro

| Critério | Workers + Hyperdrive + Postgres externo | Workers + D1 puro |
|---|---|---|
| Esforço inicial | **4–12 h** (contas, bindings, secrets, deploy, seed) | **140–240 h** (item 5) |
| Código alterado | Nenhum (caminho oficial preview do repo) | Schema, cliente, 115+ arquivos de SQL, locks, transações, testes |
| Custo mensal | Workers gratuito ou US$ 5; Hyperdrive incluso no plano pago (gratuito tem cota); Neon/Supabase gratuito (0,5 GB) ou ~US$ 19–25; R2 centavos; Resend gratuito até 3 mil e-mails/mês. **Total realista: R$ 0–30/mês** no volume da Plomum | Workers gratuito ou US$ 5; D1 gratuito com cotas diárias de linhas; R2 centavos; Resend idem. **Total: R$ 0–30/mês** |
| Onde moram os dados | Candidatos no Postgres externo (Neon/Supabase, região escolhível, ex.: São Paulo no Supabase); arquivos no R2 | Tudo na Cloudflare |
| Upstream | Fork acompanha releases com merge limpo | Fork divergido para sempre |
| Risco | Caminho Workers é preview; latência Worker→Postgres mitigada pelo Hyperdrive (pool + cache de queries) | Preview + semântica nova de banco + concorrência redesenhada |
| LGPD/governança | Dois fornecedores, ambos com DPA; dado em região definida | Um fornecedor só |

A diferença de custo mensal entre os dois é **zero na prática** no volume de um portal de vagas. A diferença de esforço é de **duas ordens de magnitude**. O único argumento real para D1 é soberania de fornecedor único — e ele custa 4–6 semanas agora e manutenção divergente depois.

Nota: o `worker.js` atual exige `DATABASE_URL` Postgres com `sslmode=verify-full` e conecta via TCP direto (postgres.js em Workers). Hyperdrive entra trocando a connection string pela do Hyperdrive, sem tocar no código da aplicação — ou nem isso, se a conexão direta ao Neon/Supabase performar bem no volume inicial.

## 7) Plano de execução em etapas verificáveis

### Caminho recomendado (Hyperdrive + Postgres externo)

1. Criar conta/projeto Postgres gratuito (Neon ou Supabase, região mais próxima) → verificar: connection string com TLS funciona de fora.
2. Criar bucket R2 privado + chaves S3 → verificar: upload/download de teste via API S3.
3. Conta Resend + domínio verificado (SPF/DKIM no DNS da Plomum) → verificar: e-mail de teste entregue.
4. Build OpenNext + `wrangler deploy` com secrets (`DATABASE_URL`, storage, Resend, `HARLY_URL`) e domínio `vagas.plomum.com.br` → verificar: página pública de vagas abre com HTTPS.
5. Rodar migrations (`apps/web/cloudflare/migrate.sh` adaptado ao ambiente) + criar workspace Plomum com marca → verificar: login de admin funciona.
6. Cadastrar as 7 vagas de estágio com perguntas de triagem → verificar: candidatura completa de teste ponta a ponta (formulário → pipeline → e-mail de confirmação).
7. Confirmar Cron Trigger + Durable Objects executando (logs de `cron_runs`) → verificar: outbox de e-mail drena, lembretes disparam.
8. Backup: snapshot/export agendado do Postgres + versionamento no R2 → verificar: restore de teste em banco descartável.

### Se a decisão for D1 puro (apesar do custo)

1. Spike de 2 dias: converter schema das tabelas de auth + vagas/candidaturas e subir login + página pública em D1 local → critério de parada: se o spike estourar, reavaliar antes de comprometer as 4–6 semanas.
2. Conversão completa do schema + migration inicial → verificar: `drizzle-kit` gera e aplica em D1 local sem erro.
3. Cliente D1 + auth sqlite → verificar: login, sessão, magic link.
4. SQL cru e `ilike` → verificar: typecheck + testes das features tocadas.
5. Transações e locks por domínio (pipeline, booking, outbox, webhooks) → verificar: testes de concorrência escritos para cada um.
6. Busca FTS5/normalização → verificar: busca por nome acentuado encontra candidato.
7. Suíte completa verde em miniflare → verificar: CI do fork rodando contra D1.
8. Deploy + seed das 7 vagas + candidatura ponta a ponta → idem caminho recomendado, itens 6–8.

---

*Análise feita sobre o código, sem alterações. Contagens por grep sobre a árvore indicada; estimativas são de ordem de grandeza para decisão, não orçamento fechado.*
