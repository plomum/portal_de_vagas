import { AsyncLocalStorage } from "node:async_hooks";
import { createRequire } from "node:module";

// The OpenNext handler ships unbundled (additional module) and contains
// CommonJS require() calls that wrangler's bundler used to shim. Provide the
// shim before the handler is imported.
// import.meta.url is undefined inside additional modules, so never pass
// it unchecked: createRequire(undefined) throws and every node:* external
// load in the handler (node:crypto/fs/path/os/util/stream) fails with it.
const nodeRequire = createRequire(import.meta.url ?? "file:///worker.js");
globalThis.require ??= (id) => {
  try {
    return nodeRequire(id);
  } catch (error) {
    // Bare specifiers without the node: prefix resolve to the same builtin.
    if (!id.startsWith("node:") && !id.startsWith(".") && !id.startsWith("/")) {
      return nodeRequire(`node:${id}`);
    }
    throw error;
  }
};
import { supportedEmailLocales } from "@harly/config/email-locale";
import releasePackage from "../../package.json" with { type: "json" };
import { logError, logEvent, requestId, routeTemplate } from "./cloudflare/observability.js";

// Entry lives at the base_dir root so "./.open-next/worker.js" resolves
// inside the uploaded module registry (additional modules, wrangler.jsonc).
// Startup budget: Cloudflare gives the global scope 1s of CPU (error 10021).
// The OpenNext handler (middleware bundle), the Drizzle schema graph and the
// Resvg WASM renderer are therefore loaded lazily inside the first request,
// never at module top level. Only the Durable Object classes are exported
// statically, and jobs.js defers its database import the same way.
let runtimePromise;
function loadRuntime() {
  runtimePromise ??= Promise.all([
    import("./.open-next/worker.js"),
    import("@harly/db/client"),
    import("./src/lib/image-processor-worker-svg.ts"),
  ]).then(([openNext, db, svg]) => ({
    openNext: openNext.default,
    withDatabaseScope: db.withDatabaseScope,
    renderWorkerSvg: svg.renderWorkerSvg,
  }));
  return runtimePromise;
}

export { HarlyJob } from "./cloudflare/jobs.js";
export { HarlyRealtime } from "./cloudflare/realtime.js";

let loadedCatalogs;

function getCatalogs(request, assets) {
  // Parsed catalogs contain public text and no request I/O handles. Share a
  // completed load across invocations, but never hold a request-owned promise.
  if (loadedCatalogs) return Promise.resolve(loadedCatalogs);
  return Promise.all(supportedEmailLocales.map(async (locale) => {
    const url = new URL(`/_harly/locales/${locale}.json`, request.url);
    const result = await assets.fetch(new Request(url));
    if (!result.ok) throw new Error(`Locale asset unavailable: ${locale}.`);
    return [locale, await result.json()];
  })).then((entries) => {
    loadedCatalogs = Object.fromEntries(entries);
    return loadedCatalogs;
  });
}

let loadedFont;

async function getFont(request, assets) {
  if (loadedFont) return loadedFont;
  const url = new URL("/_harly/NotoSans-Variable.ttf", request.url);
  const result = await assets.fetch(new Request(url));
  if (!result.ok) throw new Error("The signing font asset is unavailable.");
  loadedFont = new Uint8Array(await result.arrayBuffer());
  return loadedFont;
}

function preserveResponseScope(response) {
  const reader = response.body.getReader();
  const inScope = AsyncLocalStorage.snapshot();
  let finish;
  const complete = new Promise((resolve) => { finish = resolve; });
  const body = new ReadableStream({
    async pull(controller) {
      try {
        const chunk = await inScope(() => reader.read());
        if (chunk.done) {
          controller.close();
          finish();
        } else {
          controller.enqueue(chunk.value);
        }
      } catch (error) {
        controller.error(error);
        finish();
      }
    },
    async cancel(reason) {
      try { await inScope(() => reader.cancel(reason)); } finally { finish(); }
    },
  });
  return {
    response: new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    }),
    complete,
  };
}

function hasVerifiedDatabaseUrl(value) {
  if (typeof value !== "string" || !URL.canParse(value)) return false;
  const url = new URL(value);
  return ["postgres:", "postgresql:"].includes(url.protocol) &&
    url.searchParams.get("sslmode") === "verify-full";
}

