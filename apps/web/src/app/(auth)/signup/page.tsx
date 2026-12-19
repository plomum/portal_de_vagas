import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { getAvailableLoginMethods } from "@/features/auth/login-methods.server";
import { getAuthBranding } from "@/features/auth/branding.server";
import { getWorkspaceByInviteToken } from "@/features/workspaces/data";
import { isRootBoardPublished } from "@/features/career-page/data";
import { AuthShell, AuthCard } from "../_components/auth-shell";
import { OpenPositionsLink } from "../_components/open-positions-link";
import { SignupForm } from "./_components/signup-form";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string | string[] }>;
}) {
  const { invite } = await searchParams;
  const inviteToken = typeof invite === "string" ? invite : undefined;
  const inviteWorkspace = inviteToken
    ? await getWorkspaceByInviteToken(inviteToken)
    : null;
  // One Plomum workspace, provisioned by staff Cloudflare Access sign-in.
  // Account creation here is invite-only (enforced in authorizeUserCreation);
  // anyone landing here directly gets the message instead of a form that
  // can only fail. (In Access mode the proxy bounces /signup to /dashboard
  // before this page renders at all.)
  const inviteOnly = !inviteWorkspace;
  const closed = inviteOnly;
  const [methods, branding, t, boardPublished] = await Promise.all([
    getAvailableLoginMethods(),
    getAuthBranding(),
    getTranslations("accessSignup"),
    isRootBoardPublished(),
  ]);
  const googleEnabled = methods.social.includes("google");

  return (
    <AuthShell
      branding={branding}
      rightSlot={
        <Link
          href="/login"
          className="font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          {t("signIn")}
        </Link>
      }
    >
      <AuthCard
        title={t("title")}
        subtitle={
          inviteWorkspace
            ? t("joinSubtitle", { name: inviteWorkspace.organizationName })
            : t("subtitle")
        }
        footer={
          <div className="space-y-2">
            <p>
              {t.rich("already", { link: (chunks) => (
                <Link href="/login" className="font-semibold text-foreground hover:underline">{chunks}</Link>
              ) })}
            </p>
            {/* Invite-only: candidates who land here want the jobs, not an account. */}
            {closed && boardPublished ? <OpenPositionsLink /> : null}
          </div>
        }
      >
        {inviteOnly ? (
          <div className="rounded-lg bg-muted px-4 py-3">
            <p className="text-sm font-medium text-foreground">
              {t("inviteOnly")}
            </p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {t("inviteHelp")}
            </p>
          </div>
        ) : (
          <SignupForm
            googleEnabled={googleEnabled && !inviteWorkspace}
            inviteToken={inviteWorkspace ? inviteToken : undefined}
          />
        )}
      </AuthCard>
    </AuthShell>
  );
}
