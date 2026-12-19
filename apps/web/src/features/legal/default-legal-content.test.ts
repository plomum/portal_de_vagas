import { describe, expect, it } from "vitest";

import {
  DEFAULT_FOOTER_LEGAL_LINKS,
  footerLegalLinks,
} from "@/features/career-page/config";

import {
  BUILT_IN_LEGAL_SLUGS,
  defaultLegalPageContent,
  isBuiltInLegalSlug,
} from "./default-legal-content";

const NAME = "Plomum";

describe("built-in legal pages", () => {
  it("covers every footer policy plus candidate/AI notices", () => {
    for (const slug of DEFAULT_FOOTER_LEGAL_LINKS) {
      expect(isBuiltInLegalSlug(slug)).toBe(true);
    }
    expect(BUILT_IN_LEGAL_SLUGS).toContain("candidate-notice");
    expect(BUILT_IN_LEGAL_SLUGS).toContain("ai-transparency-notice");
  });

  it.each(BUILT_IN_LEGAL_SLUGS)(
    "serves %s in pt-BR and English, never empty",
    (slug) => {
      for (const locale of ["pt-BR", "en"]) {
        const content = defaultLegalPageContent(slug, NAME, locale);
        expect(content).toBeTruthy();
        expect(content!.length).toBeGreaterThan(200);
        expect(content).toContain(NAME);
        expect(content!.startsWith("# ")).toBe(true);
      }
    },
  );

  it("writes Portuguese for pt-BR and English otherwise", () => {
    expect(
      defaultLegalPageContent("terms-of-service", NAME, "pt-BR"),
    ).toContain("Termos de Serviço");
    expect(defaultLegalPageContent("terms-of-service", NAME, "en")).toContain(
      "Terms of Service",
    );
    expect(
      defaultLegalPageContent("cookie-policy", NAME, "pt-BR"),
    ).toContain("Política de Cookies");
    expect(
      defaultLegalPageContent("privacy-policy", NAME, "pt-BR"),
    ).toContain("Política de Privacidade");
    expect(
      defaultLegalPageContent("security-policy", NAME, "pt-BR"),
    ).toContain("# Segurança");
  });

  it("has no template placeholders and no external legal links", () => {
    for (const slug of BUILT_IN_LEGAL_SLUGS) {
      for (const locale of ["pt-BR", "en"]) {
        const content = defaultLegalPageContent(slug, NAME, locale)!;
        expect(content).not.toContain("{{");
        // Policies do not exist on plomum.com: never link out to them.
        expect(content).not.toMatch(/plomum\.com[^)\s]*\/(legal|privacidade|termos|cookies)/);
        // Cross-links stay internal and target built-in slugs only.
        for (const [, target] of content.matchAll(/\]\(\/legal\/([a-z-]+)\)/g)) {
          expect(isBuiltInLegalSlug(target)).toBe(true);
        }
      }
    }
  });

  it("returns null only for an unknown slug", () => {
    expect(defaultLegalPageContent("does-not-exist", NAME, "pt-BR")).toBeNull();
    expect(isBuiltInLegalSlug("does-not-exist")).toBe(false);
  });
});

describe("footerLegalLinks", () => {
  it("always links the four policies internally, config or no config", () => {
    expect(footerLegalLinks(undefined)).toEqual([
      "privacy-policy",
      "terms-of-service",
      "cookie-policy",
      "security-policy",
    ]);
    expect(footerLegalLinks([])).toEqual([...DEFAULT_FOOTER_LEGAL_LINKS]);
  });

  it("appends configured extras without duplicating the automatic four", () => {
    expect(
      footerLegalLinks(["privacy-policy", "candidate-notice"]),
    ).toEqual([...DEFAULT_FOOTER_LEGAL_LINKS, "candidate-notice"]);
  });

  it("every footer slug resolves to built-in content (no 404)", () => {
    for (const slug of footerLegalLinks(["candidate-notice", "ai-transparency-notice"])) {
      expect(defaultLegalPageContent(slug, NAME, "pt-BR")).toBeTruthy();
      expect(defaultLegalPageContent(slug, NAME, "en")).toBeTruthy();
    }
  });
});
