import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import en from "../../../messages/en.json";
import { CAREER_PRESETS, type CareerPageConfig } from "@/features/career-page/config";
import { PortalFooter } from "@/features/portal/PortalFooter";

import { CareerFooter } from "./CareerFooter";

vi.mock("@/components/CookiePreferencesButton", () => ({
  CookiePreferencesButton: () => null,
}));

function withIntl(element: React.ReactElement) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      {element}
    </NextIntlClientProvider>
  );
}

function careerFooter(config: CareerPageConfig, hideHarlyBranding?: boolean) {
  return renderToStaticMarkup(
    withIntl(
      createElement(CareerFooter, {
        config,
        workspaceName: "Acme",
        hideHarlyBranding,
      }),
    ),
  );
}

function withSocials(config: CareerPageConfig): CareerPageConfig {
  return {
    ...config,
    footer: {
      ...config.footer,
      socials: [{ platform: "linkedin", url: "https://linkedin.example/acme" }],
    },
  };
}

describe("Remove Harly branding on candidate-facing footers", () => {
  const config = CAREER_PRESETS.showcase();

  it("shows Powered by Plomum on the careers footer by default", () => {
    const markup = careerFooter(withSocials(config));
    expect(markup).toContain("Powered by");
    expect(markup).toContain("/plomum/plomum_dark.svg");
    expect(markup).not.toContain("Harly");
  });

  it("removes the credit from the careers footer and keeps the socials", () => {
    const markup = careerFooter(withSocials(config), true);
    expect(markup).not.toContain("Powered by");
    expect(markup).not.toContain("harly-full");
    expect(markup).toContain("linkedin.example/acme");
    expect(markup).toContain("Acme");
  });

  it("shows grouped Plomum text links and automatic legal links, no repeated Site icons", () => {
    const markup = careerFooter({
      ...config,
      footer: {
        socials: [
          { platform: "website", url: "https://www.plomum.com/" },
          { platform: "website", url: "https://people.plomum.com/" },
          { platform: "website", url: "https://suite.plomum.com/" },
          { platform: "linkedin", url: "https://www.linkedin.com/company/plomum82" },
        ],
        legalLinks: [],
      },
    });
    for (const [label, url] of [
      ["Homepage", "https://www.plomum.com/"],
      ["Portal", "https://people.plomum.com/"],
      ["Suite", "https://suite.plomum.com/"],
      ["Crunchbase", "https://www.crunchbase.com/organization/plomum"],
      ["StartupBase", "https://startupbase.app/startup/u-plomum-inova-simples"],
      ["LinkedIn", "https://www.linkedin.com/company/plomum82"],
      ["Instagram", "https://www.instagram.com/plomum82"],
      ["GitHub", "https://github.com/plomum"],
    ]) {
      expect(markup, label).toContain(`href="${url}"`);
      expect(markup, label).toContain(`>${label}</a>`);
      // Each fixed link renders exactly once.
      expect(markup.split(`href="${url}"`).length - 1, url).toBe(1);
    }
    expect(markup).not.toContain(">Website</a>");
    expect(markup).not.toContain('aria-label="Website"');
    for (const slug of [
      "privacy-policy",
      "terms-of-service",
      "cookie-policy",
      "security-policy",
    ]) {
      expect(markup, slug).toContain(`href="/legal/${slug}"`);
    }
    expect(markup).toContain(">Security</a>");
  });

  it("removes the credit from the candidate portal footer", () => {
    const render = (hideHarlyBranding: boolean) =>
      renderToStaticMarkup(
        withIntl(
          createElement(PortalFooter, {
            orgName: "Acme",
            orgLogo: null,
            orgFullLogoUrl: null,
            orgFullLogoDarkUrl: null,
            orgColor: null,
            socials: [],
            legalLinks: [],
            year: 2026,
            hideHarlyBranding,
          }),
        ),
      );
    expect(render(false)).toContain("Powered by");
    expect(render(true)).not.toContain("Powered by");
  });
});
