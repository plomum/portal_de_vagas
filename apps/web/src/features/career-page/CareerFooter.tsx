import { useTranslations } from "next-intl";

import { CookiePreferencesButton } from "@/components/CookiePreferencesButton";

import { socialLabel } from "./social-icons";
import {
  footerLegalLinks,
  PLOMUM_FOOTER_LINK_GROUPS,
  PLOMUM_FOOTER_LINK_URLS,
  type CareerPageConfig,
} from "./config";

const linkClass =
  "inline-flex min-h-12 items-center text-sm text-soft-ink transition-colors hover:text-near-ink";

/**
 * Career footer organised like the plomum.com homepage: grouped text links
 * (Plomum / Presence / Legal), no icon row and no repeated generic "Site"
 * entries. Privacy, terms, cookies and security are automatic; extra
 * configured legal pages and social profiles follow, deduplicated against
 * the fixed Plomum links.
 */
export function CareerFooter({
  config,
  workspaceName,
  maxWidth = "max-w-5xl",
  portalEnabled = false,
  legalBasePath = "/legal",
  hideHarlyBranding = false,
}: {
  config: CareerPageConfig;
  workspaceName: string;
  maxWidth?: string;
  /** Kept for template compatibility; the footer no longer renders icons. */
  iconRounded?: string;
  portalEnabled?: boolean;
  legalBasePath?: string;
  /** The workspace removed Harly branding from candidate-facing pages. */
  hideHarlyBranding?: boolean;
}) {
  const t = useTranslations("features.careerPage.careerFooter");
  const tSocial = useTranslations("labels.careerPage.social");
  const year = new Date().getFullYear();

  // Configured profiles that are not already fixed footer text links.
  const extraSocials = config.footer.socials.filter((s) => {
    const url = s.url.trim().replace(/\/$/, "");
    return url !== "" && !PLOMUM_FOOTER_LINK_URLS.has(url);
  });

  const legalLabels: Record<string, string> = {
    "privacy-policy": t("legal.privacyPolicy"),
    "terms-of-service": t("legal.termsOfService"),
    "cookie-policy": t("legal.cookiePolicy"),
    "security-policy": t("legal.securityPolicy"),
    "candidate-notice": t("legal.candidateNotice"),
    "ai-transparency-notice": t("legal.aiTransparencyNotice"),
  };
  const legalLinks = footerLegalLinks(config.footer.legalLinks);

  return (
    <div className={`mx-auto ${maxWidth} px-6`}>
      <div className="grid gap-10 sm:grid-cols-[1fr_auto_auto_auto] sm:gap-14">
        {/* Brand */}
        <div>
          {hideHarlyBranding ? null : (
            <a
              href="https://www.plomum.com"
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex min-h-12 items-center gap-2 text-soft-ink transition-colors hover:text-near-ink"
            >
              <span className="text-xs font-medium">{t("poweredBy")}</span>
              {/* Black wordmark on light, white on dark, swapped via the
                  .dark class set by ThemeWrapper. */}
              {/* eslint-disable @next/next/no-img-element */}
              <img
                src="/plomum/plomum_dark.svg"
                alt="Plomum"
                className="h-[34px] w-auto dark:hidden"
              />
              <img
                src="/plomum/plomum_light.svg"
                alt="Plomum"
                className="hidden h-[34px] w-auto dark:block"
              />
              {/* eslint-enable @next/next/no-img-element */}
            </a>
          )}
          <p className="mt-2 text-xs text-soft-ink">
            {t("copyright", { year, workspaceName })}
          </p>
        </div>

        {/* Plomum + Presence text-link groups */}
        {PLOMUM_FOOTER_LINK_GROUPS.map((group) => (
          <nav key={group.groupKey} aria-label={t(`groups.${group.groupKey}`)}>
            <h2 className="mb-1 text-xs font-semibold tracking-wide text-near-ink uppercase">
              {t(`groups.${group.groupKey}`)}
            </h2>
            <ul className="flex flex-col">
              {group.links.map((link) => (
                <li key={link.url}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    {t(`links.${link.labelKey}`)}
                  </a>
                </li>
              ))}
              {group.groupKey === "presence"
                ? extraSocials.map((s, i) => (
                    <li key={`${s.platform}-${i}`}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                      >
                        {s.platform === "website"
                          ? websiteLabel(s.url, socialLabel(s.platform, tSocial))
                          : socialLabel(s.platform, tSocial)}
                      </a>
                    </li>
                  ))
                : null}
            </ul>
          </nav>
        ))}

        {/* Legal: automatic policies + configured extras */}
        <nav aria-label={t("groups.legal")}>
          <h2 className="mb-1 text-xs font-semibold tracking-wide text-near-ink uppercase">
            {t("groups.legal")}
          </h2>
          <ul className="flex flex-col">
            {legalLinks.map((slug) => (
              <li key={slug}>
                <a href={`${legalBasePath}/${slug}`} className={linkClass}>
                  {legalLabels[slug] ?? slug}
                </a>
              </li>
            ))}
            {portalEnabled ? (
              <li>
                <a href="/portal" className={linkClass}>
                  {t("candidatePortal")}
                </a>
              </li>
            ) : null}
            <li>
              <CookiePreferencesButton />
            </li>
          </ul>
        </nav>
      </div>
    </div>
  );
}

/** A generic website profile is labelled by its host, never a repeated "Site". */
function websiteLabel(url: string, fallback: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return fallback;
  }
}
