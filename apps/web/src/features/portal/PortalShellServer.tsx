import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import type { Route } from "next";

import { db, organization, candidates, workspaceSettings } from "@harly/db";
import { PORTAL_SESSION_COOKIE, resolvePortalSession } from "@/lib/portal-auth";
import { PortalShellClient } from "@/features/portal/PortalShell";
import { PortalSignOutButton } from "@/features/portal/PortalSignOutButton";
import { getCandidatePortalUnreadNotificationCount } from "@/features/portal/notification-data";
import {
  footerLegalLinks,
  normalizeCareerPageConfig,
} from "@/features/career-page/config";
import { PLOMUM_BRANDING } from "@/features/workspaces/plomum-branding";

function getInitials(first: string, last: string): string {
  return ((first.charAt(0) || "") + (last.charAt(0) || "")).toUpperCase() || "?";
}

export async function PortalShell({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const token = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  if (!token) redirect("/portal/login" as Route);

  const session = await resolvePortalSession(token);
  if (!session) redirect("/portal/login" as Route);

  const [org] = await db
    .select({
      name: organization.name,
      logo: organization.logo,
      primaryColor: workspaceSettings.primaryColor,
      fullLogoUrl: workspaceSettings.sidebarLogoUrl,
      fullLogoDarkUrl: workspaceSettings.sidebarLogoDarkUrl,
      careerPageConfig: workspaceSettings.careerPageConfig,
      hideHarlyBranding: workspaceSettings.hideHarlyBranding,
    })
    .from(organization)
    .leftJoin(workspaceSettings, eq(workspaceSettings.organizationId, organization.id))
    .where(eq(organization.id, session.workspaceId))
    .limit(1);

  const [[candidate], unreadNotificationCount] = await Promise.all([
    db
      .select({ avatarUrl: candidates.avatarUrl })
      .from(candidates)
      .where(
        and(
          eq(candidates.id, session.candidateId),
          eq(candidates.workspaceId, session.workspaceId),
          isNull(candidates.deletedAt),
        ),
      )
      .limit(1),
    getCandidatePortalUnreadNotificationCount({
      workspaceId: session.workspaceId,
      candidateId: session.candidateId,
    }),
  ]);

  const careerConfig = normalizeCareerPageConfig(org?.careerPageConfig);

  return (
    <PortalShellClient
      orgName={org?.name?.trim() || PLOMUM_BRANDING.name}
      orgLogo={org?.logo ?? PLOMUM_BRANDING.logoUrl}
      orgFullLogoUrl={org?.fullLogoUrl ?? PLOMUM_BRANDING.fullLogoUrl}
      orgFullLogoDarkUrl={org?.fullLogoDarkUrl ?? PLOMUM_BRANDING.fullLogoDarkUrl}
      orgColor={org?.primaryColor ?? PLOMUM_BRANDING.primaryColor}
      candidateName={`${session.firstName} ${session.lastName}`.trim()}
      candidateInitials={getInitials(session.firstName, session.lastName)}
      candidateAvatarUrl={candidate?.avatarUrl ?? null}
      unreadNotificationCount={unreadNotificationCount}
      signOutForm={<PortalSignOutButton />}
      socials={careerConfig.footer.socials}
      legalLinks={footerLegalLinks(careerConfig.footer.legalLinks)}
      year={new Date().getFullYear()}
      hideHarlyBranding={org?.hideHarlyBranding ?? true}
    >
      {children}
    </PortalShellClient>
  );
}
