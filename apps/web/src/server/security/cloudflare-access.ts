/**
 * Cloudflare Access as the ONLY staff sign-in (people.plomum.com).
 *
 * Cloudflare Access sits in front of the staff paths and, after the Google
 * (METADAX) login, forwards the request with a signed JWT in the
 * `Cf-Access-Jwt-Assertion` header. This module verifies that JWT against
 * the team JWKS — signature, issuer, audience, expiry — and enforces the
 * corporate email domains. It never trusts the header blindly: anyone who
 * can reach the origin directly (workers.dev is disabled, but defense in
 * depth) could forge the header, so an unverifiable token is a hard deny.
 *
 * Configuration (see .env.example / deployment/configuration):
 *   CF_ACCESS_REQUIRED=true        staff sign-in is Access-only
 *   CF_ACCESS_TEAM_DOMAIN=<team>   Zero Trust team name (the <team> in
 *                                  <team>.cloudflareaccess.com; a full
 *                                  host/URL is also accepted)
 *   CF_ACCESS_AUD=<aud>[,<aud>…]   Application Audience (AUD) tag(s) of
 *                                  the Access application(s)
 *
 * Fail-closed contract: when Access mode is on (REQUIRED=true, or either
 * of team/aud is set) but the configuration is incomplete or invalid,
 * staff paths answer 503 with a clear message. They NEVER fall back to
 * the app password login. When none of the variables is set the legacy
 * app login stays in charge (local development, demo, other installs).
 */

export const CF_ACCESS_JWT_HEADER = "cf-access-jwt-assertion";

/** Corporate domains allowed to hold a staff account. Exact match only. */
export const CF_ACCESS_ALLOWED_EMAIL_DOMAINS = ["plomum.com", "plomum.com.br"] as const;

export type CloudflareAccessConfig =
  | { mode: "disabled" }
  | { mode: "misconfigured"; problems: string[] }
  | { mode: "enabled"; teamDomain: string; audiences: string[] };

export type CloudflareAccessIdentity = {
  email: string;
  subject: string;
};

export type CloudflareAccessVerification =
  | { ok: true; identity: CloudflareAccessIdentity }
  | {
      ok: false;
      reason:
        | "missing-token"
        | "malformed-token"
        | "unknown-key"
        | "bad-signature"
        | "bad-issuer"
        | "bad-audience"
        | "expired"
        | "not-yet-valid"
        | "missing-email"
        | "domain-not-allowed"
        | "jwks-unavailable";
    };

type EnvLike = Record<string, string | undefined>;

function clean(value: string | undefined): string {
  return (value ?? "").trim();
}

/**
 * Accept "metadax", "metadax.cloudflareaccess.com" or
 * "https://metadax.cloudflareaccess.com/" and return the bare team name,
 * or null when the value cannot be a team name.
 */
export function normalizeTeamDomain(raw: string | undefined): string | null {
  let value = clean(raw).toLowerCase();
  if (!value) return null;
  value = value.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  value = value.replace(/\.cloudflareaccess\.com$/, "");
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value)) return null;
  return value;
}

export function cloudflareAccessConfig(env: EnvLike = process.env): CloudflareAccessConfig {
  const required = clean(env.CF_ACCESS_REQUIRED).toLowerCase() === "true";
  const rawTeam = clean(env.CF_ACCESS_TEAM_DOMAIN);
  const audiences = clean(env.CF_ACCESS_AUD)
    .split(",")
    .map((aud) => aud.trim())
    .filter(Boolean);

  if (!required && !rawTeam && audiences.length === 0) {
    return { mode: "disabled" };
  }

  const problems: string[] = [];
  const teamDomain = normalizeTeamDomain(rawTeam);
  if (!rawTeam) problems.push("CF_ACCESS_TEAM_DOMAIN is not set");
  else if (!teamDomain) problems.push("CF_ACCESS_TEAM_DOMAIN is not a valid team domain");
  if (audiences.length === 0) problems.push("CF_ACCESS_AUD is not set");

  if (problems.length > 0 || !teamDomain) {
    return { mode: "misconfigured", problems };
  }
  return { mode: "enabled", teamDomain, audiences };
}

