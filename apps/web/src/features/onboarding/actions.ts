"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db, passkeys, user as userTable, workspaceSettings } from "@harly/db";

import { auth } from "@/lib/auth";
import { getTranslations } from "@/i18n/server";
import { assertNotDemo } from "@/features/demo/assert-not-demo";
import { getWorkspaceContext } from "@/features/workspaces/context";
import { mustSetUp2fa } from "@/lib/two-factor";
import { createLogger } from "@/lib/logger";

const log = createLogger("onboarding");

export type OnboardingResult = { ok: boolean; error?: string };

type Translate = Awaited<ReturnType<typeof getTranslations>>;

async function requireSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) throw new Error("Unauthorized");
  return session;
}

/** Any user: their own job title (shown on profile + hiring team views). */
export async function saveUserRoleAction(
  jobTitle: string,
): Promise<OnboardingResult> {
  const t = await getTranslations("server.onboarding.actions");
  try {
    assertNotDemo();
    const parsed = z.string().trim().min(1).max(80).safeParse(jobTitle);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? t("invalid") };
    }
    const session = await requireSession();
    await db
      .update(userTable)
      .set({ jobTitle: parsed.data })
      .where(eq(userTable.id, session.user.id));
    return { ok: true };
  } catch (error) {
    log.error(error, "onboarding action failed");
    return { ok: false, error: error instanceof Error ? error.message : t("failed") };
  }
}

function avatarSchema(t: Translate) {
  return z
    .string()
    .trim()
    .max(2048)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null))
    .refine(
      (value) =>
        value === null ||
        value.startsWith("/uploads/") ||
        /^https?:\/\//.test(value),
      t("avatarInvalid"),
    );
}

/** Persist the signed-in user's profile photo during onboarding. */
export async function saveOnboardingAvatarAction(
  imageUrl: string | null,
): Promise<OnboardingResult> {
  const t = await getTranslations("server.onboarding.actions");
  try {
    assertNotDemo();
    const parsed = avatarSchema(t).safeParse(imageUrl ?? undefined);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? t("invalid") };
    }
    const session = await requireSession();
    await db
      .update(userTable)
      .set({ image: parsed.data })
      .where(eq(userTable.id, session.user.id));
    return { ok: true };
  } catch (error) {
    log.error(error, "onboarding action failed");
    return { ok: false, error: error instanceof Error ? error.message : t("failed") };
  }
}

/**
 * Recruiter/member completion, enforcing the workspace 2FA policy server-side
 * (don't trust the client): if the workspace requires 2FA, the user must have
 * it enabled before onboarding can complete.
 */
export async function completeRecruiterOnboardingAction(): Promise<OnboardingResult> {
  const t = await getTranslations("server.onboarding.actions");
  try {
    const { organization, user, roleKey } = await getWorkspaceContext();

    const [settings] = await db
      .select({ require2fa: workspaceSettings.require2fa })
      .from(workspaceSettings)
      .where(eq(workspaceSettings.organizationId, organization.id))
      .limit(1);

    if (settings?.require2fa) {
      const [[row], [existingPasskey]] = await Promise.all([
        db
          .select({ twoFactorEnabled: userTable.twoFactorEnabled })
          .from(userTable)
          .where(eq(userTable.id, user.id))
          .limit(1),
        db
          .select({ id: passkeys.id })
          .from(passkeys)
          .where(eq(passkeys.userId, user.id))
          .limit(1),
      ]);
      // A passkey is a valid second factor too, not just TOTP. Owner is exempt
      // from 2FA enforcement , keep this consistent with the middleware policy
      // via the shared helper.
      if (
        mustSetUp2fa({
          workspaceRequires2fa: settings.require2fa,
          userHas2fa: Boolean(row?.twoFactorEnabled) || Boolean(existingPasskey),
          roleKey,
        })
      ) {
        return { ok: false, error: t("twoFactorRequired") };
      }
    }

    await db
      .update(userTable)
      .set({ onboardingCompletedAt: sql`now()` })
      .where(eq(userTable.id, user.id));
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (error) {
    log.error(error, "onboarding action failed");
    return { ok: false, error: error instanceof Error ? error.message : t("failed") };
  }
}
