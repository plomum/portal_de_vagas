import "server-only";

import {
  translateDynamicTexts,
  type DynamicTextFormat,
} from "@/i18n/dynamic-translation";
import type { JobApplicationConfig } from "@/features/jobs/config";
import { parseJobContentSections } from "@/features/jobs/config";
import {
  ensureJobEnglishTranslation,
  jobTranslations,
  storedEnglishTranslation,
  type JobEnglishTranslation,
} from "@/features/jobs/translation";

import type { CareerPageConfig } from "./config";
import type { Job as BoardJob } from "./types";

/**
 * Localize recruiter-authored public content for the visitor.
 *
 * Jobs and career-page copy are authored in pt-BR first; when the visitor
 * picked English, job content comes from the stored English translation
 * (`board_config.__translations.en`, written at publish/edit time via Workers AI —
 * see jobs/translation.ts), self-healing through
 * {@link ensureJobEnglishTranslation} when it is missing or stale.
 * Career-page copy and anything without a stored translation fall back to
 * {@link translateDynamicTexts} (embedded glossary, plus an optional
 * self-hosted LibreTranslate endpoint), and ultimately to the pt-BR
 * original. For pt-BR visitors this is a pure no-op and the original
 * objects are returned untouched.
 */

class TextBatch {
  private texts: string[] = [];
  private formats: DynamicTextFormat[] = [];

  /** Register a value; returns a resolver to call after {@link run}. */
  add(value: string | null | undefined, format: DynamicTextFormat = "text"): () => string {
    const original = value ?? "";
    if (!original.trim()) return () => original;
    const index = this.texts.length;
    this.texts.push(original);
    this.formats.push(format);
    return () => this.results[index] ?? original;
  }

  private results: string[] = [];

  async run(targetLocale: string, sourceLocale: string): Promise<void> {
    this.results = new Array(this.texts.length);
    for (const format of ["text", "html"] as const) {
      const indexes = this.formats.flatMap((f, i) => (f === format ? [i] : []));
      if (indexes.length === 0) continue;
      const translated = await translateDynamicTexts(
        indexes.map((i) => this.texts[i]!),
        format,
        { targetLocale, sourceLocale },
      );
      indexes.forEach((index, j) => {
        this.results[index] = translated[j] ?? this.texts[index]!;
      });
    }
  }
}

function isEnglish(targetLocale: string, sourceLocale: string): boolean {
  return targetLocale === "en" && sourceLocale !== "en";
}

