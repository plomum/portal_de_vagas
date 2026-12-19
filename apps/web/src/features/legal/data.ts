import "server-only";

import { eq } from "drizzle-orm";
import { getLocale, getTranslations } from "@/i18n/server";

import { isDemoMode } from "@harly/config";
import { db, workspaceSettings, organization } from "@harly/db";

import {
  defaultLegalPageContent,
  isBuiltInLegalSlug,
} from "./default-legal-content";
import { DEMO_LEGAL_PAGES } from "./demo-legal-content";

const LEGAL_SLUG_MAP: Record<string, string> = {
  "privacy-policy": "privacyPolicy",
  "terms-of-service": "termsOfService",
  "cookie-policy": "cookiePolicy",
  "security-policy": "securityPolicy",
  "candidate-notice": "candidateNotice",
  "ai-transparency-notice": "aiTransparencyNotice",
};

export const VALID_LEGAL_SLUGS = Object.keys(LEGAL_SLUG_MAP);

/**
 * Slugs that resolve for a workspace: every built-in page (footer links
 * must never 404) plus any extra page the workspace authored.
 */
function publishedLegalSlugs(
  pages: Record<string, string> | null,
): string[] {
  return VALID_LEGAL_SLUGS.filter(
    (s) => isBuiltInLegalSlug(s) || Boolean(pages?.[LEGAL_SLUG_MAP[s]]?.trim()),
  );
}

/** Display title for every legal page slug, in the request locale. */
export async function getLegalPageTitles(): Promise<Record<string, string>> {
  const t = await getTranslations("labels.legal.pageTitles");
  return Object.fromEntries(
    VALID_LEGAL_SLUGS.map((slug) => [slug, t(LEGAL_SLUG_MAP[slug])]),
  );
}

/** Demo only: fill pages the workspace has not authored with sample content. */
function withDemoFallback(pages: Record<string, string> | null): Record<string, string> | null {
  if (!isDemoMode()) return pages;
  const merged: Record<string, string> = { ...DEMO_LEGAL_PAGES };
  for (const [k, v] of Object.entries(pages ?? {})) if (v) merged[k] = v;
  return merged;
}

export type LegalPageData = {
  workspaceName: string;
  workspaceSlug: string;
  logoUrl: string | null;
  primaryColor: string;
  websiteUrl: string | null;
  pageTitle: string;
  pageSlug: string;
  content: string;
  /** All published legal page slugs for this workspace , used for footer nav. */
  publishedSlugs: string[];
  /** The workspace removed Harly branding from candidate-facing pages. */
  hideHarlyBranding: boolean;
};

export type LegalIndexData = {
  workspaceName: string;
  workspaceSlug: string;
  logoUrl: string | null;
  primaryColor: string;
  websiteUrl: string | null;
  /** Published legal page slugs for this workspace. */
  publishedSlugs: string[];
  /** The workspace removed Harly branding from candidate-facing pages. */
  hideHarlyBranding: boolean;
};

/**
 * Branding + the list of published legal pages for a workspace, without
 * requiring a specific page. Powers the /legal index. Returns null only
 * when the workspace doesn't exist; built-in pages are always published.
 */
export async function getLegalIndexData(
  workspaceSlug: string,
): Promise<LegalIndexData | null> {
  const [ws] = await db
    .select({
      name: organization.name,
      slug: organization.slug,
      logo: organization.logo,
      legalPages: workspaceSettings.legalPages,
      primaryColor: workspaceSettings.primaryColor,
      websiteUrl: workspaceSettings.websiteUrl,
      hideHarlyBranding: workspaceSettings.hideHarlyBranding,
    })
    .from(organization)
    .innerJoin(
      workspaceSettings,
      eq(workspaceSettings.organizationId, organization.id),
    )
    .where(eq(organization.slug, workspaceSlug))
    .limit(1);

  if (!ws) return null;

  const pages = withDemoFallback(ws.legalPages as Record<string, string> | null);
  const publishedSlugs = publishedLegalSlugs(pages);

  return {
    workspaceName: ws.name,
    workspaceSlug: ws.slug,
    logoUrl: ws.logo ?? null,
    primaryColor: (ws.primaryColor as string | null) ?? "#2F63FF",
    websiteUrl: (ws.websiteUrl as string | null) ?? null,
    publishedSlugs,
    hideHarlyBranding: ws.hideHarlyBranding,
  };
}

export async function getLegalPageData(
  workspaceSlug: string,
  pageSlug: string,
): Promise<LegalPageData | null> {
  const pageKey = LEGAL_SLUG_MAP[pageSlug];
  if (!pageKey) return null;

  const [ws] = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      logo: organization.logo,
      legalPages: workspaceSettings.legalPages,
      primaryColor: workspaceSettings.primaryColor,
      websiteUrl: workspaceSettings.websiteUrl,
      hideHarlyBranding: workspaceSettings.hideHarlyBranding,
    })
    .from(organization)
    .innerJoin(
      workspaceSettings,
      eq(workspaceSettings.organizationId, organization.id),
    )
    .where(eq(organization.slug, workspaceSlug))
    .limit(1);

  if (!ws) return null;

  const pages = withDemoFallback(ws.legalPages as Record<string, string> | null);
  // Authored text wins; a blank authored page counts as unauthored so the
  // built-in Plomum text serves instead of an empty page or a 404.
  const authored = pages?.[pageKey];
  const content =
    authored?.trim()
      ? authored
      : defaultLegalPageContent(pageSlug, ws.name, await getLocale());
  if (!content) return null;

  const publishedSlugs = publishedLegalSlugs(pages);

  return {
    workspaceName: ws.name,
    workspaceSlug: ws.slug,
    logoUrl: ws.logo ?? null,
    primaryColor: (ws.primaryColor as string | null) ?? "#2F63FF",
    websiteUrl: (ws.websiteUrl as string | null) ?? null,
    pageTitle: (await getLegalPageTitles())[pageSlug] ?? pageSlug,
    pageSlug,
    content,
    publishedSlugs,
    hideHarlyBranding: ws.hideHarlyBranding,
  };
}
