import "server-only";

import { eq } from "drizzle-orm";
import { db, organization, workspaceSettings } from "@harly/db";

import { createLogger } from "@/lib/logger";

const log = createLogger("auth:branding");

export type AuthBranding = {
  /** Workspace display name, or "Harly" when no workspace exists yet. */
  name: string;
  /** Absolute/relative logo URL, or null to fall back to the Harly wordmark. */
  logoUrl: string | null;
  /** Logo variant for dark backgrounds, or null to reuse logoUrl. */
  logoUrlDark: string | null;
  /** Optional short tagline shown under the workspace name in the brand lockup. */
  tagline: string | null;
};

// Plomum People: sem workspace configurado, a marca e a da Plomum
// (assinatura oficial, nunca redesenhada: dark = fundo claro,
// light = fundo escuro).
const HARLY_FALLBACK: AuthBranding = {
  name: "Plomum People",
  logoUrl: "/plomum/plomum_dark.svg",
  logoUrlDark: "/plomum/plomum_light.svg",
  tagline: "Inteligência que sustenta.",
};

/**
 * Resolve the workspace brand lockup for the (unauthenticated) staff auth
 * screens. Single-org deployment, so this reads the one organization row with
 * no session. Prefers the sidebar/full logo, then the square org logo; when a
 * deployment hasn't set any, the caller renders the Harly wordmark fallback.
 *
 * Never throws — degrades to the Harly fallback so auth always renders.
 */
export async function getAuthBranding(): Promise<AuthBranding> {
  try {
    const [row] = await db
      .select({
        name: organization.name,
        logo: organization.logo,
        sidebarLogoUrl: workspaceSettings.sidebarLogoUrl,
        sidebarLogoDarkUrl: workspaceSettings.sidebarLogoDarkUrl,
        tagline: workspaceSettings.tagline,
      })
      .from(organization)
      .leftJoin(
        workspaceSettings,
        eq(workspaceSettings.organizationId, organization.id),
      )
      .limit(1);

    if (!row) return HARLY_FALLBACK;

    const workspaceLogo = row.sidebarLogoUrl?.trim() || row.logo?.trim();
    return {
      name: row.name?.trim() || "Plomum People",
      logoUrl: workspaceLogo || "/plomum/plomum_dark.svg",
      logoUrlDark:
        row.sidebarLogoDarkUrl?.trim() ||
        (workspaceLogo ? null : "/plomum/plomum_light.svg"),
      tagline: row.tagline?.trim() || null,
    };
  } catch (error) {
    log.error(error, "getAuthBranding failed; using Harly fallback");
    return HARLY_FALLBACK;
  }
}
