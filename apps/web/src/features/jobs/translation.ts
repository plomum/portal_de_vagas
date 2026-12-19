import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";

import { db, jobs, type Job } from "@harly/db";
import { glossaryTranslate } from "@/i18n/dynamic-translation";

import { normalizeJobApplicationConfig, parseJobContentSections } from "./config";

/**
 * English translation of a job, produced at publish/edit time and stored in
 * `board_config.__translations.en` so the English portal reads from the database —
 * no translation call (and no latency) on the public read path.
 *
 * Engine: Cloudflare Workers AI `@cf/meta/m2m100-1.2b` through the `AI`
 * binding (see wrangler.jsonc). No external paid API: Workers AI includes
 * 10,000 neurons/day free per account, and a job translation is a few
 * hundred tokens, so publishing/editing jobs stays inside the free
 * allocation in normal use. When the binding is absent (local dev, Node
 * self-host) or the model call fails, nothing is stored and the portal
 * falls back to the pt-BR originals (plus the embedded glossary for
 * structured fields) — publishing never fails because of translation.
 *
 * Freshness is tracked with `sourceHash`: a SHA-256 of every source field.
 * Editing any translated field makes the stored English stale, and the next
 * publish/edit (or the first English read, as a self-healing backfill for
 * jobs published before this existed) re-translates and overwrites it.
 */

export const JOB_TRANSLATION_MODEL = "@cf/meta/m2m100-1.2b";

export type JobEnglishTranslation = {
  title: string;
  department: string | null;
  location: string | null;
  description: string;
  requirements: string | null;
  benefits: string | null;
  experienceLevel: string | null;
  sector: string | null;
  education: string | null;
  contentSections: Array<{ id: string; title: string; body: string }>;
  questions: Array<{
    id: string;
    label: string;
    placeholder?: string;
    description?: string;
    agreeLabel?: string;
    disagreeLabel?: string;
    optionDescriptions?: string[];
  }>;
  sourceHash: string;
  model: string;
  translatedAt: string;
  /** Incremental translation: fields not yet translated stay in pt-BR. */
  complete?: boolean;
  missing?: string[];
};

type TranslatableJob = Pick<
  Job,
  | "id"
  | "title"
  | "department"
  | "location"
  | "description"
  | "requirements"
  | "benefits"
  | "experienceLevel"
  | "sector"
  | "education"
  | "contentSections"
  | "applicationConfig"
  | "boardConfig"
>;

/** Minimal shape of the Workers AI binding used here (injectable in tests). */
export type WorkersAiRunner = (
  model: string,
  input: { text: string; source_lang: string; target_lang: string },
) => Promise<{ translated_text?: unknown }>;

function workersAiRunner(): WorkersAiRunner | null {
  if (!("Cloudflare" in globalThis)) return null;
  try {
    // The AI binding only exists inside the Worker runtime (wrangler.jsonc).
    const env = getCloudflareContext().env as unknown as {
      AI?: { run: WorkersAiRunner };
    };
    return env.AI ? (model, input) => env.AI!.run(model, input) : null;
  } catch {
    return null;
  }
}

/** Source fields that feed the English translation, in a stable order. */
function sourcePayload(job: TranslatableJob) {
  const questions = normalizeJobApplicationConfig(job.applicationConfig).questions;
  return {
    title: job.title,
    department: job.department,
    location: job.location,
    description: job.description,
    requirements: job.requirements,
    benefits: job.benefits,
    experienceLevel: job.experienceLevel,
    sector: job.sector,
    education: job.education,
    contentSections: parseJobContentSections(job.contentSections),
    questions: questions.map((q) => ({
      id: q.id,
      label: q.label,
      placeholder: q.placeholder,
      description: q.description,
      agreeLabel: q.agreeLabel,
      disagreeLabel: q.disagreeLabel,
      optionDescriptions: q.optionDescriptions,
    })),
  };
}

export async function jobTranslationSourceHash(job: TranslatableJob): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify(sourcePayload(job)));
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Translations container stored inside board_config (no dedicated column). */
export function jobTranslations(job: {
  boardConfig?: unknown;
  translations?: unknown;
}): unknown {
  const cfg = job.boardConfig;
  if (cfg && typeof cfg === "object") {
    const stored = (cfg as Record<string, unknown>).__translations;
    if (stored) return stored;
  }
  return job.translations;
}