/** Career-page config with every recruiter-authored string localized. */
export async function localizeCareerConfig(
  config: CareerPageConfig,
  targetLocale: string,
): Promise<CareerPageConfig> {
  if (!isEnglish(targetLocale, config.language)) return config;
  const batch = new TextBatch();
  const heroHeadline = batch.add(config.hero.headline);
  const heroSubhead = batch.add(config.hero.subhead);
  const heroCta = batch.add(config.hero.ctaButtonText);
  const heroEyebrow = batch.add(config.hero.eyebrow);
  const introBody = batch.add(config.intro.body, "html");
  const chips = config.intro.chips.map((chip) => batch.add(chip.label));
  const overviewTitle = batch.add(config.overview.title);
  const stats = config.overview.stats.map((stat) => batch.add(stat.label));
  const valuesTitle = batch.add(config.values.title);
  const values = config.values.items.map((item) => ({
    title: batch.add(item.title),
    body: batch.add(item.body),
  }));
  const testimonialsTitle = batch.add(config.testimonials.title);
  const testimonials = config.testimonials.items.map((item) => ({
    quote: batch.add(item.quote),
    role: batch.add(item.role),
  }));
  const faqTitle = batch.add(config.faq.title);
  const faq = config.faq.items.map((item) => ({ q: batch.add(item.q), a: batch.add(item.a, "html") }));
  const positionsTitle = batch.add(config.positions.title);
  const ctaTitle = batch.add(config.cta.title);
  const ctaBody = batch.add(config.cta.body);
  const ctaButton = batch.add(config.cta.buttonText);
  const processTitle = batch.add(config.process?.title);
  const processSteps = (config.process?.steps ?? []).map((step) => ({
    title: batch.add(step.title),
    body: batch.add(step.body),
  }));
  const seoTitle = batch.add(config.seo.title);
  const seoDescription = batch.add(config.seo.description);

  await batch.run(targetLocale, config.language);

  return {
    ...config,
    hero: {
      ...config.hero,
      headline: heroHeadline(),
      subhead: heroSubhead(),
      ctaButtonText: heroCta(),
      eyebrow: heroEyebrow(),
    },
    intro: {
      ...config.intro,
      body: introBody(),
      chips: config.intro.chips.map((chip, i) => ({ ...chip, label: chips[i]!() })),
    },
    overview: {
      ...config.overview,
      title: overviewTitle(),
      stats: config.overview.stats.map((stat, i) => ({ ...stat, label: stats[i]!() })),
    },
    values: {
      ...config.values,
      title: valuesTitle(),
      items: config.values.items.map((item, i) => ({
        ...item,
        title: values[i]!.title(),
        body: values[i]!.body(),
      })),
    },
    testimonials: {
      ...config.testimonials,
      title: testimonialsTitle(),
      items: config.testimonials.items.map((item, i) => ({
        ...item,
        quote: testimonials[i]!.quote(),
        role: testimonials[i]!.role(),
      })),
    },
    faq: {
      ...config.faq,
      title: faqTitle(),
      items: config.faq.items.map((item, i) => ({ q: faq[i]!.q(), a: faq[i]!.a() })),
    },
    positions: { ...config.positions, title: positionsTitle() },
    cta: { ...config.cta, title: ctaTitle(), body: ctaBody(), buttonText: ctaButton() },
    process: config.process
      ? {
          ...config.process,
          title: processTitle(),
          steps: config.process.steps.map((step, i) => ({
            ...step,
            title: processSteps[i]!.title(),
            body: processSteps[i]!.body(),
          })),
        }
      : config.process,
    seo: { ...config.seo, title: seoTitle(), description: seoDescription() },
  };
}

/** Board job cards (title/department/location) localized. */
export async function localizeBoardJobs<T extends BoardJob>(
  jobs: T[],
  targetLocale: string,
  sourceLocale: string,
): Promise<T[]> {
  if (!isEnglish(targetLocale, sourceLocale) || jobs.length === 0) return jobs;
  const stored = jobs.map((job) => storedEnglishTranslation(jobTranslations(job)));
  const batch = new TextBatch();
  const fields = jobs.map((job, i) => ({
    title: stored[i] ? () => stored[i]!.title : batch.add(job.title),
    department: stored[i]?.department
      ? () => stored[i]!.department!
      : batch.add(job.department),
    location: stored[i]?.location ? () => stored[i]!.location! : batch.add(job.location),
  }));
  await batch.run(targetLocale, sourceLocale);
  return jobs.map((job, i) => ({
    ...job,
    title: fields[i]!.title(),
    department: job.department ? fields[i]!.department() : job.department,
    location: job.location ? fields[i]!.location() : job.location,
  }));
}

type LocalizableJob = {
  id?: string;
  translations?: unknown;
  applicationConfig?: unknown;
  sector?: string | null;
  education?: string | null;
  title: string;
  department: string | null;
  location: string | null;
  description: string;
  requirements?: string | null;
  benefits?: string | null;
  contentSections?: unknown;
  experienceLevel?: string | null;
};

