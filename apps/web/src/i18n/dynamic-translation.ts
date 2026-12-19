/**
 * Automatic translation of recruiter-authored (dynamic) public content.
 *
 * UI chrome is translated by the next-intl catalogs; this module covers the
 * text recruiters type themselves (job titles, descriptions, career-page
 * copy, application questions), which is authored in pt-BR first.
 *
 * No paid API is involved. Two free layers, in order:
 *
 * 1. An embedded pt-BR -> en glossary for structured/short fields
 *    (departments, workplace terms, common job-title patterns and section
 *    headings). Always available, zero network, zero cost.
 * 2. An optional self-hosted LibreTranslate endpoint (AGPL, Argos Translate
 *    models on your own CPU) configured with LIBRETRANSLATE_URL (and
 *    LIBRETRANSLATE_API_KEY when the instance requires one). When set, free
 *    text such as job descriptions is machine-translated through it and the
 *    result is cached (in-isolate memory + the Cloudflare Cache API when
 *    present), so each distinct text is translated once.
 *
 * Anything that cannot be translated (no endpoint, endpoint down, timeout,
 * malformed response) falls back to the original text: the English portal
 * degrades to mixed language, never to an error page. pt-BR rendering never
 * calls this module's network path at all.
 */

export type DynamicTextFormat = "text" | "html";