/** Exact corporate-domain check: no subdomains, no lookalikes. */
export function isAllowedStaffEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf("@");
  if (at <= 0 || at !== normalized.indexOf("@")) return false;
  const domain = normalized.slice(at + 1);
  return (CF_ACCESS_ALLOWED_EMAIL_DOMAINS as readonly string[]).includes(domain);
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    Math.ceil(value.length / 4) * 4,
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJsonSegment(segment: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

type Jwk = JsonWebKey & { kid?: string };

const JWKS_CACHE_TTL_MS = 60 * 60 * 1000;
// A flood of tokens with bogus kids must not turn into a JWKS fetch flood.
const JWKS_REFETCH_MIN_INTERVAL_MS = 60 * 1000;

type JwksCacheEntry = { keys: Jwk[]; fetchedAt: number };
const jwksCache = new Map<string, JwksCacheEntry>();
const jwksInflight = new Map<string, Promise<Jwk[] | null>>();

export function accessJwksUrl(teamDomain: string): string {
  return `https://${teamDomain}.cloudflareaccess.com/cdn-cgi/access/certs`;
}

export function accessIssuer(teamDomain: string): string {
  return `https://${teamDomain}.cloudflareaccess.com`;
}

async function fetchJwks(
  teamDomain: string,
  fetchImpl: typeof fetch,
): Promise<Jwk[] | null> {
  const inflight = jwksInflight.get(teamDomain);
  if (inflight) return inflight;
  const promise = (async (): Promise<Jwk[] | null> => {
    try {
      const response = await fetchImpl(accessJwksUrl(teamDomain), {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return null;
      const body = (await response.json()) as { keys?: unknown };
      if (!Array.isArray(body.keys)) return null;
      const keys = body.keys.filter(
        (key): key is Jwk => Boolean(key) && typeof key === "object",
      );
      if (keys.length === 0) return null;
      jwksCache.set(teamDomain, { keys, fetchedAt: Date.now() });
      return keys;
    } catch {
      return null;
    } finally {
      jwksInflight.delete(teamDomain);
    }
  })();
  jwksInflight.set(teamDomain, promise);
  return promise;
}

async function jwksForKid(
  teamDomain: string,
  kid: string,
  fetchImpl: typeof fetch,
): Promise<{ keys: Jwk[] } | { error: "unknown-key" | "jwks-unavailable" }> {
  const cached = jwksCache.get(teamDomain);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
    if (cached.keys.some((key) => key.kid === kid)) return { keys: cached.keys };
    // Unknown kid against a fresh cache: keys may have rotated, refetch —
    // but at most once a minute so forged kids cannot amplify fetches.
    if (now - cached.fetchedAt < JWKS_REFETCH_MIN_INTERVAL_MS) {
      return { error: "unknown-key" };
    }
  }
  const fetched = await fetchJwks(teamDomain, fetchImpl);
  if (!fetched) {
    // Stale cache beats no verification material at all for a known kid.
    if (cached?.keys.some((key) => key.kid === kid)) return { keys: cached.keys };
    return { error: "jwks-unavailable" };
  }
  if (!fetched.some((key) => key.kid === kid)) return { error: "unknown-key" };
  return { keys: fetched };
}

const CLOCK_SKEW_SECONDS = 60;

/**
 * Verify a `Cf-Access-Jwt-Assertion` value. Pure apart from the JWKS
 * fetch (injectable for tests); every failure is a deny with a reason the
 * caller can log without leaking token contents.
 */
export async function verifyCloudflareAccessJwt(
  token: string | null | undefined,
  config: { teamDomain: string; audiences: string[] },
  options: { fetchImpl?: typeof fetch; nowSeconds?: number } = {},
): Promise<CloudflareAccessVerification> {
  if (!token || !token.trim()) return { ok: false, reason: "missing-token" };

  const parts = token.trim().split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed-token" };
  const [headerSegment, payloadSegment, signatureSegment] = parts as [string, string, string];

  const header = decodeJsonSegment(headerSegment);
  const payload = decodeJsonSegment(payloadSegment);
  if (!header || !payload) return { ok: false, reason: "malformed-token" };
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    return { ok: false, reason: "malformed-token" };
  }

  if (payload.iss !== accessIssuer(config.teamDomain)) {
    return { ok: false, reason: "bad-issuer" };
  }
  const tokenAudiences = Array.isArray(payload.aud)
    ? payload.aud.filter((aud): aud is string => typeof aud === "string")
    : typeof payload.aud === "string"
      ? [payload.aud]
      : [];
  if (!tokenAudiences.some((aud) => config.audiences.includes(aud))) {
    return { ok: false, reason: "bad-audience" };
  }

  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= now - CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: "expired" };
  }
  if (typeof payload.nbf === "number" && payload.nbf > now + CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: "not-yet-valid" };
  }
  if (typeof payload.iat === "number" && payload.iat > now + CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: "not-yet-valid" };
  }

  const jwks = await jwksForKid(config.teamDomain, header.kid, options.fetchImpl ?? fetch);
  if ("error" in jwks) return { ok: false, reason: jwks.error };
  const jwk = jwks.keys.find((key) => key.kid === header.kid);
  if (!jwk) return { ok: false, reason: "unknown-key" };

  let verified = false;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    verified = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      base64UrlToBytes(signatureSegment) as BufferSource,
      new TextEncoder().encode(`${headerSegment}.${payloadSegment}`) as BufferSource,
    );
  } catch {
    return { ok: false, reason: "bad-signature" };
  }
  if (!verified) return { ok: false, reason: "bad-signature" };

  // Only now are claims trustworthy. A service-token JWT carries no email;
  // staff sign-in requires a person with a corporate mailbox.
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!email) return { ok: false, reason: "missing-email" };
  if (!isAllowedStaffEmail(email)) return { ok: false, reason: "domain-not-allowed" };
  const subject = typeof payload.sub === "string" ? payload.sub : "";
  if (!subject) return { ok: false, reason: "malformed-token" };

  return { ok: true, identity: { email, subject } };
}

/** Test hook: drop cached JWKS between cases. */
export function resetCloudflareAccessJwksCache(): void {
  jwksCache.clear();
  jwksInflight.clear();
}