/** A full public job (chrome fields + rich body + content sections) localized. */
export async function localizePublicJob<T extends LocalizableJob>(
  job: T,
  targetLocale: string,
  sourceLocale: string,
  storedEn?: JobEnglishTranslation | null,
): Promise<T> {
  if (!isEnglish(targetLocale, sourceLocale)) return job;
  // Stored English (written at publish/edit) is the primary source. With a
  // full job row we can also self-heal a missing/stale translation here —
  // the first English read backfills jobs published before this existed.
  const en =
    storedEn ??
    (job.id && job.applicationConfig !== undefined && job.contentSections !== undefined
      ? await ensureJobEnglishTranslation(
          job as Parameters<typeof ensureJobEnglishTranslation>[0],
        )
      : storedEnglishTranslation(jobTranslations(job)));
  if (en) {
    return {
      ...job,
      title: en.title,
      department: job.department ? (en.department ?? job.department) : job.department,
      location: job.location ? (en.location ?? job.location) : job.location,
      experienceLevel: job.experienceLevel
        ? (en.experienceLevel ?? job.experienceLevel)
        : job.experienceLevel,
      description: en.description,
      requirements: job.requirements ? (en.requirements ?? job.requirements) : job.requirements,
      benefits: job.benefits ? (en.benefits ?? job.benefits) : job.benefits,
      contentSections:
        en.contentSections.length > 0 ? en.contentSections : job.contentSections,
    };
  }
  const sections = parseJobContentSections(job.contentSections);
  const batch = new TextBatch();
  const title = batch.add(job.title);
  const department = batch.add(job.department);
  const location = batch.add(job.location);
  const experienceLevel = batch.add(job.experienceLevel);
  const description = batch.add(job.description, "html");
  const requirements = batch.add(job.requirements, "html");
  const benefits = batch.add(job.benefits, "html");
  const sectionFields = sections.map((section) => ({
    title: batch.add(section.title),
    body: batch.add(section.body, "html"),
  }));
  await batch.run(targetLocale, sourceLocale);
  return {
    ...job,
    title: title(),
    department: job.department ? department() : job.department,
    location: job.location ? location() : job.location,
    experienceLevel: job.experienceLevel ? experienceLevel() : job.experienceLevel,
    description: description(),
    requirements: job.requirements ? requirements() : job.requirements,
    benefits: job.benefits ? benefits() : job.benefits,
    contentSections:
      sections.length > 0
        ? sections.map((section, i) => ({
            ...section,
            title: sectionFields[i]!.title(),
            body: sectionFields[i]!.body(),
          }))
        : job.contentSections,
  };
}

/** Application form custom labels/questions localized; ids and types untouched. */
export async function localizeApplicationConfig(
  config: JobApplicationConfig,
  targetLocale: string,
  sourceLocale: string,
  storedQuestions?: JobEnglishTranslation["questions"] | null,
): Promise<JobApplicationConfig> {
  if (!isEnglish(targetLocale, sourceLocale)) return config;
  const storedById = new Map((storedQuestions ?? []).map((q) => [q.id, q]));
  const batch = new TextBatch();
  const sectionFields = Object.values(config.sections).flatMap((section) =>
    Object.values(section).map((field) => ({
      field,
      label: batch.add(field.label),
      hint: batch.add(field.hint),
    })),
  );
  const questions = config.questions.map((question) => {
    const stored = storedById.get(question.id);
    const pick = (value: string | undefined, storedValue: string | undefined) =>
      storedValue ? () => storedValue : batch.add(value);
    return {
      label: pick(question.label, stored?.label),
      placeholder: pick(question.placeholder, stored?.placeholder),
      description: pick(question.description, stored?.description),
      agreeLabel: pick(question.agreeLabel, stored?.agreeLabel),
      disagreeLabel: pick(question.disagreeLabel, stored?.disagreeLabel),
      optionDescriptions: (question.optionDescriptions ?? []).map((option, j) =>
        pick(option, stored?.optionDescriptions?.[j]),
      ),
    };
  });
  await batch.run(targetLocale, sourceLocale);

  const sections = structuredClone(config.sections);
  const clonedFields = Object.values(sections).flatMap((section) => Object.values(section));
  sectionFields.forEach((entry, i) => {
    const target = clonedFields[i]!;
    if (entry.field.label) target.label = entry.label();
    if (entry.field.hint) target.hint = entry.hint();
  });

  return {
    ...config,
    sections,
    questions: config.questions.map((question, i) => ({
      ...question,
      label: questions[i]!.label(),
      ...(question.placeholder ? { placeholder: questions[i]!.placeholder() } : {}),
      ...(question.description ? { description: questions[i]!.description() } : {}),
      ...(question.agreeLabel ? { agreeLabel: questions[i]!.agreeLabel() } : {}),
      ...(question.disagreeLabel ? { disagreeLabel: questions[i]!.disagreeLabel() } : {}),
      // Select option values are submitted back and stored as the answer, so
      // they are never translated; only their display-only descriptions are.
      ...(question.optionDescriptions
        ? {
            optionDescriptions: question.optionDescriptions.map(
              (_, j) => questions[i]!.optionDescriptions[j]!(),
            ),
          }
        : {}),
    })),
  };
}
