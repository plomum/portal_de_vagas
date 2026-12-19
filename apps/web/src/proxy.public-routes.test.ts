import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// An anonymous visitor: no staff session cookie, no portal cookie.
vi.mock("@harly/auth/cookies", () => ({ getSessionCookie: () => null }));
vi.mock("@harly/auth", () => ({ auth: { api: { getSession: async () => null } } }));
vi.mock("@harly/db", () => ({}));

import { proxy } from "./proxy";

function get(path: string) {
  return proxy(new NextRequest(`https://careers.example.test${path}`));
}

function post(path: string, headers: Record<string, string> = {}) {
  return proxy(
    new NextRequest(`https://careers.example.test${path}`, {
      method: "POST",
      headers,
    }),
  );
}

function passesThrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

describe("proxy for anonymous visitors", () => {
  beforeEach(() => {
    vi.stubEnv("HARLY_URL", "https://careers.example.test");
    vi.stubEnv("DEMO_MODE", "");
  });

  it("lets crawlers fetch robots.txt and the sitemap", async () => {
    for (const path of ["/robots.txt", "/sitemap.xml"]) {
      const response = await get(path);
      expect(passesThrough(response), path).toBe(true);
      expect(response.headers.get("x-robots-tag"), path).toBeNull();
    }
  });

  it("passes unknown public paths through to the page or its 404, not the staff login", async () => {
    for (const path of ["/careers", "/jobs/old-role", "/openapi.json"]) {
      const response = await get(path);
      expect(passesThrough(response), path).toBe(true);
      expect(response.headers.get("location"), path).toBeNull();
    }
  });

  // Public jobs need no account: browsing and opening the application form
  // must never bounce an anonymous visitor to a login (staff or portal).
  // Sign-in/registration belongs to the candidate portal, not to viewing.
  it("serves the public board, job pages and apply forms without a login", async () => {
    for (const path of [
      "/",
      "/jobs",
      "/jobs/software-engineer",
      "/apply/software-engineer",
      "/board/acme",
      "/board/acme/jobs/software-engineer",
      "/board/acme/apply/software-engineer",
      "/board/acme/legal/privacy",
    ]) {
      const response = await get(path);
      expect(passesThrough(response), path).toBe(true);
      expect(response.headers.get("location"), path).toBeNull();
      expect(response.headers.get("x-robots-tag"), path).toBeNull();
    }
  });

  it("lets an anonymous candidate submit the application (server action POST)", async () => {
    for (const path of ["/apply/software-engineer", "/board/acme/apply/software-engineer"]) {
      const response = await post(path, { "next-action": "test-action-id" });
      expect(passesThrough(response), path).toBe(true);
      expect(response.headers.get("location"), path).toBeNull();
    }
    // The apply form's resume/photo uploads presign through the public API.
    for (const path of ["/api/public/v1/resume/presign", "/api/public/v1/image/presign"]) {
      const response = await post(path);
      expect(passesThrough(response), path).toBe(true);
      expect(response.headers.get("location"), path).toBeNull();
    }
  });

  it("still sends the candidate portal's signed-in area to the portal login", async () => {
    for (const path of ["/portal/dashboard", "/portal/applications", "/portal/jobs", "/portal/profile"]) {
      const response = await get(path);
      expect(response.status, path).toBe(307);
      expect(response.headers.get("location"), path).toBe(
        `https://careers.example.test/login?next=${encodeURIComponent(path)}`,
      );
    }
  });

  it("still sends staff paths and private APIs to the login", async () => {
    for (const path of ["/dashboard", "/settings/members", "/people", "/account", "/onboarding", "/api/candidates"]) {
      const response = await get(path);
      expect(response.status, path).toBe(307);
      expect(response.headers.get("location"), path).toBe("https://careers.example.test/login");
    }
  });

  it("canonicalises any .plomum.com.br host to people.plomum.com, never the reverse", async () => {
    for (const host of ["people.plomum.com.br", "vagas.plomum.com.br", "plomum.com.br"]) {
      const response = await proxy(
        new NextRequest(`https://${host}/jobs?x=1`),
      );
      expect(response.status, host).toBe(301);
      expect(response.headers.get("location"), host).toBe(
        "https://people.plomum.com/jobs?x=1",
      );
    }
    const canonical = await proxy(
      new NextRequest("https://people.plomum.com/jobs"),
    );
    expect(passesThrough(canonical)).toBe(true);
    expect(canonical.headers.get("location")).toBeNull();
  });

  it("marks sign-in and staff responses noindex, including redirects", async () => {
    for (const path of ["/login", "/signup", "/forgot-password", "/setup", "/portal/login", "/dashboard"]) {
      const response = await get(path);
      expect(response.headers.get("x-robots-tag"), path).toBe("noindex, nofollow");
    }
    const board = await get("/");
    expect(board.headers.get("x-robots-tag")).toBeNull();
  });
});
