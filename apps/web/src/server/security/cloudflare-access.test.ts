import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  cloudflareAccessConfig,
  isAllowedStaffEmail,
  normalizeTeamDomain,
  resetCloudflareAccessJwksCache,
  verifyCloudflareAccessJwt,
} from "./cloudflare-access";

const TEAM = "metadax";
const AUD = "aud-tag-123";
const NOW = 1_800_000_000;

let privateKey: CryptoKey;
let publicJwk: JsonWebKey;
let otherPrivateKey: CryptoKey;

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function segment(value: Record<string, unknown>): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

async function signJwt(
  payload: Record<string, unknown>,
  options: { key?: CryptoKey; kid?: string; alg?: string } = {},
): Promise<string> {
  const header = segment({ alg: options.alg ?? "RS256", kid: options.kid ?? "test-key-1", typ: "JWT" });
  const body = segment(payload);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    options.key ?? privateKey,
    new TextEncoder().encode(`${header}.${body}`),
  );
  return `${header}.${body}.${base64Url(new Uint8Array(signature))}`;
}

function validPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    aud: [AUD],
    email: "Pessoa.Exemplo@Plomum.com.br",
    exp: NOW + 3600,
    iat: NOW - 60,
    nbf: NOW - 60,
    iss: `https://${TEAM}.cloudflareaccess.com`,
    sub: "user-subject-1",
    type: "app",
    ...overrides,
  };
}

function jwksFetch(): typeof fetch {
  return vi.fn(async () =>
    Response.json({ keys: [{ ...publicJwk, kid: "test-key-1", alg: "RS256", use: "sig" }] }),
  ) as unknown as typeof fetch;
}

function verify(token: string | null, fetchImpl: typeof fetch = jwksFetch()) {
  return verifyCloudflareAccessJwt(
    token,
    { teamDomain: TEAM, audiences: [AUD] },
    { fetchImpl, nowSeconds: NOW },
  );
}

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  privateKey = pair.privateKey;
  publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const other = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  otherPrivateKey = other.privateKey;
});

beforeEach(() => {
  resetCloudflareAccessJwksCache();
});

describe("cloudflareAccessConfig", () => {
  it("is disabled when nothing is configured (legacy app login)", () => {
    expect(cloudflareAccessConfig({})).toEqual({ mode: "disabled" });
    expect(cloudflareAccessConfig({ CF_ACCESS_REQUIRED: "false" })).toEqual({ mode: "disabled" });
  });

  it("fails closed when required but team/aud are missing", () => {
    const config = cloudflareAccessConfig({ CF_ACCESS_REQUIRED: "true" });
    expect(config.mode).toBe("misconfigured");
    if (config.mode === "misconfigured") {
      expect(config.problems.join(" ")).toContain("CF_ACCESS_TEAM_DOMAIN");
      expect(config.problems.join(" ")).toContain("CF_ACCESS_AUD");
    }
  });

  it("fails closed on partial configuration even without REQUIRED", () => {
    expect(cloudflareAccessConfig({ CF_ACCESS_TEAM_DOMAIN: TEAM }).mode).toBe("misconfigured");
    expect(cloudflareAccessConfig({ CF_ACCESS_AUD: AUD }).mode).toBe("misconfigured");
    expect(
      cloudflareAccessConfig({ CF_ACCESS_TEAM_DOMAIN: "not a domain!", CF_ACCESS_AUD: AUD }).mode,
    ).toBe("misconfigured");
  });

  it("enables with team + aud, accepting host/URL spellings and multiple auds", () => {
    expect(
      cloudflareAccessConfig({
        CF_ACCESS_TEAM_DOMAIN: "https://metadax.cloudflareaccess.com/",
        CF_ACCESS_AUD: `${AUD}, other-aud`,
      }),
    ).toEqual({ mode: "enabled", teamDomain: TEAM, audiences: [AUD, "other-aud"] });
  });
});

describe("normalizeTeamDomain", () => {
  it("accepts bare team, host and URL", () => {
    expect(normalizeTeamDomain("metadax")).toBe("metadax");
    expect(normalizeTeamDomain("METADAX.cloudflareaccess.com")).toBe("metadax");
    expect(normalizeTeamDomain("https://metadax.cloudflareaccess.com/cdn-cgi/access/certs")).toBe("metadax");
  });

  it("rejects anything that is not a team name", () => {
    expect(normalizeTeamDomain("")).toBeNull();
    expect(normalizeTeamDomain(undefined)).toBeNull();
    expect(normalizeTeamDomain("evil.example.com")).toBeNull();
    expect(normalizeTeamDomain("-metadax")).toBeNull();
  });
});

