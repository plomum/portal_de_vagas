import type { Route } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { and, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

import { customRoles, db, passkeys, user as userTable } from "@harly/db";
import { auth } from "@/lib/auth";
import { getWorkspaceContextOrNull } from "@/features/workspaces/context";
import { getWorkspaceSecuritySettings } from "@/features/security/data";
import { RecruiterOnboarding } from "@/features/onboarding/RecruiterOnboarding";

const BUILTIN_ROLE_KEYS = [
  "owner",
  "admin",
  "recruiter",
  "hiring_manager",
  "coordinator",
  "sourcer",
  "interviewer",
  "viewer",
] as const;

function isBuiltinRoleKey(roleKey: string): roleKey is (typeof BUILTIN_ROLE_KEYS)[number] {
  return (BUILTIN_ROLE_KEYS as readonly string[]).includes(roleKey);
}

/** Human label for the role assigned at invite time, used to pre-fill "Your
 *  role" in onboarding. Falls back to the custom role's display name. */
async function resolveRoleLabel(
  workspaceId: string,
  roleKey: string,
): Promise<string | null> {
  if (isBuiltinRoleKey(roleKey)) {
    const tRoles = await getTranslations("shell.userMenu.roles");
    return tRoles(roleKey);
  }

  const [customRole] = await db
    .select({ name: customRoles.name })
    .from(customRoles)
    .where(
      and(eq(customRoles.workspaceId, workspaceId), eq(customRoles.key, roleKey)),
    )
    .limit(1);
  return customRole?.name ?? null;
}

/**
 * Personal first-run for invited members only. There is no generic
 * "create your workspace/company" wizard: the single Plomum workspace is
 * provisioned by the first staff Cloudflare Access sign-in, and owners /
 * admins go straight to the dashboard (branding lives in Settings).
 */
export default async function OnboardingPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");

  const [userRow] = await db
    .select({
      onboardingCompletedAt: userTable.onboardingCompletedAt,
      twoFactorEnabled: userTable.twoFactorEnabled,
      image: userTable.image,
    })
    .from(userTable)
    .where(eq(userTable.id, session.user.id))
    .limit(1);
  const onboardingCompletedAt = userRow?.onboardingCompletedAt ?? null;

  // Already onboarded → into the app.
  if (onboardingCompletedAt) redirect("/dashboard");

  const context = await getWorkspaceContextOrNull({
    fallbackToFirstOrganization: true,
  });

  const t = await getTranslations("pages.onboarding.page");
  const firstName = session.user.name?.split(" ")[0] ?? t("fallbackName");

  // No membership: staff access is provisioned via Cloudflare Access (or an
  // invitation); nobody creates a workspace from here.
  if (!context) redirect("/no-workspace" as Route);

  if (context.roleKey === "owner" || context.roleKey === "admin") {
    redirect("/dashboard");
  }

  // Recruiter / hiring manager, short personal onboarding that enforces the
  // workspace 2FA policy before they reach the dashboard.
  const security = await getWorkspaceSecuritySettings(context.organization.id);
  const suggestedRole = await resolveRoleLabel(
    context.organization.id,
    context.roleKey,
  );
  // A passkey is a valid second factor too, not just TOTP , otherwise
  // registering one during onboarding would never unlock the next step.
  const [existingPasskey] = await db
    .select({ id: passkeys.id })
    .from(passkeys)
    .where(eq(passkeys.userId, session.user.id))
    .limit(1);
  return (
    <RecruiterOnboarding
      userName={firstName}
      workspaceName={context.organization.name}
      require2fa={security.require2fa}
      twoFactorEnabled={Boolean(userRow?.twoFactorEnabled) || Boolean(existingPasskey)}
      suggestedRole={suggestedRole}
      initialAvatar={userRow?.image ?? null}
    />
  );
}
