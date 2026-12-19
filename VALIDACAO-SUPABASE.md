# Validação Supabase — portal people.plomum.com

Data: 2026-12-19. Análise por código (~/workspace/harly-mirror) + limites públicos do plano gratuito. Sem acesso ao painel; nenhum segredo exposto.

## Veredito

O desenho é compatível com o Supabase gratuito, mas há **dois bloqueadores prováveis antes do primeiro cadastro** e três riscos de produção a mitigar:

1. **Migrations nunca rodaram no caminho Workers.** O deploy só publica o Worker; as 173 migrations (148 tabelas) só rodam via `pnpm --filter web migrate:workers` (apps/web/cloudflare/migrate.sh) a partir de uma máquina com DATABASE_URL, ou pelo entrypoint Docker. Nenhum código em apps/web cria tabelas. Se ninguém rodou migrate:workers contra o projeto people-plomum, o banco está vazio e /setup e cadastros falham com "relation does not exist".
2. **sslmode=verify-full provavelmente quebra a conexão com o pooler.** Ver seção TLS.
3. Pausa por inatividade (7 dias), ausência de backup e teto de 500 MB com read-only — mitigáveis, ver abaixo.

## Como o app conecta

- Driver: postgres-js via Drizzle (packages/db/src/client.ts), `prepare: false`, pool max 10 por processo, idle_timeout 30s, connect_timeout 10s. Em Workers, conexão por request com escopo (withDatabaseScope em apps/web/cloudflare/worker.js) e jobs via Durable Objects.
- Só DATABASE_URL. Nenhum uso de anon key, service_role, supabase-js, Auth, Storage ou Realtime do Supabase no código (grep limpo). Logo, limites de MAU/Realtime/Edge Functions/storage do gratuito são irrelevantes; só contam banco, compute, egress e pausa.
- Role: a da connection string (postgres.<ref> no session pooler), dona das tabelas. RLS: nenhuma migration habilita row level security e o app não usa PostgREST; RLS é irrelevante para o funcionamento e **não deve ser ativado** nas tabelas do Harly (quebraria o app, que faz autorização na camada de aplicação com RBAC próprio). O risco inverso: se a Data API (PostgREST) estiver exposta com anon key, tabelas sem RLS ficam legíveis via API. Mitigação no painel: desativar a Data API ou revogar acesso anon/authenticated ao schema public, já que o portal não a usa. Isso é item de segurança a confirmar no painel (Settings → API / Data API).
- Session pooler 5432 é o modo certo: o app usa transações interativas, advisory locks, FOR UPDATE e LISTEN/NOTIFY (realtime/jobs), que o transaction pooler 6543 e o Hyperdrive quebram. Direta db.<ref>.supabase.co no gratuito é só IPv6; Workers alcança IPv6, mas o session pooler é o caminho suportado e já adotado.
- Conexões: NANO permite ~60 diretas / 200 clientes no pooler. Pool max 10 por isolate + jobs; sob pico, muitos isolates simultâneos podem somar conexões no session pooler (cada sessão segura conexão do banco). Para o volume de vagas de estágio, folgado; monitorar erro "too many connections" nos logs e, se aparecer, reduzir HARLY_DB_POOL_MAX.

## Extensões e migrations

- Única extensão: pg_trgm (migration 0156), criada com IF NOT EXISTS dentro de bloco com exceção — se o plano recusar, a migration não falha e a busca roda sem índices trigram. No Supabase, pg_trgm está disponível (schema extensions); a migration localiza o schema real e qualifica o operador. Sem pg_cron (agendamento é do Worker, cron 1 min + Durable Objects), sem pgvector, sem uuid-ossp.
- Migrations rodam em transação única com advisory lock (tooling/runtime). Contra NANO (500 MB RAM, CPU compartilhada), 173 migrations em banco vazio são leves (DDL), minutos no pior caso.
- Ação obrigatória: rodar `DATABASE_URL=<session pooler> pnpm --filter web migrate:workers` uma vez (e a cada upgrade do Harly com migrations novas), de máquina confiável. A senha atual só existe no segredo do Worker; será preciso redefinir de novo ou recuperar do cofre de Pedro para esse passo, e depois atualizar o segredo se mudar.

## TLS / sslmode=verify-full

