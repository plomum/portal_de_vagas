import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";

import { db, deploymentBootstrap, member, organization, user } from "@harly/db";

import { signSessionCookieValue } from "@/lib/session-cookie";

/**
 * First Access sign-in provisions the staff account: user (verified
 * corporate email, no password), the single Plomum organization when the
 * deployment has none yet, and an `admin` membership. Later sign-ins only
 * mint a fresh Better Auth session — an existing membership keeps its
 * role (Access login never escalates or demotes anyone), and a suspended
 * or inactive membership stays locked out.
 */

export class AccessProvisioningError extends Error {
  constructor(
    message: string,
    readonly status: 403 | 503,
  ) {
    super(message);
    this.name = "AccessProvisioningError";
  }
}

/** "pedro.rosemberg@…" → "Pedro Rosemberg"; the Access JWT carries no name. */
export function displayNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const words = local
    .split(/[._-]+/)
    .map((word) => word.replace(/[^a-zA-ZÀ-ÿ]/g, ""))
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  return words.join(" ") || email;
}

function organizationSlug(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "plomum";
}

export type ProvisionedStaff = {
  userId: string;
  organizationId: string;
  createdUser: boolean;
  createdOrganization: boolean;
};

export async function provisionAccessStaff(email: string): Promise<ProvisionedStaff> {
  const normalizedEmail = email.trim().toLowerCase();
  const now = new Date();

  return db.transaction(async (tx) => {
    // ── User ────────────────────────────────────────────────────────────
    let [account] = await tx
      .select({ id: user.id })
      .from(user)
      .where(sql`lower(${user.email}) = ${normalizedEmail}`)
      .limit(1);
    let createdUser = false;
    if (!account) {
      const id = randomUUID();
      const inserted = await tx
        .insert(user)
        .values({
          id,
          name: displayNameFromEmail(normalizedEmail),
          email: normalizedEmail,
          // Cloudflare Access already proved control of the corporate
          // mailbox through the Google (METADAX) login.
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: user.email })
        .returning({ id: user.id });
      createdUser = inserted.length > 0;
      account = inserted[0] ?? (await tx
        .select({ id: user.id })
        .from(user)
        .where(sql`lower(${user.email}) = ${normalizedEmail}`)
        .limit(1))[0];
      if (!account) {
        throw new AccessProvisioningError("Could not provision the staff account.", 503);
      }
    }

    // ── Organization (single-workspace deployment) ─────────────────────
    let [org] = await tx
      .select({ id: organization.id })
      .from(organization)
      .limit(1);
    let createdOrganization = false;
    if (!org) {
      const name = process.env.HARLY_ORG_NAME?.trim() || "Plomum";
      const inserted = await tx
        .insert(organization)
        .values({
          id: randomUUID(),
          name,
          slug: organizationSlug(name),
          createdAt: now,
        })
        .onConflictDoNothing({ target: organization.slug })
        .returning({ id: organization.id });
      createdOrganization = inserted.length > 0;
      org = inserted[0] ?? (await tx
        .select({ id: organization.id })
        .from(organization)
        .limit(1))[0];
      if (!org) {
        throw new AccessProvisioningError("Could not provision the workspace.", 503);
      }
    }

    // ── Membership ──────────────────────────────────────────────────────
    const [membership] = await tx
      .select({ id: member.id, status: member.status })
      .from(member)
      .where(and(eq(member.userId, account.id), eq(member.organizationId, org.id)))
      .limit(1);
    if (membership) {
      if (membership.status !== "active") {
        throw new AccessProvisioningError(
          "This staff membership is not active. Ask a workspace admin to reactivate it.",
          403,
        );
      }
    } else {
      await tx
        .insert(member)
        .values({
          id: randomUUID(),
          organizationId: org.id,
          userId: account.id,
          role: "admin",
          status: "active",
          createdAt: now,
        })
        .onConflictDoNothing();
    }

    // ── Mark the deployment bootstrap complete ──────────────────────────
    // Access provisioning is the only staff-creation path; recording the
    // bootstrap as completed keeps legacy state consistent.
    const [bootstrap] = await tx
      .select({ completedAt: deploymentBootstrap.completedAt })
      .from(deploymentBootstrap)
      .where(eq(deploymentBootstrap.id, 1))
      .limit(1);
    if (!bootstrap) {
      await tx
        .insert(deploymentBootstrap)
        .values({
          id: 1,
          authorizedEmail: normalizedEmail,
          ownerUserId: account.id,
          organizationId: org.id,
          completedAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: deploymentBootstrap.id });
    } else if (!bootstrap.completedAt) {
      await tx
        .update(deploymentBootstrap)
        .set({
          ownerUserId: account.id,
          organizationId: org.id,
          completedAt: now,
          updatedAt: now,
        })
        .where(eq(deploymentBootstrap.id, 1));
    }

    return {
      userId: account.id,
      organizationId: org.id,
      createdUser,
      createdOrganization,
    };
  });
}

export type AccessSessionCookies = {
  sessionToken: { name: string; value: string; maxAge: number; secure?: boolean; sameSite: "lax" | "strict" | "none"; path: string };
  /** Stale cookie-cache from a previous account must not survive a switch. */
  sessionDataName: string;
};

/**
 * Mint a Better Auth session for the provisioned user, the same way the
 * passkey/demo routes do: internal adapter + signed session cookie.
 */
export async function mintAccessSession(input: {
  userId: string;
  organizationId: string;
  ipAddress?: string;
  userAgent?: string | null;
}): Promise<AccessSessionCookies> {
  const { auth } = await import("@harly/auth");
  const ctx = await auth.$context;
  const session = await ctx.internalAdapter.createSession(input.userId, false, {
    ipAddress: input.ipAddress,
    userAgent: input.userAgent?.slice(0, 300) ?? undefined,
  });
  if (!session) {
    throw new AccessProvisioningError("Could not start the staff session.", 503);
  }
  await ctx.internalAdapter.updateSession(session.token, {
    activeOrganizationId: input.organizationId,
  });

  const attributes = ctx.authCookies.sessionToken.attributes;
  return {
    sessionToken: {
      name: ctx.authCookies.sessionToken.name,
      value: signSessionCookieValue(session.token, ctx.secret),
      maxAge: ctx.sessionConfig.expiresIn,
      path: attributes.path || "/",
      secure: attributes.secure,
      sameSite:
        ((attributes as Record<string, unknown>).samesite as "lax" | "strict" | "none") || "lax",
    },
    sessionDataName: ctx.authCookies.sessionData.name,
  };
}