export type DynamicTranslationOptions = {
  /** Visitor locale. Only "en" triggers translation; anything else is a no-op. */
  targetLocale: string;
  /** Language the content was authored in. Defaults to pt-BR. */
  sourceLocale?: string;
  /** Injectable for tests; defaults to the LIBRETRANSLATE_URL env var. */
  endpoint?: string | null;
  apiKey?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

/** Exact structured values, matched case/accent-insensitively on the whole string. */
const GLOSSARY: Record<string, string> = {
  // Departments / areas
  tecnologia: "Technology",
  "tecnologia da informacao": "Information Technology",
  ti: "IT",
  produto: "Product",
  design: "Design",
  administrativo: "Administration",
  comercial: "Sales",
  vendas: "Sales",
  marketing: "Marketing",
  "seguranca da informacao": "Information Security",
  ciberseguranca: "Cybersecurity",
  engenharia: "Engineering",
  operacoes: "Operations",
  financeiro: "Finance",
  "recursos humanos": "Human Resources",
  pessoas: "People",
  dados: "Data",
  "inteligencia artificial": "Artificial Intelligence",
  suporte: "Support",
  "atendimento ao cliente": "Customer Support",
  juridico: "Legal",
  qualidade: "Quality",
  pesquisa: "Research",
  "pesquisa e desenvolvimento": "Research & Development",
  inovacao: "Innovation",
  projetos: "Projects",
  consultoria: "Consulting",
  industria: "Industry",
  saude: "Health",
  educacao: "Education",
  // Workplace / contract terms
  remoto: "Remote",
  remota: "Remote",
  hibrido: "Hybrid",
  hibrida: "Hybrid",
  presencial: "On-site",
  "tempo integral": "Full-time",
  "meio periodo": "Part-time",
  "periodo integral": "Full-time",
  estagio: "Internship",
  "estagio obrigatorio": "Mandatory internship",
  "estagio nao obrigatorio": "Non-mandatory internship",
  aprendiz: "Apprentice",
  "jovem aprendiz": "Young apprentice",
  temporario: "Temporary",
  efetivo: "Permanent",
  "pessoa juridica": "Contractor (PJ)",
  autonomo: "Freelance",
  // Places
  brasil: "Brazil",
  "todo o brasil": "All of Brazil",
  "brasil inteiro": "All of Brazil",
  // Common section headings inside descriptions
  "sobre a vaga": "About the role",
  "sobre nos": "About us",
  "sobre a empresa": "About the company",
  responsabilidades: "Responsibilities",
  "suas responsabilidades": "Your responsibilities",
  "o que voce vai fazer": "What you will do",
  "o que esperamos": "What we expect",
  requisitos: "Requirements",
  "requisitos obrigatorios": "Must-have requirements",
  "requisitos desejaveis": "Nice-to-have requirements",
  qualificacoes: "Qualifications",
  beneficios: "Benefits",
  "o que oferecemos": "What we offer",
  "como se candidatar": "How to apply",
  "processo seletivo": "Selection process",
  "etapas do processo": "Process steps",
  "quem somos": "Who we are",
  "nossa cultura": "Our culture",
  "venha fazer parte": "Come join us",
  "vagas abertas": "Open positions",
  "nossas vagas abertas": "Our open positions",
  "ver vagas": "View jobs",
  "ver vagas abertas": "See open roles",
  "candidate-se": "Apply now",
  "candidatar-se": "Apply",
  "fale conosco": "Get in touch",
  carreiras: "Careers",
  "visao geral": "Overview",
  depoimentos: "Testimonials",
  "perguntas frequentes": "Frequently asked questions",
  "como contratamos": "How we hire",
  sobre: "About",
  // Experience levels
  junior: "Junior",
  pleno: "Mid-level",
  senior: "Senior",
  especialista: "Specialist",
  "sem experiencia": "No experience required",
};

/** Phrase substitutions for short fields (titles, labels) when no endpoint is set. */
const PHRASE_RULES: Array<[RegExp, string]> = [
  [/\bestágio obrigatório\b/gi, "mandatory internship"],
  [/\bestágio não obrigatório\b/gi, "non-mandatory internship"],
  [/\bestágio\b/gi, "internship"],
  [/\bestagiári[oa]\b/gi, "intern"],
  [/\bpessoa desenvolvedora\b/gi, "software developer"],
  [/\bdesenvolvedor\(a\)\b/gi, "developer"],
  [/\bdesenvolvedora?\b/gi, "developer"],
  [/\bengenheir[oa] de software\b/gi, "software engineer"],
  [/\banalista de\b/gi, "analyst,"],
  [/\banalista\b/gi, "analyst"],
  [/\bgerente de\b/gi, "manager,"],
  [/\bgerente\b/gi, "manager"],
  [/\bcoordenador\(a\) de\b/gi, "coordinator,"],
  [/\bcoordenadora?\b/gi, "coordinator"],
  [/\bespecialista em\b/gi, "specialist in"],
  [/\bespecialista\b/gi, "specialist"],
  [/\bassistente de\b/gi, "assistant,"],
  [/\bassistente\b/gi, "assistant"],
  [/\bauxiliar de\b/gi, "assistant,"],
  [/\bauxiliar\b/gi, "assistant"],
  [/\bsegurança da informação\b/gi, "information security"],
  [/\binteligência artificial\b/gi, "artificial intelligence"],
  [/\bciência de dados\b/gi, "data science"],
  [/\brecursos humanos\b/gi, "human resources"],
  [/\bjúnior\b/gi, "junior"],
  [/\bpleno\b/gi, "mid-level"],
  [/\bsênior\b/gi, "senior"],
  [/\btecnologia\b/gi, "technology"],
  [/\bproduto\b/gi, "product"],
  [/\bcomercial\b/gi, "sales"],
  [/\bdados\b/gi, "data"],
  [/\bremoto\b/gi, "remote"],
  [/\bhíbrido\b/gi, "hybrid"],
  [/\bpresencial\b/gi, "on-site"],
  [/\btempo integral\b/gi, "full-time"],
  [/\bmeio período\b/gi, "part-time"],
  [/\bem\b(?=\s+[A-ZÀ-Ú])/g, "in"],
  [/\bde\b(?=\s+[A-ZÀ-Ú])/g, "of"],
];

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.:;!?]+$/, "")
    .replace(/\s+/g, " ");
}

function capitalizeLike(source: string, translated: string): string {
  if (!source || !translated) return translated;
  const first = source.trimStart()[0] ?? "";
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return translated[0]!.toUpperCase() + translated.slice(1);
  }
  return translated;
}

