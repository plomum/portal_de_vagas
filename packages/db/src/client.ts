import { AsyncLocalStorage } from "node:async_hooks";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "./schema";

export function getDatabaseUrl() {
  const explicit = activeScope()?.connectionString ?? process.env.DATABASE_URL;
  if (explicit && explicit.trim() !== "") {
    return explicit;
  }
  // In production, a missing DATABASE_URL is a hard failure: silently falling
  // back to localhost would connect to the wrong (or no) database and produce
  // confusing crashes / unintended local data.
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Missing required environment variable DATABASE_URL. Set it before starting Harly in production.",
    );
  }
  return "postgresql://harly:harly@localhost:5432/harly";
}

/**
 * Connections a single Node process may hold.
 *
 * Harly runs the web server and the scheduler as separate processes against one
 * database, and a managed Postgres plan can be as small as ~22 connections. The
 * limit is explicit so an operator can size it against their plan instead of
 * discovering the driver default by running out of connections.
 */
const DEFAULT_POOL_MAX = 10;

function positiveInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer. Received "${raw}".`);
  }
  return parsed;
}


/**
 * Supabase signs its Postgres endpoints (direct and pooler) with a private
 * CA, "Supabase Root 2021 CA", which is in no public trust store, so
 * `sslmode=verify-full` against the system roots fails the handshake. The
 * root is public (same for every project, downloadable from the dashboard's
 * SSL Configuration; SHA-256 fingerprint
 * 80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA,
 * expires 2031-04-26) and is pinned here so verification stays real instead
 * of being relaxed to `sslmode=require`.
 */
const SUPABASE_ROOT_CA_2021 = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

/**
 * TLS options for a Supabase connection string that asks for verification.
 * Returns undefined for other hosts (their public-CA chain verifies against
 * the system roots) and inside Cloudflare Workers, whose TCP sockets only
 * validate against public roots and reject custom-CA options; there the
 * runtime's own verification applies.
 */
function supabaseTls(connectionString: string) {
  if ("Cloudflare" in globalThis) return undefined;
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return undefined;
  }
  const sslmode = url.searchParams.get("sslmode");
  if (sslmode !== "verify-full" && sslmode !== "verify-ca") return undefined;
  if (!/(^|\.)supabase\.(co|com)$/.test(url.hostname)) return undefined;
  return { ca: SUPABASE_ROOT_CA_2021, rejectUnauthorized: true };
}

function createPostgresClient(connectionString: string, max: number) {
  const ssl = supabaseTls(connectionString);
  return postgres(connectionString, {
    ...(ssl ? { ssl } : {}),
    prepare: false,
    max,
    // Release idle connections instead of holding them for the life of the
    // process. Without this the pool only ever grows to its high-water mark.
    idle_timeout: positiveInteger("HARLY_DB_IDLE_TIMEOUT", 30),
    // Fail fast when the database is unreachable. The driver waits forever by
    // default, which turns a bad DATABASE_URL into a hung boot with no error.
    connect_timeout: positiveInteger("HARLY_DB_CONNECT_TIMEOUT", 10),
    // Recycle connections so a managed failover or a moved read replica does
    // not leave this process pinned to a connection that is no longer valid.
    max_lifetime: positiveInteger("HARLY_DB_MAX_LIFETIME", 60 * 30),
  });
}

function createDatabase(connectionString: string, max: number) {
  const sql = createPostgresClient(connectionString, max);
  return { db: drizzle(sql, { schema }), sql };
}

export function createDatabaseClient(connectionString = getDatabaseUrl()) {
  return createDatabase(connectionString, positiveInteger("HARLY_DB_POOL_MAX", DEFAULT_POOL_MAX));
}

type DatabaseClient = ReturnType<typeof createDatabaseClient>;
type LockClient = ReturnType<typeof postgres>;

type DatabaseScope = {
  connectionString: string;
  database?: DatabaseClient;
  lockClients: Partial<Record<AdvisoryLockScope, LockClient>>;
  closed: boolean;
};

declare global {
  var harlyDatabase: DatabaseClient | undefined;
  var harlyAdvisoryLockClients: Partial<Record<AdvisoryLockScope, LockClient>> | undefined;
  var harlyDatabaseScope: AsyncLocalStorage<DatabaseScope> | undefined;
}

// The Worker wrapper and Next.js server bundles both need the same scope.
const databaseScope = (globalThis.harlyDatabaseScope ??= new AsyncLocalStorage<DatabaseScope>());

function activeScope(): DatabaseScope | undefined {
  const scope = databaseScope.getStore();
  if (scope?.closed) throw new Error("The Harly database scope has already closed.");
  return scope;
}

function requireNodePools() {
  if ("Cloudflare" in globalThis) {
    throw new Error("Harly database work in Workers requires withDatabaseScope().");
  }
}

function currentDatabase(): DatabaseClient {
  const scope = activeScope();
  if (scope) return (scope.database ??= createDatabase(scope.connectionString, 2));
  requireNodePools();
  return (globalThis.harlyDatabase ??= createDatabaseClient());
}

/**
 * Worker TCP connections belong to a single invocation. Keep independent
 * bounded pools so a cron lock and nested mailbox lock can coexist with the
 * queries they protect. The caller owns the lifetime of any deferred work.
 */
export async function withDatabaseScope<T>(
  connectionString: string,
  run: () => T | Promise<T>,
): Promise<T> {
  if (!connectionString.trim()) throw new Error("A database connection URL is required.");
  if (activeScope()?.connectionString === connectionString) return run();

  const scope: DatabaseScope = { connectionString, lockClients: {}, closed: false };
  return databaseScope.run(scope, async () => {
    try {
      return await run();
    } finally {
      scope.closed = true;
      const clients = Object.values(scope.lockClients);
      if (scope.database) clients.push(scope.database.sql);
      await Promise.allSettled(clients.map((client) => client.end({ timeout: 2 })));
    }
  });
}

// The proxy resolves every property from the active pool. Properties defined
// on the proxy itself (a test spy such as `vi.spyOn(db, "transaction")`) take
// precedence until they are deleted again, and descriptor/`in` lookups answer
// from the active client, so the proxy behaves like the client it stands for.
export const db = new Proxy({} as DatabaseClient["db"], {
  get(target, property) {
    if (Object.prototype.hasOwnProperty.call(target, property)) return Reflect.get(target, property);
    const database = currentDatabase().db;
    const value: unknown = Reflect.get(database, property);
    if (typeof value === "function" && property !== "$client" && property !== "constructor") {
      return value.bind(database);
    }
    return value;
  },
  has(target, property) {
    return Reflect.has(target, property) || Reflect.has(currentDatabase().db, property);
  },
  getOwnPropertyDescriptor(target, property) {
    const own = Reflect.getOwnPropertyDescriptor(target, property);
    if (own) return own;
    const database = currentDatabase().db;
    if (!Reflect.has(database, property)) return undefined;
    // Reported as configurable so it can be redefined on the proxy (spies).
    return { configurable: true, enumerable: true, writable: true, value: Reflect.get(database, property) };
  },
  defineProperty(target, property, descriptor) {
    return Reflect.defineProperty(target, property, { ...descriptor, configurable: true });
  },
  deleteProperty(target, property) {
    return Reflect.deleteProperty(target, property);
  },
});

// Preserve the driver's call overloads while also resolving its methods from
// the active pool. The target handles tagged templates and callable helpers.
const scopedSql = (...args: unknown[]) => Reflect.apply(currentDatabase().sql, undefined, args);
export const sql = new Proxy(scopedSql as DatabaseClient["sql"], {
  get: (_target, property) => Reflect.get(currentDatabase().sql, property),
});

export { schema };

/**
 * Small pools reserved for holding session-level advisory locks. A held lock
 * pins its connection for the whole job; reserving those from the main pool let
 * a burst of overlapping jobs take every connection while their own queries
 * (and web requests) waited for one, a self-deadlock. Each scope has its own
 * pool because locks nest: the mailbox-sync cron holds a "cron" lock while
 * syncMailbox takes a "mailbox" lock, so sharing one pool could deadlock the
 * same way. Created lazily, so a process that never takes a lock opens none.
 */
export type AdvisoryLockScope = "cron" | "mailbox";

const LOCK_POOL_DEFAULT_MAX: Record<AdvisoryLockScope, number> = { cron: 20, mailbox: 4 };
const LOCK_POOL_ENV: Record<AdvisoryLockScope, string> = {
  cron: "HARLY_DB_LOCK_POOL_MAX",
  mailbox: "HARLY_DB_MAILBOX_LOCK_POOL_MAX",
};

export function advisoryLockSql(scope: AdvisoryLockScope): LockClient {
  const request = activeScope();
  if (request) {
    const max = scope === "cron" ? 1 : 2;
    return (request.lockClients[scope] ??= createPostgresClient(request.connectionString, max));
  }
  requireNodePools();
  const pools = (globalThis.harlyAdvisoryLockClients ??= {});
  return (pools[scope] ??= createPostgresClient(
    getDatabaseUrl(),
    positiveInteger(LOCK_POOL_ENV[scope], LOCK_POOL_DEFAULT_MAX[scope]),
  ));
}