/**
 * Database route. Workers TCP sockets validate TLS only against public CA
 * roots and reject custom-CA options, so a direct connection can never
 * verify a private-CA endpoint such as Supabase (its root is private);
 * `sslmode=require` fails the same handshake because the runtime always
 * verifies. The Hyperdrive binding is therefore the production route:
 * Cloudflare holds the TLS leg to the origin with the uploaded Supabase CA
 * at verify-full, and the Worker speaks to Hyperdrive inside Cloudflare's
 * network. The binding's connection string is the only URL accepted
 * without sslmode=verify-full, and only because it comes from the binding,
 * never from configuration. Direct DATABASE_URL stays as the fallback for
 * public-CA endpoints and must keep verify-full.
 */
function databaseUrl(env) {
  const hyperdrive = env.HYPERDRIVE?.connectionString;
  if (typeof hyperdrive === "string" && hyperdrive !== "") return hyperdrive;
  return hasVerifiedDatabaseUrl(env.DATABASE_URL) ? env.DATABASE_URL : null;
}

const worker = {
  async fetch(request, env, ctx) {
    const started = Date.now();
    const id = requestId(request);
    const route = routeTemplate(new URL(request.url).pathname);
    const connectionString = databaseUrl(env);
    if (!connectionString) {
      logEvent("error", "db_route_missing", { request_id: id, route, method: request.method, status: 503, duration_ms: Date.now() - started });
      return Response.json({ error: "Workers requires a Hyperdrive binding or a PostgreSQL URL with verified TLS." }, {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      });
    }
    // Track OpenNext's after() and cache work before disposing request-owned
    // connections. Run handlers with the Worker runtime's actual bindings.
    const pending = [];
    const nextContext = {
      props: ctx.props,
      passThroughOnException: ctx.passThroughOnException.bind(ctx),
      waitUntil(promise) {
        pending.push(Promise.resolve(promise));
        ctx.waitUntil(promise);
      },
    };
    let resolveResponse;
    let rejectResponse;
    const response = new Promise((resolve, reject) => {
      resolveResponse = resolve;
      rejectResponse = reject;
    });
    const { openNext, withDatabaseScope, renderWorkerSvg } = await loadRuntime();
    const lifetime = withDatabaseScope(connectionString, async () => {
      try {
        const catalogs = await getCatalogs(request, env.ASSETS);
        const readFont = () => getFont(request, env.ASSETS);
        const result = await openNext.fetch(request, {
          ...env,
          STORAGE_PROVIDER: "s3",
          HARLY_VERSION: env.HARLY_VERSION ?? releasePackage.version,
          IMAGES: env.HARLY_IMAGES,
          HARLY_RENDER_SVG: async (input, maxPixels) => renderWorkerSvg(input, maxPixels, await readFont()),
          HARLY_READ_FONT: readFont,
          HARLY_CATALOGS: catalogs,
        }, nextContext);
        // Realtime sends a room stream after authorization. The room owns it
        // and the HTTP request may already release its database connections.
        if (!result.body || new URL(request.url).pathname === "/api/realtime") {
          resolveResponse(result);
        } else {
          const scoped = preserveResponseScope(result);
          resolveResponse(scoped.response);
          await scoped.complete;
        }
      } catch (error) {
        logError("request_unhandled", error, { request_id: id, route, method: request.method, duration_ms: Date.now() - started });
        rejectResponse(error);
      } finally {
        for (let index = 0; index < pending.length;) {
          const batch = pending.slice(index);
          index += batch.length;
          await Promise.allSettled(batch);
        }
      }
    }).catch(rejectResponse);
    ctx.waitUntil(lifetime);
    const result = await response;
    logEvent(result.status >= 500 ? "error" : result.status >= 400 ? "warn" : "info", "request", {
      request_id: id, route, method: request.method, status: result.status,
      duration_ms: Date.now() - started, db_route: env.HYPERDRIVE?.connectionString ? "hyperdrive" : "direct",
    });
    const headers = new Headers(result.headers);
    headers.set("x-request-id", id);
    return new Response(result.body, { status: result.status, statusText: result.statusText, headers });
  },

  scheduled(event, env, ctx) {
    const started = Date.now();
    if (!databaseUrl(env)) {
      logEvent("error", "cron_db_route_missing", { cron: event.cron, status: 503 });
      throw new Error("Workers requires a Hyperdrive binding or a PostgreSQL URL with verified TLS.");
    }
    ctx.waitUntil(import("./cloudflare/jobs.js")
      .then(({ seedSchedules }) => seedSchedules(env))
      .then(() => logEvent("info", "cron_seeded", { cron: event.cron, duration_ms: Date.now() - started }))
      .catch((error) => { logError("cron_seed_failed", error, { cron: event.cron, duration_ms: Date.now() - started }); throw error; }));
  },
};

export default worker;