describe("isAllowedStaffEmail", () => {
  it("allows only the exact corporate domains, case-insensitively", () => {
    expect(isAllowedStaffEmail("a@plomum.com")).toBe(true);
    expect(isAllowedStaffEmail("a@PLOMUM.COM.BR")).toBe(true);
    expect(isAllowedStaffEmail(" a@plomum.com ")).toBe(true);
  });

  it("rejects subdomains, lookalikes and malformed addresses", () => {
    expect(isAllowedStaffEmail("a@sub.plomum.com")).toBe(false);
    expect(isAllowedStaffEmail("a@plomum.com.evil.example")).toBe(false);
    expect(isAllowedStaffEmail("a@notplomum.com")).toBe(false);
    expect(isAllowedStaffEmail("a@gmail.com")).toBe(false);
    expect(isAllowedStaffEmail("@plomum.com")).toBe(false);
    expect(isAllowedStaffEmail("a@@plomum.com")).toBe(false);
    expect(isAllowedStaffEmail("plomum.com")).toBe(false);
  });
});

describe("verifyCloudflareAccessJwt", () => {
  it("accepts a valid Access JWT and normalizes the email", async () => {
    const token = await signJwt(validPayload());
    await expect(verify(token)).resolves.toEqual({
      ok: true,
      identity: { email: "pessoa.exemplo@plomum.com.br", subject: "user-subject-1" },
    });
  });

  it("accepts aud as a plain string", async () => {
    const token = await signJwt(validPayload({ aud: AUD }));
    await expect(verify(token)).resolves.toMatchObject({ ok: true });
  });

  it("rejects missing and malformed tokens", async () => {
    await expect(verify(null)).resolves.toEqual({ ok: false, reason: "missing-token" });
    await expect(verify("not-a-jwt")).resolves.toEqual({ ok: false, reason: "malformed-token" });
    const hsToken = await signJwt(validPayload(), { alg: "HS256" });
    await expect(verify(hsToken)).resolves.toEqual({ ok: false, reason: "malformed-token" });
  });

  it("rejects a token signed by another key", async () => {
    const token = await signJwt(validPayload(), { key: otherPrivateKey });
    await expect(verify(token)).resolves.toEqual({ ok: false, reason: "bad-signature" });
  });

  it("rejects wrong issuer and wrong audience", async () => {
    const wrongIss = await signJwt(validPayload({ iss: "https://other.cloudflareaccess.com" }));
    await expect(verify(wrongIss)).resolves.toEqual({ ok: false, reason: "bad-issuer" });
    const wrongAud = await signJwt(validPayload({ aud: ["someone-elses-app"] }));
    await expect(verify(wrongAud)).resolves.toEqual({ ok: false, reason: "bad-audience" });
  });

  it("rejects expired and not-yet-valid tokens", async () => {
    const expired = await signJwt(validPayload({ exp: NOW - 3600 }));
    await expect(verify(expired)).resolves.toEqual({ ok: false, reason: "expired" });
    const future = await signJwt(validPayload({ nbf: NOW + 3600 }));
    await expect(verify(future)).resolves.toEqual({ ok: false, reason: "not-yet-valid" });
  });

  it("rejects non-corporate domains and service tokens without email", async () => {
    const gmail = await signJwt(validPayload({ email: "pessoa@gmail.com" }));
    await expect(verify(gmail)).resolves.toEqual({ ok: false, reason: "domain-not-allowed" });
    const service = validPayload();
    delete service.email;
    const serviceToken = await signJwt(service);
    await expect(verify(serviceToken)).resolves.toEqual({ ok: false, reason: "missing-email" });
  });

  it("rejects unknown kid and unavailable JWKS", async () => {
    const unknownKid = await signJwt(validPayload(), { kid: "rotated-away" });
    await expect(verify(unknownKid)).resolves.toEqual({ ok: false, reason: "unknown-key" });

    resetCloudflareAccessJwksCache();
    const token = await signJwt(validPayload());
    const failingFetch = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    await expect(verify(token, failingFetch)).resolves.toEqual({
      ok: false,
      reason: "jwks-unavailable",
    });
  });

  it("fetches the team JWKS endpoint and caches it", async () => {
    const fetchImpl = jwksFetch();
    const token = await signJwt(validPayload());
    await verify(token, fetchImpl);
    await verify(token, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchImpl).mock.calls[0]?.[0]).toBe(
      `https://${TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`,
    );
  });
});