/** Stored English translation, or null when absent/malformed. */
export function storedEnglishTranslation(
  translations: unknown,
): JobEnglishTranslation | null {
  if (!translations || typeof translations !== "object") return null;
  const en = (translations as { en?: unknown }).en;
  if (!en || typeof en !== "object") return null;
  const value = en as Partial<JobEnglishTranslation>;
  if (typeof value.title !== "string" || typeof value.description !== "string") return null;
  if (typeof value.sourceHash !== "string") return null;
  return {
    title: value.title,
    department: value.department ?? null,
    location: value.location ?? null,
    description: value.description,
    requirements: value.requirements ?? null,
    benefits: value.benefits ?? null,
    experienceLevel: value.experienceLevel ?? null,
    sector: value.sector ?? null,
    education: value.education ?? null,
    contentSections: Array.isArray(value.contentSections) ? value.contentSections : [],
    questions: Array.isArray(value.questions) ? value.questions : [],
    sourceHash: value.sourceHash,
    model: typeof value.model === "string" ? value.model : JOB_TRANSLATION_MODEL,
    translatedAt: typeof value.translatedAt === "string" ? value.translatedAt : "",
    complete: value.complete !== false,
    missing: Array.isArray(value.missing) ? value.missing.filter((m): m is string => typeof m === "string") : [],
  };
}

/** Stored translation only when it still matches the current pt-BR source. */
export async function freshEnglishTranslation(
  job: TranslatableJob,
): Promise<JobEnglishTranslation | null> {
  const stored = storedEnglishTranslation(jobTranslations(job));
  if (!stored || stored.complete === false) return null;
  return stored.sourceHash === (await jobTranslationSourceHash(job)) ? stored : null;
}

// --- Text translation -------------------------------------------------------
// m2m100 is a plain-text model with a ~512-token window: long text is split
// on sentence boundaries, and HTML is translated text-node by text-node so
// tags/attributes survive untouched.

const MAX_CHUNK_CHARS = 700;

export function splitForTranslation(text: string): string[] {
  if (text.length <= MAX_CHUNK_CHARS) return [text];
  const sentences = text.match(/[^.!?\n]+[.!?\n]*/g) ?? [text];
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length > MAX_CHUNK_CHARS) {
      if (current) chunks.push(current);
      for (let i = 0; i < sentence.length; i += MAX_CHUNK_CHARS) {
        chunks.push(sentence.slice(i, i + MAX_CHUNK_CHARS));
      }
      current = "";
    } else if (current.length + sentence.length > MAX_CHUNK_CHARS) {
      chunks.push(current);
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function translatePlain(
  run: WorkersAiRunner,
  text: string,
): Promise<string> {
  if (!text.trim()) return text;
  const exact = glossaryTranslate(text);
  if (exact) return exact;
  const chunks = splitForTranslation(text);
  const translated: string[] = [];
  for (const chunk of chunks) {
    const leading = chunk.match(/^\s*/)?.[0] ?? "";
    const trailing = chunk.match(/\s*$/)?.[0] ?? "";
    const core = chunk.trim();
    if (!core) {
      translated.push(chunk);
      continue;
    }
    const response = await run(JOB_TRANSLATION_MODEL, {
      text: core,
      source_lang: "portuguese",
      target_lang: "english",
    });
    const value = response?.translated_text;
    if (typeof value !== "string" || !value.trim()) {
      throw new Error("Workers AI returned no translation");
    }
    translated.push(`${leading}${value.trim()}${trailing}`);
  }
  return translated.join("");
}

/** Translate the text nodes of an HTML fragment, preserving all markup. */
export async function translateHtml(
  run: WorkersAiRunner,
  html: string,
): Promise<string> {
  if (!html.trim()) return html;
  if (!html.includes("<")) return translatePlain(run, html);
  const parts = html.split(/(<[^>]+>)/g);
  const out: string[] = [];
  for (const part of parts) {
    out.push(part.startsWith("<") ? part : await translatePlain(run, part));
  }
  return out.join("");
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index]!);
      }
    }),
  );
  return results;
}

