import "server-only";

import type { Metadata } from "next";
import { getTranslations } from "@/i18n/server";

import type { CareerPageConfig } from "./config";
import type { WorkspaceBoardBranding } from "@/features/workspaces/board";
import type { Job } from "@harly/db";
import { publicDefaultLocale, type Locale } from "@/i18n/config";
import { translateDynamicTexts } from "@/i18n/dynamic-translation";
import { jobTranslations, storedEnglishTranslation } from "@/features/jobs/translation";
import { publicBoardLinks, type PublicBoardLinks } from "@/lib/public-board-urls";
import { getPublicBoardBase } from "@/lib/public-urls";

function origin() {
  const configured =
    process.env.HARLY_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.BETTER_AUTH_URL;
  // A production deployment without a public URL should never publish
  // localhost as its canonical origin. Relative URLs remain valid metadata
  // until the deployment is configured correctly.
  const value = (configured ?? (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000")).replace(/\/$/, "");
  // Canonical host is people.plomum.com only: a legacy .com.br env value
  // must never be published as the canonical/OG origin (no DNS there).
  try {
    const hostname = new URL(value).hostname;
    if (hostname === "plomum.com.br" || hostname.endsWith(".plomum.com.br")) {
      return "https://people.plomum.com";
    }
  } catch {
    // Relative/empty value: keep the existing fallback behaviour.
  }
  return value;
}

function plainText(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Canonical URLs for a workspace board. The workspace served at the site root
 * is canonical at `/` and `/jobs/<slug>` even when reached through an old
 * `/board/<slug>` link; other workspaces stay under `/board/<slug>`.
 */
export async function canonicalBoardLinks(workspaceSlug: string): Promise<PublicBoardLinks> {
  return publicBoardLinks(await getPublicBoardBase(workspaceSlug), origin());
}

function robots(indexable: boolean) {
  return indexable ? { index: true, follow: true } : { index: false, follow: true };
}

const PLOMUM_FAVICONS = [{ url: "/favicon.ico" }, { url: "/icon.png", type: "image/png" }, { url: "/plomum/icon_dark.svg", media: "(prefers-color-scheme: light)" }, { url: "/plomum/icon_light.svg", media: "(prefers-color-scheme: dark)" }];

/** Open Graph wants language_TERRITORY. */
const OG_LOCALE: Record<Locale, string> = {
  en: "en_US",
  es: "es_ES",
  "pt-BR": "pt_BR",
  de: "de_DE",
  fr: "fr_FR",
  "nl-NL": "nl_NL",
};

function ogLocale(locale: string): string {
  return OG_LOCALE[locale as Locale] ?? OG_LOCALE[publicDefaultLocale];
}

export async function publicBoardMetadata(
  workspace: WorkspaceBoardBranding,
  config: CareerPageConfig,
  locale: string = publicDefaultLocale,
): Promise<Metadata> {
  const t = await getTranslations({ namespace: "server.careerPage.seo", locale });
  const url = (await canonicalBoardLinks(workspace.slug)).boardUrl;
  // Meta copy follows the visitor locale: catalog fallbacks via next-intl,
  // recruiter-authored title/description via dynamic translation.
  const [seoTitle, seoDescription, workspaceDescription, workspaceTagline] =
    await translateDynamicTexts(
      [config.seo.title, config.seo.description, workspace.description ?? "", workspace.tagline ?? ""],
      "text",
      { targetLocale: locale, sourceLocale: config.language },
    );
  const title = seoTitle || workspace.name || t("boardTitleFallback");
  const description =
    seoDescription ||
    workspaceDescription ||
    workspaceTagline ||
    t("boardDescription", { name: workspace.name });
  const image = config.seo.socialImageUrl ?? config.hero.imageUrl ?? workspace.heroImageUrl ?? workspace.logoUrl ?? undefined;

  return {
    title,
    description,
    robots: robots(config.seo.indexable),
    alternates: { canonical: url },
    icons: { icon: PLOMUM_FAVICONS },
    openGraph: { type: "website", url, title, description, siteName: workspace.name, locale: ogLocale(locale), alternateLocale: [ogLocale(locale === "en" ? publicDefaultLocale : "en")], images: image ? [{ url: image }] : undefined },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}

export async function publicJobMetadata(
  workspace: WorkspaceBoardBranding,
  config: CareerPageConfig,
  job: Job,
  locale: string = publicDefaultLocale,
): Promise<Metadata> {
  const t = await getTranslations({ namespace: "server.careerPage.seo", locale });
  const url = (await canonicalBoardLinks(workspace.slug)).jobUrl(job.slug);
  const storedEn = locale === "en" ? storedEnglishTranslation(jobTranslations(job)) : null;
  const [jobTitle, jobDescription] = storedEn
    ? [storedEn.title, plainText(storedEn.description).slice(0, 180)]
    : await translateDynamicTexts(
        [job.title, plainText(job.description).slice(0, 180)],
        "text",
        { targetLocale: locale, sourceLocale: config.language },
      );
  const title = t("jobTitle", { title: jobTitle, name: workspace.name });
  const description =
    jobDescription ||
    t("jobDescription", { title: jobTitle, name: workspace.name });
  const image = config.seo.socialImageUrl ?? config.hero.imageUrl ?? workspace.heroImageUrl ?? workspace.logoUrl ?? undefined;
  return {
    title,
    description,
    robots: robots(config.seo.indexable),
    alternates: { canonical: url },
    icons: { icon: PLOMUM_FAVICONS },
    openGraph: { type: "website", url, title, description, siteName: workspace.name, locale: ogLocale(locale), alternateLocale: [ogLocale(locale === "en" ? publicDefaultLocale : "en")], images: image ? [{ url: image }] : undefined },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}

/**
 * schema.org JobPosting for a public job page. `url` is the job's canonical
 * URL (the same one the page declares as canonical and the sitemap lists), and
 * `identifier` is the job's stable id within the hiring workspace.
 */
export function jobPostingJsonLd(workspace: WorkspaceBoardBranding, job: Job, url: string, locale: string = publicDefaultLocale) {
  const employmentType: Record<Job["employmentType"], string> = {
    full_time: "FULL_TIME", part_time: "PART_TIME", contract: "CONTRACTOR", internship: "INTERN",
  };
  const posting: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    inLanguage: locale === "en" ? "en" : publicDefaultLocale,
    url,
    identifier: { "@type": "PropertyValue", name: workspace.name, value: job.id },
    title: job.title,
    description: job.description,
    datePosted: (job.publishedAt ?? job.createdAt).toISOString(),
    employmentType: employmentType[job.employmentType],
    hiringOrganization: { "@type": "Organization", name: workspace.name, sameAs: workspace.websiteUrl ?? undefined, logo: workspace.logoUrl ?? undefined },
  };
  if (job.validThrough) posting.validThrough = job.validThrough.toISOString();
  if (job.workplaceType === "remote") {
    posting.jobLocationType = "TELECOMMUTE";
    const countries = Array.isArray(job.remoteEligibleCountries) ? job.remoteEligibleCountries.filter((value): value is string => typeof value === "string") : [];
    if (countries.length) posting.applicantLocationRequirements = countries.map((addressCountry) => ({ "@type": "Country", addressCountry }));
  } else if (job.location || job.jobLocationCountry) {
    posting.jobLocation = { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: job.location ?? undefined, addressRegion: job.jobLocationRegion ?? undefined, addressCountry: job.jobLocationCountry ?? undefined } };
  }
  if (job.salaryMin != null && job.salaryMax != null && job.currency && job.salaryPeriod) {
    posting.baseSalary = { "@type": "MonetaryAmount", currency: job.currency, value: { "@type": "QuantitativeValue", minValue: job.salaryMin, maxValue: job.salaryMax, unitText: job.salaryPeriod === "annual" ? "YEAR" : job.salaryPeriod === "hourly" ? "HOUR" : "MONTH" } };
  }
  return posting;
}

/** Escape JSON before placing it inside an HTML script raw-text element. */
export function serializeJsonLd(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

