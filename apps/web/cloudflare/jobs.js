import { DurableObject } from "cloudflare:workers";
// Database graph loads lazily: this module is exported from the Worker entry
// for the Durable Object class, so a static @harly/db import would spend the
// 1s startup budget on the Drizzle schema before any handler runs.
import { activeJobs, DEFAULT_JOB_TIMEOUT_MS } from "../../../tooling/runtime/src/jobs.ts";
import { logError, logEvent } from "./observability.js";

const loadDb = () => import("@harly/db/client");

const pruneName = "prune-cron-runs";
const pruneInterval = 4 * 60 * 60_000;
const enabledJobs = (env) => activeJobs(env.DEMO_MODE === "true");

function databaseUrl(env) {
  // Same route as worker.js: Hyperdrive binding first (Cloudflare verifies
  // the origin TLS leg with the uploaded CA), direct verify-full fallback.
  return env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
}

async function recordFallback(env, job, started, status, error) {
  const { sql, withDatabaseScope } = await loadDb();
  await withDatabaseScope(databaseUrl(env), async () => {
    await sql`
      insert into cron_runs (job, run_id, status, duration_ms, counters, error)
      select ${job.name}, ${crypto.randomUUID()}::uuid, ${status}::text,
        ${Date.now() - started}::int, '{}'::jsonb, ${error}::text
      where not exists (
        select 1 from cron_runs
        where job = ${job.name} and created_at >= ${new Date(started)}
      )
    `;
  });
}

export class HarlyJob extends DurableObject {
  #running = false;

  async ensureScheduled(name, offset) {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.#running || await this.ctx.storage.getAlarm() !== null) return;
      await this.ctx.storage.put("name", name);
      await this.ctx.storage.setAlarm(Date.now() + offset);
    });
  }

  async alarm() {
    this.#running = true;
    let interval;
    try {
      const name = await this.ctx.storage.get("name");
      const job = enabledJobs(this.env).find((candidate) => candidate.name === name);
      if (!job && name !== pruneName) return;
      interval = job?.intervalMs ?? pruneInterval;
      if (job) await this.#run(job);
      else {
        const { sql, withDatabaseScope } = await loadDb();
        await withDatabaseScope(databaseUrl(this.env), async () => {
        await sql`delete from cron_runs where created_at < now() - interval '30 days'`;
        });
      }
    } catch (error) {
      if (!interval) throw error;
      logError("job_alarm_failed", error, {});
    } finally {
      try {
        if (interval) await this.ctx.storage.setAlarm(Date.now() + interval);
      } finally {
        this.#running = false;
      }
    }
  }

  async #run(job) {
    const started = Date.now();
    const deadline = AbortSignal.timeout(job.timeoutMs ?? DEFAULT_JOB_TIMEOUT_MS);
    let status = "succeeded";
    let failure = null;
    try {
      const response = await this.env.WORKER_SELF_REFERENCE.fetch(new URL(job.path, this.env.HARLY_URL), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.env.CRON_SECRET}`,
          ...(job.body ? { "Content-Type": "application/json" } : {}),
        },
        body: job.body ? JSON.stringify(job.body) : undefined,
        signal: deadline,
      });
      await response.body?.cancel();
      if (response.status === 409) status = "skipped";
      else if (!response.ok) {
        status = "failed";
        failure = `HTTP ${response.status}`;
      }
    } catch {
      // The route can finish after the caller times out and record its own run.
      if (deadline.aborted) throw new Error(`Scheduled job timed out: ${job.name}`);
      status = "failed";
      failure = "Scheduled request failed";
    }
    logEvent(status === "failed" ? "error" : "info", "job_run", { job: job.name, status, duration_ms: Date.now() - started });
    await recordFallback(this.env, job, started, status, failure);
    if (failure) throw new Error(`Scheduled job failed: ${job.name}: ${failure}`);
  }
}

export function seedSchedules(env) {
  const names = [...enabledJobs(env).map(({ name }) => name), pruneName];
  return Promise.all(names.map((name, index) =>
    env.HARLY_JOBS.getByName(name).ensureScheduled(name, index * 1_000)));
}