/** Glossary translation of one short/structured value, or null when unknown. */
export function glossaryTranslate(value: string): string | null {
  const hit = GLOSSARY[normalizeKey(value)];
  return hit ? capitalizeLike(value, hit) : null;
}

/**
 * Best-effort offline translation of a short plain-text field: exact glossary
 * first, then phrase rules. Returns the original when nothing matched, so
 * proper nouns and already-English text pass through untouched.
 */
export function offlineTranslateShort(value: string): string {
  const exact = glossaryTranslate(value);
  if (exact) return exact;
  if (value.length > 120) return value;
  let out = value;
  for (const [pattern, replacement] of PHRASE_RULES) {
    out = out.replace(pattern, (match) => {
      // Title-case multi-word replacements when the source phrase is
      // title-cased ("Segurança da Informação" -> "Information Security").
      const words = match.split(/\s+/).filter((w) => w.length > 2);
      const titleCased = words.length > 1 && words.every((w) => w[0] === w[0]!.toUpperCase());
      const cased = titleCased
        ? replacement.replace(/\b[a-z]/g, (c) => c.toUpperCase())
        : replacement;
      return capitalizeLike(match, cased);
    });
  }
  return out;
}

/**
 * Offline translation of a long body: only whole heading-like text nodes
 * (between > and <, or a standalone line) that exactly match the glossary
 * are replaced. Body copy is never mangled by phrase rules.
 */
export function offlineTranslateBody(value: string, format: DynamicTextFormat): string {
  if (format === "html") {
    return value.replace(/>([^<]+)</g, (whole, text: string) => {
      const hit = glossaryTranslate(text);
      return hit ? `>${hit}<` : whole;
    });
  }
  return value
    .split("\n")
    .map((line) => glossaryTranslate(line) ?? line)
    .join("\n");
}

// --- Cache -----------------------------------------------------------------
// Per-isolate memory cache; on Workers the Cache API additionally shares
// translations across isolates in the same colo. Both are best-effort.

const MEMORY_CACHE = new Map<string, string>();
const MEMORY_CACHE_MAX = 1000;
const CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;

async function cacheKey(source: string, target: string, format: string, text: string): Promise<string> {
  const data = new TextEncoder().encode(`${source}>${target}:${format}:${text}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

type CacheStorageLike = { default?: { match: (r: Request) => Promise<Response | undefined>; put: (r: Request, res: Response) => Promise<void> } };

function edgeCache() {
  try {
    return (globalThis as { caches?: CacheStorageLike }).caches?.default ?? null;
  } catch {
    return null;
  }
}

async function cacheGet(key: string): Promise<string | null> {
  const hit = MEMORY_CACHE.get(key);
  if (hit !== undefined) return hit;
  const cache = edgeCache();
  if (!cache) return null;
  try {
    const response = await cache.match(new Request(`https://translation-cache.invalid/${key}`));
    if (!response) return null;
    const text = await response.text();
    memorySet(key, text);
    return text;
  } catch {
    return null;
  }
}

function memorySet(key: string, value: string) {
  if (MEMORY_CACHE.size >= MEMORY_CACHE_MAX) {
    const oldest = MEMORY_CACHE.keys().next().value;
    if (oldest !== undefined) MEMORY_CACHE.delete(oldest);
  }
  MEMORY_CACHE.set(key, value);
}

