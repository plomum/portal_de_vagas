import { APIError } from "better-auth/api";
import { and, eq, gt, sql as drizzleSql } from "drizzle-orm";

import { db, invitation, workspaceSettings } from "@harly/db";

/**
 * Invite-only gate for staff account creation.
 *
 * There is no first-run setup claim anymore: the single Plomum workspace
 * and its admins are provisioned by Cloudflare Access sign-in (see
 * apps/web/src/server/security/cloudflare-access-session.ts), which writes
 * the user row directly and never passes through Better Auth sign-up.
 * Every account created through Better Auth therefore needs an invitation
 * (or owner-controlled SSO provisioning) — fail closed otherwise.
 */

export function normalizeSetupEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Pending, unexpired invitation addressed to `email`. Knowing only the email
 * address is NOT proof of mailbox control, so this is only used for sign-ins
 * whose provider already verified the email (OAuth, SSO, magic link).
 */
async function hasPendingInvitation(email: string): Promise<boolean> {
  const [row] = await db
    .select({ id: invitation.id })
    .from(invitation)
    .where(
      and(
        eq(drizzleSql`lower(${invitation.email})`, normalizeSetupEmail(email)),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * True when `invitationId` is a pending, unexpired invitation addressed to
 * `email`. The id is an unguessable value delivered only inside the invitation
 * email, so presenting it proves control of that mailbox, like a magic link.
 */
export async function isValidInvitationProof(
  email: string,
  invitationId: string | null | undefined,
): Promise<boolean> {
  const cleaned = invitationId?.trim();
  if (!cleaned) return false;
  const [row] = await db
    .select({ id: invitation.id })
    .from(invitation)
    .where(
      and(
        eq(invitation.id, cleaned),
        eq(drizzleSql`lower(${invitation.email})`, normalizeSetupEmail(email)),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Request header carrying the emailed invitation id on invitation sign-up. */
export const INVITATION_ID_HEADER = "x-harly-invitation-id";

/** Request header carrying the shareable invite-link token on sign-up. */
export const INVITE_LINK_HEADER = "x-harly-invite-link";

/**
 * True when `token` is the secret of a currently enabled shareable invite link.
 * The token is a bearer credential exactly like the /join/<token> URL itself, so
 * presenting it proves the person was handed the link.
 */
export async function isValidInviteLinkToken(
  token: string | null | undefined,
): Promise<boolean> {
  const cleaned = token?.trim();
  if (!cleaned) return false;
  const [row] = await db
    .select({ enabled: workspaceSettings.inviteLinkEnabled })
    .from(workspaceSettings)
    .where(eq(workspaceSettings.inviteLinkToken, cleaned))
    .limit(1);
  return Boolean(row?.enabled);
}

/** Gate used by Better Auth before every user insert. */
export async function authorizeUserCreation(input: {
  email: string;
  allowSsoProvisioning?: boolean;
  /** Token of a shareable invite link, sent by the join/sign-up page. */
  inviteLinkToken?: string | null;
  /** Invitation id from the emailed link (proof of mailbox control). */
  invitationId?: string | null;
  /** True when the sign-in provider already verified the email address. */
  emailVerified?: boolean;
}): Promise<{ verifiedByInvitation: boolean } | undefined> {
  const normalizedEmail = normalizeSetupEmail(input.email);

  // An invitation only authorizes sign-up when the caller proves they own the
  // mailbox: either by presenting the emailed invitation id, or because the
  // identity provider already verified the address. Knowing the invitee's
  // email alone must never be enough (it would let anyone claim the seat).
  if (await isValidInvitationProof(normalizedEmail, input.invitationId)) {
    return { verifiedByInvitation: true };
  }
  if (input.emailVerified === true && (await hasPendingInvitation(normalizedEmail))) {
    return;
  }

  // A valid shareable invite link lets a new person create their account; the
  // link page then joins them with the link's role. An enabled link exists
  // only for an existing workspace, so this never opens public signups.
  if (await isValidInviteLinkToken(input.inviteLinkToken)) {
    return;
  }

  // SSO registration is owner-controlled and the SSO plugin assigns the new
  // account to the configured organization after this hook returns. Without
  // this narrow route exception, enterprise SSO can never provision its first
  // user because the global invite-only gate runs before SSO provisioning.
  if (input.allowSsoProvisioning) return;

  throw new APIError("BAD_REQUEST", {
    message: "Signups are invite-only. Ask a workspace admin to invite you.",
  });
}
