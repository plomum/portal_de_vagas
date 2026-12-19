import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  sessionCookie: null as string | null,
  session: null as null | { user: { id: string; email: string }; session: { id: string } },
  verification: { ok: false, reason: "missing-token" } as
    | { ok: true; identity: { email: string; subject: string } }
    | { ok: false; reason: string },
  provisioned: [] as string[],
}));

vi.mock("@harly/auth/cookies", () => ({ getSessionCookie: () => state.sessionCookie }));
vi.mock("@harly/auth", () => ({
  auth: { api: { getSession: async () => state.session } },
}));
vi.mock("@harly/db", () => ({}));
vi.mock("@/server/security/cloudflare-access", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/security/cloudflare-access")>();
  return {
    ...original,
    verifyCloudflareAccessJwt: async () => state.verification,
  };
});
vi.mock("@/server/security/cloudflare-access-session", () => ({
  AccessProvisioningError: class AccessProvisioningError extends Error {
    constructor(
      message: string,
      readonly status: 403 | 503,
    ) {
      super(message);
    }
  },
  provisionAccessStaff: async (email: string) => {
    state.provisioned.push(email);
    return { userId: "user-1", organizationId: "org-1", createdUser: true, createdOrganization: true };
  },
  mintAccessSession: async () => ({
    sessionToken: {
      name: "better-auth.session_token",
      value: "signed-token",
      maxAge: 3600,
      path: "/",
      secure: true,
      sameSite: "lax" as const,
    },
    sessionDataName: "better-auth.session_data",
  }),
}));

import { proxy } from "./proxy";

function get(path: string, headers: Record<string, string> = {}) {
  return proxy(new NextRequest(`https://people.example.test${path}`, { headers }));
}

function passesThrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

describe("proxy with Cloudflare Access staff sign-in", () => {
  beforeEach(() => {
    vi.stubEnv("HARLY_URL", "https://people.example.test");
    vi.stubEnv("DEMO_MODE", "");
    vi.stubEnv("CF_ACCESS_REQUIRED", "true");
    vi.stubEnv("CF_ACCESS_TEAM_DOMAIN", "metadax");
    vi.stubEnv("CF_ACCESS_AUD", "aud-tag");
    state.sessionCookie = null;
    state.session = null;
    state.verification = { ok: false, reason: "missing-token" };
    state.provisioned = [];
  });

  it("never sends staff to the app login: /login bounces to /dashboard for Access", async () => {
    for (const path of ["/login", "/signup", "/forgot-password", "/setup"]) {
      const response = await get(path);
      expect(response.status, path).toBe(307);
      expect(response.headers.get("location"), path).toBe("https://people.example.test/dashboard");
    }
    const withTarget = await get("/login?redirect=/settings/members");
    expect(withTarget.headers.get("location")).toBe("https://people.example.test/settings/members");
  });

  it("denies staff paths without a valid Access JWT, with an explanation", async () => {
    const response = await get("/dashboard");
    expect(response.status).toBe(403);
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).toContain("conta corporativa");
  });

  it("does not let DEMO_MODE bypass the Access gate", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    const response = await get("/dashboard");
    expect(response.status).toBe(403);
    const login = await get("/login");
    expect(login.headers.get("location")).toBe("https://people.example.test/dashboard");
  });

  it("provisions and mints a session on first valid Access sign-in", async () => {
    state.verification = {
      ok: true,
      identity: { email: "pessoa@plomum.com", subject: "sub-1" },
    };
    const response = await get("/dashboard?tab=overview", {
      "cf-access-jwt-assertion": "valid-token",
    });
    expect(state.provisioned).toEqual(["pessoa@plomum.com"]);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "https://people.example.test/dashboard?tab=overview",
    );
    expect(response.headers.get("set-cookie")).toContain("better-auth.session_token=signed-token");
  });

  it("lets a matching live session straight through", async () => {
    state.verification = {
      ok: true,
      identity: { email: "pessoa@plomum.com", subject: "sub-1" },
    };
    state.sessionCookie = "token";
    state.session = {
      user: { id: "user-1", email: "Pessoa@Plomum.com" },
      session: { id: "sess-1" },
    };
    const response = await get("/onboarding", { "cf-access-jwt-assertion": "valid-token" });
    expect(passesThrough(response)).toBe(true);
    expect(state.provisioned).toEqual([]);
  });

  it("blocks credential sign-in endpoints but not session reads", async () => {
    const blocked = await proxy(
      new NextRequest("https://people.example.test/api/auth/sign-in/email", { method: "POST" }),
    );
    expect(blocked.status).toBe(403);
    const passkey = await proxy(
      new NextRequest("https://people.example.test/api/passkey/login", { method: "POST" }),
    );
    expect(passkey.status).toBe(403);
    const sessionRead = await get("/api/auth/get-session");
    expect(passesThrough(sessionRead)).toBe(true);
  });

  it("answers anonymous staff APIs with 401, not a login redirect", async () => {
    const response = await get("/api/candidates");
    expect(response.status).toBe(401);
    expect(response.headers.get("location")).toBeNull();
  });

  it("leaves the candidate portal untouched", async () => {
    const login = await get("/portal/login");
    expect(passesThrough(login)).toBe(true);
    const gated = await get("/portal/dashboard");
    expect(gated.headers.get("location")).toContain("/portal/login");
  });

  it("fails closed with a clear message when Access env is missing", async () => {
    vi.stubEnv("CF_ACCESS_TEAM_DOMAIN", "");
    vi.stubEnv("CF_ACCESS_AUD", "");
    const dashboard = await get("/dashboard");
    expect(dashboard.status).toBe(503);
    expect(dashboard.headers.get("location")).toBeNull();
    const text = await dashboard.text();
    expect(text).toContain("CF_ACCESS_TEAM_DOMAIN");
    expect(text).toContain("CF_ACCESS_AUD");
    const login = await get("/login");
    expect(login.status).toBe(503);
  });
});
