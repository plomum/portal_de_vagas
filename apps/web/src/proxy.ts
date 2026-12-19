import { NextResponse, type NextRequest } from "next/server";

import { getSessionCookie } from "@harly/auth/cookies";

import {
  isNoindexPath,
  NOINDEX_HEADER,
  PROTECTED_PATH_PREFIXES,
  REQUEST_PATHNAME_HEADER,
  STAFF_PATH_PREFIXES,
  matchesPathPrefix,
  requiresSession,
} from "@/lib/proxy-routes";
import { mustSetUp2fa } from "@/lib/two-factor";
import {
  CF_ACCESS_JWT_HEADER,
  cloudflareAccessConfig,
  verifyCloudflareAccessJwt,
  type CloudflareAccessConfig,
} from "@/server/security/cloudflare-access";
import { detectSuspiciousSession, getTrustedClientIp, isEmailDomainAllowed, isIpAllowed } from "@/server/security/policy";
import { withPolicyCache } from "@/server/security/policy-cache";

const PORTAL_SESSION_COOKIE = "harly_portal_session";

const SECURITY_EXEMPT_PREFIXES = ["/settings/security", "/account", "/api"];
// Reachable while a forced password change is pending, so the member can
// actually complete it (and sign out) without bouncing back here.
const CHANGE_PASSWORD_EXEMPT = ["/change-password", "/api", "/setup-2fa"];

// Portal protected paths , require portal session cookie (no DB needed)
const PORTAL_PROTECTED = ["/portal/dashboard", "/portal/applications", "/portal/jobs", "/portal/profile", "/portal/notifications"];

function isProtected(pathname: string): boolean {
  return PROTECTED_PATH_PREFIXES.some((p) => matchesPathPrefix(pathname, p));
}

function isSecurityExempt(pathname: string): boolean {
  return SECURITY_EXEMPT_PREFIXES.some((p) => pathname.startsWith(p));
}

/**
 * Server actions POST to the URL of the page that hosts them and carry a
 * `Next-Action` header. The exemptions below exist so a member can *reach* the
 * security pages to fix a missing factor; they must never cover arbitrary
 * actions invoked from those pages.
 */
function isServerActionRequest(request: NextRequest): boolean {
  return request.headers.has("next-action");
}

