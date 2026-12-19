import { sql as dsql } from "drizzle-orm";

import { sql } from "./client";

/**
 * Mutual exclusion without PostgreSQL advisory locks.
 *
 * Advisory locks are session state. Transactional poolers (Hyperdrive,
 * PgBouncer transaction mode) do not preserve them: the lock can be taken on
 * one pooled connection and the unlock attempted on another, leaking the
 * lock. Hyperdrive documents advisory locks and LISTEN/NOTIFY as
 * unsupported. These helpers keep the same semantics on plain row locks and
 * leases, which every pooler mode preserves:
 *
 * - `lockRuntimeKey` serializes a transaction on a `runtime_leases` row
 *   (`SELECT ... FOR UPDATE`); the lock ends with the transaction, exactly
 *   like `pg_advisory_xact_lock`.
 * - `acquireRuntimeLease` is the session-lock replacement for work that
 *   outlives one transaction (cron runs, mailbox sync): a row with an owner
 *   and an expiry, renewed by heartbeat while held and stealable after
 *   expiry if the holder dies.
 */

type Executor = { execute: (query: ReturnType<typeof dsql>) => Promise<unknown> };

export async function lockRuntimeKey(tx: Executor, key: string): Promise<void> {
  const rowKey = `xact:${key}`;
  await tx.execute(
    dsql`insert into runtime_leases (key) values (${rowKey}) on conflict (key) do nothing`,
  );
  await tx.execute(
    dsql`select key from runtime_leases where key = ${rowKey} for update`,
  );
}

const LEASE_TTL_SECONDS = 120;
const LEASE_RENEW_MS = 30_000;

export type RuntimeLease = { release: () => Promise<void> };

export async function acquireRuntimeLease(key: string): Promise<RuntimeLease | null> {
  const rowKey = `lease:${key}`;
  const owner = crypto.randomUUID();
  const rows = await sql`
    insert into runtime_leases (key, owner, expires_at)
    values (${rowKey}, ${owner}::uuid, now() + make_interval(secs => ${LEASE_TTL_SECONDS}))
    on conflict (key) do update
      set owner = excluded.owner,
          expires_at = excluded.expires_at,
          updated_at = now()
      where runtime_leases.expires_at is null
         or runtime_leases.expires_at < now()
    returning owner
  `;
  if (rows[0]?.owner !== owner) return null;

  const renew = setInterval(() => {
    sql`
      update runtime_leases
      set expires_at = now() + make_interval(secs => ${LEASE_TTL_SECONDS}),
          updated_at = now()
      where key = ${rowKey} and owner = ${owner}::uuid
    `.catch(() => undefined);
  }, LEASE_RENEW_MS);
  (renew as { unref?: () => void }).unref?.();

  return {
    async release() {
      clearInterval(renew);
      await sql`
        delete from runtime_leases
        where key = ${rowKey} and owner = ${owner}::uuid
      `;
    },
  };
}