- worker.js recusa qualquer DATABASE_URL sem `sslmode=verify-full` (503 em fetch e erro no cron). A string copiada do painel Supabase normalmente **não traz sslmode**; se foi colada como veio, o portal responde 503 em tudo. Correção exata: acrescentar `?sslmode=verify-full` ao final da string salva no Worker.
- Porém: postgres-js mapeia sslmode para a opção ssl; com `verify-full`, rejectUnauthorized fica true e a verificação usa as CAs do sistema. O Supabase assina os certificados do banco **e do pooler compartilhado** com CA própria (prod-ca-2021.crt, download em Database Settings → SSL Configuration); essa CA não está nas raízes públicas. Resultado provável: handshake TLS recusado ("self-signed certificate in certificate chain") mesmo com sslmode=verify-full, a menos que o shim TLS do Workers (nodejs_compat sobre sockets da Cloudflare) não verifique cadeia — comportamento não garantido.
- Correções possíveis, em ordem de preferência:
  1. Testar de verdade: GET https://people.plomum.com/api/health/ready após o deploy. Se responder OK, o shim aceitou e nada muda.
  2. Se falhar por certificado: embutir a CA do Supabase no cliente — passar `ssl: { ca: <prod-ca-2021.crt>, rejectUnauthorized: true }` em createPostgresClient (packages/db/src/client.ts) quando sslmode=verify-full, mantendo verificação real. A CA é pública e igual para todos os projetos; pode ir no repositório.
  3. Último recurso: relaxar worker.js para aceitar sslmode=require (postgres-js: rejectUnauthorized=false, criptografa sem verificar identidade). Funciona, mas perde a garantia que o upstream quis; não recomendado sem registrar a decisão.
- No painel, ativar "Enforce SSL on incoming connections" (Database Settings → SSL Configuration) para recusar conexão sem TLS de qualquer origem.

## Limites do gratuito e impacto

- **Pausa após ~7 dias de baixa atividade**: projeto pausado = portal fora do ar até restaurar no painel (janela de restauração de até 1 ano). Mitigação já presente: cron do Worker a cada 1 minuto executa jobs que consultam o banco (seedSchedules/fila), o que conta como atividade e deve impedir a pausa enquanto o Worker estiver publicado. Confirmar nos logs que o cron roda sem erro; se o cron falhar pelo sslmode, a pausa volta a ser risco. Supabase avisa por e-mail antes; infra@plomum.com precisa ser monitorado.
- **500 MB de banco**: ao passar, entra em read-only e cadastros falham. 148 tabelas vazias ocupam poucos MB; texto de candidaturas é leve (currículos vão para o R2). Risco real é tabela de logs/auditoria/email-outbox crescendo sem retenção. Monitorar tamanho mensal no painel; retenção já existe no app (job retention-enforcement). Alerta prático: revisar ao passar de ~350 MB.
- **Sem backup automático**: gratuito não tem backup restaurável. Mitigação: pg_dump agendado (semanal) via session pooler para o R2 ou máquina da Plomum, com pg_dump >= versão do Postgres do projeto. Sem isso, erro humano ou pausa longa vira perda de candidaturas (dado pessoal, LGPD).
- **Compute NANO** (CPU compartilhada, 500 MB RAM): suficiente para portal de vagas com dezenas/centenas de candidaturas; consultas de busca sem pg_trgm e relatórios pesados podem ficar lentos sob concorrência. Sem SLA no gratuito.
- **Egress 5 GB/mês**: tráfego banco↔Worker conta; volume de ATS pequeno, sem risco prático. Arquivos servidos pelo R2, não pelo Supabase.
- **Logs retidos 1 dia**: diagnóstico de incidente depende dos logs da Cloudflare (observability ligada no Worker). Aceitável.
- 2 projetos ativos por conta: people-plomum usa 1; não criar projeto de teste na mesma conta sem contar a cota.

## Ações (ordem)

1. Confirmar/acrescentar `?sslmode=verify-full` na DATABASE_URL do Worker.
2. Rodar migrations uma vez (migrate:workers) com a mesma string; sem isso não há tabelas.
3. Testar /api/health/ready e um cadastro ponta a ponta; se erro de certificado, embutir a CA do Supabase no cliente (correção 2 acima).
4. No painel: Enforce SSL ligado; Data API desativada ou sem acesso anon ao schema public; RLS **não** ativar nas tabelas do Harly.
5. Backup semanal pg_dump fora do Supabase; monitorar e-mail infra@plomum.com (aviso de pausa) e tamanho do banco.
6. Confirmar cron do Worker executando (keep-alive contra a pausa de 7 dias).