/** Build the English translation for a job with the given runner. */
export async function translateJobToEnglish(
  job: TranslatableJob,
  run: WorkersAiRunner,
): Promise<JobEnglishTranslation> {
  const source = sourcePayload(job);
  const missing: string[] = [];
  const guard = async <T,>(field: string, fallback: T, fn: () => Promise<T>): Promise<T> => {
    try { return await fn(); } catch { missing.push(field); return fallback; }
  };
  const plain = (field: string, value: string | null | undefined) =>
    value == null ? Promise.resolve(null) : guard(field, value, () => translatePlain(run, value));
  const html = (field: string, value: string | null | undefined) =>
    value == null ? Promise.resolve(null) : guard(field, value, () => translateHtml(run, value));

  const [title, department, location, description, requirements, benefits, experienceLevel, sector, education] =
    await Promise.all([
      guard("title", source.title, () => translatePlain(run, source.title)),
      plain("department", source.department),
      plain("location", source.location),
      guard("description", source.description, () => translateHtml(run, source.description)),
      html("requirements", source.requirements),
      html("benefits", source.benefits),
      plain("experienceLevel", source.experienceLevel),
      plain("sector", source.sector),
      plain("education", source.education),
    ]);
  const contentSections = await mapWithConcurrency(source.contentSections, 4, async (section) => ({
    id: section.id,
    title: await guard(`section:${section.id}:title`, section.title, () => translatePlain(run, section.title)),
    body: await guard(`section:${section.id}:body`, section.body, () => translateHtml(run, section.body)),
  }));
  const questions = await mapWithConcurrency(source.questions, 4, async (question) => guard(`question:${question.id}`, {
      id: question.id, label: question.label,
      ...(question.placeholder ? { placeholder: question.placeholder } : {}),
      ...(question.description ? { description: question.description } : {}),
      ...(question.agreeLabel ? { agreeLabel: question.agreeLabel } : {}),
      ...(question.disagreeLabel ? { disagreeLabel: question.disagreeLabel } : {}),
      ...(question.optionDescriptions ? { optionDescriptions: question.optionDescriptions } : {}),
    }, async () => ({
    id: question.id,
    label: await translatePlain(run, question.label),
    ...(question.placeholder
      ? { placeholder: await translatePlain(run, question.placeholder) }
      : {}),
    ...(question.description
      ? { description: await translatePlain(run, question.description) }
      : {}),
    ...(question.agreeLabel
      ? { agreeLabel: await translatePlain(run, question.agreeLabel) }
      : {}),
    ...(question.disagreeLabel
      ? { disagreeLabel: await translatePlain(run, question.disagreeLabel) }
      : {}),
    ...(question.optionDescriptions
      ? {
          optionDescriptions: await mapWithConcurrency(
            [...question.optionDescriptions],
            4,
            (option) => translatePlain(run, option),
          ),
        }
      : {}),
  })));

  return {
    title,
    department,
    location,
    description,
    requirements,
    benefits,
    experienceLevel,
    sector,
    education,
    contentSections,
    questions,
    sourceHash: await jobTranslationSourceHash(job),
    model: JOB_TRANSLATION_MODEL,
    translatedAt: new Date().toISOString(),
    complete: missing.length === 0,
    missing,
  };
}

/**
 * Ensure the job's stored English translation is present and fresh.
 * Best-effort by design: returns the translation (stored or newly written)
 * or null when Workers AI is unavailable or fails — callers must never fail
 * a publish/edit/read because translation did not happen.
 */
export async function ensureJobEnglishTranslation(
  job: TranslatableJob,
  run: WorkersAiRunner | null = workersAiRunner(),
): Promise<JobEnglishTranslation | null> {
  try {
    const fresh = await freshEnglishTranslation(job);
    if (fresh) return fresh;
    const stored = storedEnglishTranslation(jobTranslations(job));
    const partial =
      stored && stored.sourceHash === (await jobTranslationSourceHash(job)) ? stored : null;
    if (!run) return partial;
    const translation = await translateJobToEnglish(job, run);
    const cfg =
      job.boardConfig && typeof job.boardConfig === "object"
        ? (job.boardConfig as Record<string, unknown>)
        : {};
    const existing =
      cfg.__translations && typeof cfg.__translations === "object"
        ? (cfg.__translations as Record<string, unknown>)
        : {};
    await db
      .update(jobs)
      .set({ boardConfig: { ...cfg, __translations: { ...existing, en: translation } } })
      .where(eq(jobs.id, job.id));
    return translation;
  } catch (error) {
    console.error("[job-translation] failed", {
      jobId: job.id,
      error: error instanceof Error ? error.message : String(error),
    });
    const stored = storedEnglishTranslation(jobTranslations(job));
    return stored && stored.sourceHash === (await jobTranslationSourceHash(job).catch(() => ""))
      ? stored
      : null;
  }
}