function isPortalProtected(pathname: string): boolean {
  return PORTAL_PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function publicRedirectUrl(request: NextRequest, pathname: string): URL {
  const configuredOrigin =
    process.env.HARLY_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.BETTER_AUTH_URL;
  let configuredHostname = "";
  try {
    configuredHostname = configuredOrigin
      ? new URL(configuredOrigin).hostname
      : "";
  } catch {
    configuredHostname = "";
  }
  const origin =
    configuredHostname === "plomum.com.br" ||
    configuredHostname.endsWith(".plomum.com.br")
      ? "https://people.plomum.com"
      : configuredHostname
        ? configuredOrigin!
        : request.nextUrl.origin;
  return new URL(pathname, origin);
}

/**
 * Continue to the route, telling it which path is rendering (the career
 * site's language is chosen per path in i18n/request.ts). A client-sent value
 * of the header is always replaced.
 */
function passThrough(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  headers.set(REQUEST_PATHNAME_HEADER, request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

// ── Cloudflare Access staff sign-in ───────────────────────────────────────
// Staff never use the app login: Access (Google/METADAX) authenticates in
// front of the staff paths and this proxy turns the verified JWT into a
// Better Auth session, provisioning the account on first sight. The
// candidate portal (/portal/*) is untouched. See
// server/security/cloudflare-access.ts for the fail-closed contract.

// App-login entry points. In Access mode they bounce to /dashboard, where
// Access itself runs the corporate sign-in; no password form is served.
const ACCESS_LOGIN_PATHS = ["/signup", "/forgot-password", "/reset-password", "/setup"];

// Credential endpoints that would mint a staff session outside Access.
// Session reads, sign-out, organization and 2FA enrollment stay available.
const ACCESS_BLOCKED_AUTH_PREFIXES = [
  "/api/auth/sign-in",
  "/api/auth/sign-up",
  "/api/auth/callback",
  "/api/auth/magic-link",
  "/api/auth/forget-password",
  "/api/auth/request-password-reset",
  "/api/auth/reset-password",
  "/api/auth/sso",
  "/api/auth/oauth2",
  "/api/passkey/login",
  "/api/setup",
];

// Set for a few seconds after minting a session from an Access JWT. If the
// browser comes back still unauthenticated, the cookie was not accepted —
// answer with an explanation instead of redirect-looping.
const ACCESS_MINT_COOKIE = "harly_access_mint";

function isStaffPath(pathname: string): boolean {
  return STAFF_PATH_PREFIXES.some((p) => matchesPathPrefix(pathname, p));
}

function accessErrorResponse(status: number, title: string, message: string): NextResponse {
  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Plomum People</title></head>
<body style="margin:0;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;background:#fff;color:#111">
<main style="max-width:28rem;margin:12vh auto;padding:0 1.5rem">
<img src="/plomum/plomum_dark.svg" alt="Plomum" style="height:2rem;margin-bottom:2rem">
<h1 style="font-size:1.375rem;margin:0 0 .75rem">${title}</h1>
<p style="line-height:1.6;color:#333;margin:0 0 1.5rem">${message}</p>
<p style="margin:0"><a href="/dashboard" style="color:#0e5a3c;font-weight:600">Tentar novamente</a></p>
</main></body></html>`;
  return new NextResponse(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function accessMisconfiguredResponse(problems: string[]): NextResponse {
  console.error("[proxy] Cloudflare Access staff sign-in is misconfigured:", problems.join("; "));
  return accessErrorResponse(
    503,
    "Acesso da equipe indisponível",
    "O acesso da equipe é feito somente pela conta corporativa (Cloudflare Access), " +
      "mas a configuração do Access neste servidor está incompleta " +
      `(${problems.join("; ")}). ` +
      "Por segurança, o login do aplicativo não é oferecido como alternativa. " +
      "Avise a pessoa administradora do portal para concluir a configuração.",
  );
}

type AccessGateResult =
  | { kind: "response"; response: NextResponse }
  | { kind: "continue"; session?: { user: { id: string; email: string }; session: { id: string } } }
  | { kind: "pass" };

/**
 * Enforce Access-only staff sign-in. Returns "pass" when Access mode is
 * off (legacy app login) or the path is not staff-facing.
 */
async function cloudflareAccessGate(
  request: NextRequest,
  config: CloudflareAccessConfig,
): Promise<AccessGateResult> {
  const { pathname } = request.nextUrl;
  if (config.mode === "disabled") {
    return { kind: "pass" };
  }

  if (ACCESS_LOGIN_PATHS.some((p) => matchesPathPrefix(pathname, p))) {
    if (config.mode === "misconfigured") {
      return { kind: "response", response: accessMisconfiguredResponse(config.problems) };
    }
    // Access runs the sign-in at the staff path itself. Keep a safe
    // staff redirect target when one was requested.
    const target = request.nextUrl.searchParams.get("redirect");
    const destination =
      target && isStaffPath(target) ? target : "/dashboard";
    return {
      kind: "response",
      response: NextResponse.redirect(publicRedirectUrl(request, destination)),
    };
  }

  if (ACCESS_BLOCKED_AUTH_PREFIXES.some((p) => matchesPathPrefix(pathname, p))) {
    return {
      kind: "response",
      response: NextResponse.json(
        {
          error:
            "Staff sign-in is only available through the corporate account (Cloudflare Access).",
        },
        { status: 403, headers: { "cache-control": "no-store" } },
      ),
    };
  }

  const token = request.headers.get(CF_ACCESS_JWT_HEADER);

  if (!isStaffPath(pathname)) {
    // Non-staff paths (APIs, public pages) keep their own auth. A forged
    // Access header is still a deny: a present token must verify.
    if (token && config.mode === "enabled") {
      const verification = await verifyCloudflareAccessJwt(token, config);
      if (!verification.ok) {
        console.warn("[proxy] invalid Cloudflare Access JWT on non-staff path", verification.reason);
        return {
          kind: "response",
          response: NextResponse.json({ error: "Invalid Cloudflare Access token." }, { status: 403 }),
        };
      }
    }
    return { kind: "pass" };
  }

  if (config.mode === "misconfigured") {
    return { kind: "response", response: accessMisconfiguredResponse(config.problems) };
  }

  const verification = await verifyCloudflareAccessJwt(token, config);
  if (!verification.ok) {
    console.warn("[proxy] Cloudflare Access verification failed", verification.reason, pathname);
    const message =
      verification.reason === "missing-token"
        ? "Esta área é da equipe Plomum e o acesso é feito somente com a conta corporativa " +
          "(@plomum.com ou @plomum.com.br) pelo Cloudflare Access. " +
          "Nenhuma autenticação do Access foi detectada nesta requisição — " +
          "abra o painel pelo endereço oficial do portal para entrar."
        : verification.reason === "domain-not-allowed"
          ? "A conta usada no Cloudflare Access não é uma conta corporativa Plomum " +
            "(@plomum.com ou @plomum.com.br). Saia da conta atual e entre com a conta da empresa."
          : "Não foi possível validar sua autenticação do Cloudflare Access. " +
            "Tente novamente; se o problema continuar, avise a pessoa administradora do portal.";
    return {
      kind: "response",
      response: accessErrorResponse(403, "Acesso da equipe", message),
    };
  }

  const { email } = verification.identity;

  // A live Better Auth session for the same person needs no work.
  if (getSessionCookie(request)) {
    const { auth } = await import("@harly/auth");
    const session = await auth.api.getSession({ headers: request.headers });
    if (session?.user && session.user.email.trim().toLowerCase() === email) {
      return { kind: "continue", session };
    }
  }

  if (request.cookies.get(ACCESS_MINT_COOKIE)?.value) {
    const response = accessErrorResponse(
      503,
      "Sessão não foi aceita",
      "Sua conta corporativa foi reconhecida, mas o navegador não aceitou a sessão do portal. " +
        "Limpe os cookies deste site e tente novamente.",
    );
    response.cookies.delete(ACCESS_MINT_COOKIE);
    return { kind: "response", response };
  }

  // First sight (or a different person than the current session):
  // provision user + Plomum organization + admin membership as needed,
  // mint the session cookie and reload this exact URL authenticated.
  const { provisionAccessStaff, mintAccessSession, AccessProvisioningError } = await import(
    "@/server/security/cloudflare-access-session"
  );
  try {
    const provisioned = await provisionAccessStaff(email);
    const cookies = await mintAccessSession({
      userId: provisioned.userId,
      organizationId: provisioned.organizationId,
      ipAddress: getTrustedClientIp(request),
      userAgent: request.headers.get("user-agent"),
    });
    const destination = publicRedirectUrl(request, pathname);
    destination.search = request.nextUrl.search;
    const response = NextResponse.redirect(destination, { status: 303 });
    response.cookies.set(cookies.sessionToken.name, cookies.sessionToken.value, {
      maxAge: cookies.sessionToken.maxAge,
      path: cookies.sessionToken.path,
      httpOnly: true,
      secure: cookies.sessionToken.secure,
      sameSite: cookies.sessionToken.sameSite,
    });
    // Drop any cookie-cache left by a previous account on this browser.
    response.cookies.delete(cookies.sessionDataName);
    response.cookies.set(ACCESS_MINT_COOKIE, "1", {
      maxAge: 20,
      path: "/",
      httpOnly: true,
      secure: cookies.sessionToken.secure,
      sameSite: "lax",
    });
    return { kind: "response", response };
  } catch (error) {
    if (error instanceof AccessProvisioningError) {
      return {
        kind: "response",
        response: accessErrorResponse(
          error.status,
          "Acesso da equipe",
          error.status === 403
            ? "Sua conta corporativa foi reconhecida, mas seu acesso ao portal está inativo. " +
              "Peça a uma pessoa administradora do workspace para reativar seu acesso."
            : "Não foi possível preparar seu acesso ao portal agora. Tente novamente em instantes.",
        ),
      };
    }
    console.error("[proxy] Cloudflare Access provisioning failed", error);
    return {
      kind: "response",
      response: accessErrorResponse(
        503,
        "Acesso da equipe indisponível",
        "Sua conta corporativa foi reconhecida, mas o portal não conseguiu concluir a entrada. " +
          "Tente novamente em instantes.",
      ),
    };
  }
}

export async function proxy(request: NextRequest) {
  const response = await route(request);
  if (isNoindexPath(request.nextUrl.pathname)) {
    response.headers.set("X-Robots-Tag", NOINDEX_HEADER);
  }
  return response;
}

async function route(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  // Canonical host: people.plomum.com only. Any .plomum.com.br alias that
  // reaches the Worker moves to the canonical host; the canonical host
  // itself is never redirected away.
  if (
    request.nextUrl.hostname === "plomum.com.br" ||
    request.nextUrl.hostname.endsWith(".plomum.com.br")
  ) {
    const canonical = new URL(pathname, "https://people.plomum.com");
    canonical.search = request.nextUrl.search;
    return NextResponse.redirect(canonical, { status: 301 });
  }

  // ── Candidate portal protected routes (cookie-only, no DB) ──────────────
  if (isPortalProtected(pathname)) {
    const token = request.cookies.get(PORTAL_SESSION_COOKIE)?.value;
    if (!token) {
      const loginUrl = publicRedirectUrl(request, "/login");
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return passThrough(request);
  }
  // ────────────────────────────────────────────────────────────────────────

  // ── Staff sign-in only via Cloudflare Access (when configured) ────────
  const accessConfig = cloudflareAccessConfig();
  const accessGate = await cloudflareAccessGate(request, accessConfig);
  if (accessGate.kind === "response") {
    return accessGate.response;
  }
  const accessMode = accessConfig.mode !== "disabled";
  const accessSession = accessGate.kind === "continue" ? accessGate.session : undefined;

  if (!requiresSession(pathname)) {
    return passThrough(request);
  }

  const sessionCookie = getSessionCookie(request);

  if (!sessionCookie) {
    // In Access mode staff pages were already handled above; what remains
    // is API/upload traffic, which gets a 401 — never the app login.
    if (accessMode) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    return NextResponse.redirect(publicRedirectUrl(request, "/login"));
  }

  // Workspace security enforcement for protected paths. The IP allowlist,
  // email-domain and session-risk checks always apply; only the "set up a
  // factor / change password first" redirects are waived for the security
  // pages themselves, and never for server actions.
  if (isProtected(pathname)) {
    const skipSetupGates =
      isSecurityExempt(pathname) && !isServerActionRequest(request);
    const { auth } = await import("@harly/auth");
    const session =
      accessSession ?? (await auth.api.getSession({ headers: request.headers }));

    if (!session?.user) {
      if (accessMode) {
        // Session expired between the Access check and here: reload the
        // same staff path so Access re-mints it. Never the app login.
        return NextResponse.redirect(publicRedirectUrl(request, pathname));
      }
      const loginUrl = publicRedirectUrl(request, "/login");
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }

    try {
      // Cached + retried + stale-if-error: a transient DB/Hyperdrive blip
      // must not 503 the staff area when the policy was just read fine.
      // No snapshot at all still fails closed in the catch below.
      const snapshot = await withPolicyCache(
        `${session.session.id}:${session.user.id}`,
        async () => {
      const { db, workspaceSettings } = await import("@harly/db");
      const { and, eq } = await import("drizzle-orm");

      const { member: authMembers, user: userTable, passkeys, session: authSessions } = await import("@harly/db");

      // Resolve org: activeOrganizationId → first membership (same as workspace/context.ts)
      const activeOrgId = (session.session as Record<string, unknown>).activeOrganizationId as string | undefined;
      let orgId = activeOrgId;
      if (!orgId) {
        const [firstMember] = await db
          .select({ orgId: authMembers.organizationId })
          .from(authMembers)
          .where(eq(authMembers.userId, session.user.id))
          .limit(1);
        orgId = firstMember?.orgId;
      }

      if (!orgId) return null;
      {
        const [[wsRow], [memberRow], [userRow], [existingPasskey], [sessionMeta]] = await Promise.all([
          db
            .select({
              require2fa: workspaceSettings.require2fa,
              ipAllowlist: workspaceSettings.securityIpAllowlist,
              allowedDomains: workspaceSettings.securityAllowedDomains,
              requirePasskey: workspaceSettings.securityRequirePasskey,
              riskDetectionEnabled: workspaceSettings.securityRiskDetectionEnabled,
            })
            .from(workspaceSettings)
            .where(eq(workspaceSettings.organizationId, orgId))
            .limit(1),
          db
            .select({ role: authMembers.role })
            .from(authMembers)
            .where(
              and(
                eq(authMembers.userId, session.user.id),
                eq(authMembers.organizationId, orgId),
              ),
            )
            .limit(1),
          db
            .select({
              twoFactorEnabled: userTable.twoFactorEnabled,
              mustChangePassword: userTable.mustChangePassword,
            })
            .from(userTable)
            .where(eq(userTable.id, session.user.id))
            .limit(1),
          db
            .select({ id: passkeys.id })
            .from(passkeys)
            .where(eq(passkeys.userId, session.user.id))
            .limit(1),
          db
            .select({ ipAddress: authSessions.ipAddress, userAgent: authSessions.userAgent })
            .from(authSessions)
            .where(eq(authSessions.id, session.session.id))
            .limit(1),
        ]);
        return { orgId, wsRow, memberRow, userRow, existingPasskey, sessionMeta };
      }
        },
      );

      if (snapshot) {
        const { wsRow, memberRow, userRow, existingPasskey, sessionMeta } = snapshot;
        const { db, session: authSessions } = await import("@harly/db");
        const { eq } = await import("drizzle-orm");

        const requestIp = getTrustedClientIp(request);
        const ipAllowlist = Array.isArray(wsRow?.ipAllowlist) ? wsRow.ipAllowlist as string[] : [];
        if (!isIpAllowed(requestIp, ipAllowlist)) {
          return new NextResponse("Workspace access is restricted by IP policy.", { status: 403 });
        }
        const allowedDomains = Array.isArray(wsRow?.allowedDomains) ? wsRow.allowedDomains as string[] : [];
        if (!isEmailDomainAllowed(session.user.email, allowedDomains)) {
          return new NextResponse("Your email domain is not allowed for this workspace.", { status: 403 });
        }
        if (
          // Same default as the schema and the settings UI (enabled).
          (wsRow?.riskDetectionEnabled ?? true) &&
          detectSuspiciousSession({
            previousIp: sessionMeta?.ipAddress,
            currentIp: requestIp,
            previousUserAgent: sessionMeta?.userAgent,
            currentUserAgent: request.headers.get("user-agent"),
          })
        ) {
          await db.delete(authSessions).where(eq(authSessions.id, session.session.id));
          return new NextResponse("Suspicious session activity detected. Please sign in again.", {
            status: 403,
            headers: { "x-harly-security-event": "reauthentication-required" },
          });
        }

        // A forced password change takes priority over the 2FA gate: the member
        // must replace the owner-set temporary password before anything else.
        if (
          !skipSetupGates &&
          userRow?.mustChangePassword &&
          !CHANGE_PASSWORD_EXEMPT.some((p) => pathname.startsWith(p))
        ) {
          return NextResponse.redirect(
            publicRedirectUrl(request, "/change-password"),
          );
        }

        // A passkey is a valid second factor too, not just TOTP.
        if (
          !skipSetupGates &&
          mustSetUp2fa({
            workspaceRequires2fa: wsRow?.require2fa ?? false,
            userHas2fa: Boolean(userRow?.twoFactorEnabled) || Boolean(existingPasskey),
            roleKey: memberRow?.role,
          })
        ) {
          return NextResponse.redirect(publicRedirectUrl(request, "/setup-2fa"));
        }

        if (!skipSetupGates && wsRow?.requirePasskey && !existingPasskey) {
          return NextResponse.redirect(publicRedirectUrl(request, "/setup-2fa"));
        }
      }
    } catch (error) {
      // Fail closed: when the policy lookup errors we cannot tell whether an
      // IP allowlist, domain restriction, forced 2FA or password change
      // applies, so serving the page would silently bypass those policies.
      console.error("[proxy] workspace security policy lookup failed", error);
      return new NextResponse("Service temporarily unavailable. Please retry shortly.", {
        status: 503,
        headers: { "retry-after": "5" },
      });
    }
  }

  return passThrough(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
