# Observabilidade — people.plomum.com

## O que está ativo no código

- **Workers Logs**: `observability.logs` ligado, amostragem 100%
  (`head_sampling_rate: 1`), logs persistidos e invocation logs.
- **Traces**: `observability.traces` ligado, amostragem 100%, persistidos.
  Disponibilidade e retenção dependem do plano Workers Paid da conta.
- **Log estruturado JSON** (uma linha por evento, campos indexáveis):
  - `request`: `request_id` (cf-ray ou UUID), `route` (template, IDs
    colapsados para `:id`), `method`, `status`, `duration_ms`, `db_route`
    (`hyperdrive` ou `direct`). Nível info/warn/error por status.
  - `request_unhandled`: exceção não tratada, com `error_name` e mensagem
    sanitizada (e-mails e IDs removidos, 300 caracteres).
  - `db_route_missing` / `cron_db_route_missing`: Worker sem rota de banco.
  - `cron_seeded` / `cron_seed_failed`, `job_run` (job, status, duração),
    `job_alarm_failed`.
  - Resposta ganha header `x-request-id` para correlacionar com o log.
- **Health detalhado sem vazar**: `GET /api/health/ready` retorna
  `status`, `version`, `checks.database`, `checks.email` e detalhe da
  outbox. Nenhum host, credencial ou dado de candidato.
- **Nunca logado**: segredos, tokens, e-mails, nomes, IPs, query strings,
  corpos de requisição, dados de candidatos.

## Onde ver na Cloudflare

Conta METADAX → Workers & Pages → `portal-de-vagas`:

- **Logs**: aba Logs (Workers Logs). Filtrar por campo JSON, ex.:
  `event = "request_unhandled"`, `status >= 500`, `route = "/jobs"`,
  `request_id = "<cf-ray>"`.
- **Traces**: aba Observability/Traces do Worker, quando o plano liberar.
  Cada invocação mostra spans de fetch, Durable Objects e subrequests.
- **Issues/Errors**: Workers → `portal-de-vagas` → Metrics/Errors e
  Analytics → Workers. Erro 1101 aparece como exceção do Worker; o
  `request_id`/Ray ID do print casa com o log `request_unhandled`.
- **Uso**: Analytics do Worker (requisições, CPU, duração), Hyperdrive
  (queries, cache), R2 (operações/armazenamento), Cron Triggers.

## Alertas sugeridos (painel, Notifications)

1. Worker error rate > 1% em 5 min.
2. Health externo: monitorar `https://people.plomum.com/api/health/ready`
   esperando 200 (Cloudflare Health Checks ou monitor externo).
3. Cron sem `cron_seeded` por mais de 5 min.
4. Hyperdrive: erros de conexão ou latência p95 acima do normal.
5. Supabase: tamanho do banco perto de 350 MB (free tier) e pausa por
   inatividade.

## Retenção

- Workers Logs/Traces: conforme o plano (Paid retém mais que Free;
  conferir em Workers → Settings → Observability).
- `cron_runs` no banco: poda automática de 30 dias (job `prune-cron-runs`).
- Exportação de longo prazo, se necessária: Logpush para R2 (plano pago),
  decisão separada.

## Dependente de painel/plano

- Traces e retenção estendida: plano Workers Paid (conta já tem).
- Alertas e Health Checks: criar em Notifications/Health Checks no painel.
- Logpush: não configurado; exige plano e bucket de destino.