async function cacheSet(key: string, value: string): Promise<void> {
  memorySet(key, value);
  const cache = edgeCache();
  if (!cache) return;
  try {
    await cache.put(
      new Request(`https://translation-cache.invalid/${key}`),
      new Response(value, { headers: { "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}` } }),
    );
  } catch {
    // Cache is an optimization; a failed put must never break rendering.
  }
}

/** Test hook: forget in-isolate translations. */
export function clearDynamicTranslationCache() {
  MEMORY_CACHE.clear();
}

// --- LibreTranslate endpoint ------------------------------------------------

function resolveEndpoint(options: DynamicTranslationOptions): string | null {
  const raw = options.endpoint !== undefined ? options.endpoint : process.env.LIBRETRANSLATE_URL;
  if (!raw?.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const path = url.pathname.replace(/\/+$/, "");
    url.pathname = path.endsWith("/translate") ? path : `${path}/translate`;
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

const MAX_BATCH_CHARS = 8000;
const MAX_BATCH_ITEMS = 50;

async function libreTranslateBatch(
  endpoint: string,
  texts: string[],
  format: DynamicTextFormat,
  source: string,
  options: DynamicTranslationOptions,
): Promise<string[] | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const apiKey = options.apiKey !== undefined ? options.apiKey : process.env.LIBRETRANSLATE_API_KEY;
  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: texts,
        source,
        target: "en",
        format,
        ...(apiKey ? { api_key: apiKey } : {}),
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { translatedText?: unknown };
    const translated = payload.translatedText;
    if (typeof translated === "string" && texts.length === 1) return [translated];
    if (
      Array.isArray(translated) &&
      translated.length === texts.length &&
      translated.every((item) => typeof item === "string" && item.trim().length > 0)
    ) {
      return translated as string[];
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Translate a batch of dynamic texts to English when the visitor locale is
 * English and the content was not authored in English. Order and length are
 * preserved; untranslatable entries keep their original value.
 */
export async function translateDynamicTexts(
  texts: readonly string[],
  format: DynamicTextFormat,
  options: DynamicTranslationOptions,
): Promise<string[]> {
  const sourceLocale = options.sourceLocale ?? "pt-BR";
  if (options.targetLocale !== "en" || sourceLocale === "en" || texts.length === 0) {
    return [...texts];
  }
  const source = sourceLocale.split("-")[0] || "pt";
  const endpoint = resolveEndpoint(options);
  const results = new Array<string>(texts.length);
  const pending: Array<{ index: number; text: string; key: string }> = [];

  for (let i = 0; i < texts.length; i++) {
    const text = texts[i] ?? "";
    if (!text.trim()) {
      results[i] = text;
      continue;
    }
    // Structured values the glossary knows never need the network.
    const exact = format === "text" ? glossaryTranslate(text) : null;
    if (exact) {
      results[i] = exact;
      continue;
    }
    const key = await cacheKey(source, "en", format, text);
    const cached = await cacheGet(key);
    if (cached !== null) {
      results[i] = cached;
      continue;
    }
    pending.push({ index: i, text, key });
  }

  if (pending.length > 0 && endpoint) {
    // Chunk so one huge description cannot stall or fail the whole batch.
    let chunk: typeof pending = [];
    let chunkChars = 0;
    const flush = async () => {
      if (chunk.length === 0) return;
      const translated = await libreTranslateBatch(
        endpoint,
        chunk.map((item) => item.text),
        format,
        source,
        options,
      );
      if (translated) {
        for (let j = 0; j < chunk.length; j++) {
          results[chunk[j]!.index] = translated[j]!;
          await cacheSet(chunk[j]!.key, translated[j]!);
        }
      }
      chunk = [];
      chunkChars = 0;
    };
    for (const item of pending) {
      if (chunk.length >= MAX_BATCH_ITEMS || (chunkChars > 0 && chunkChars + item.text.length > MAX_BATCH_CHARS)) {
        await flush();
      }
      chunk.push(item);
      chunkChars += item.text.length;
    }
    await flush();
  }

  for (const item of pending) {
    if (results[item.index] === undefined) {
      results[item.index] =
        format === "text" && item.text.length <= 120
          ? offlineTranslateShort(item.text)
          : offlineTranslateBody(item.text, format);
    }
  }
  return results;
}

/** Convenience wrapper for a single value. */
export async function translateDynamicText(
  text: string,
  format: DynamicTextFormat,
  options: DynamicTranslationOptions,
): Promise<string> {
  const [translated] = await translateDynamicTexts([text], format, options);
  return translated ?? text;
}
