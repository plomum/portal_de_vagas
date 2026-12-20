import { Img, Link, Text } from "react-email";
import { emailTranslator } from "../i18n";

// Plomum full wordmark served from the product CDN (raster PNG — Gmail and
// Outlook won't render an inline SVG <img>, so the brand logo must be PNG).
// Source asset is 1672×941; rendered at height 62 → width ≈ 110.
const PLOMUM_LOGO_URL = "https://cdn.plomum.com/images/png/plomum_dark.png"; // assinatura oficial Plomum (fundo claro)
const PLOMUM_LOGO_WIDTH = 145;
const PLOMUM_LOGO_HEIGHT = 40;

type EmailLogoProps = {
  /** Absolute URL to a raster (PNG/JPG/WebP) logo. SVG won't render in Gmail. */
  logoUrl?: string | null;
  /** Display name shown as the typographic lockup when no logo image exists. */
  name: string;
  locale?: string | null;
  /** When true, render the fixed Plomum product logo regardless of name. */
  variant?: "workspace" | "harly";
};

/**
 * Email header mark. Renders the workspace/company logo image when available
 * (email-optimized PNG from /api/logo/convert), otherwise a typographic
 * lockup: a small evergreen monogram tile + the name in ink. The Plomum
 * variant renders the fixed Plomum wordmark PNG for product-originated emails.
 *
 * Logo images must be raster — SVG is not supported by Gmail and many
 * Outlook clients, so we never render an inline SVG <img> here.
 */
export function EmailLogo({ logoUrl, name, locale, variant = "workspace" }: EmailLogoProps) {
  // Gmail/Outlook do not render SVG <img>: an SVG workspace logo (the Plomum
  // defaults are /plomum/*.svg) showed as a broken image. Raster only here;
  // SVG falls through to the official Plomum PNG / typographic lockup.
  const isPlomum = variant === "harly" || name.trim().toLowerCase() === "plomum";
  // A stored workspace logo (internal /api/storage URL, relative path or a
  // stale upload) must never override the official public signature: Gmail
  // showed it as a broken image. Plomum always uses the tested CDN PNG.
  const rasterLogoUrl =
    !isPlomum && logoUrl && /^https:\/\//i.test(logoUrl) && !/\.svg(?:[?#]|$)/i.test(logoUrl)
      ? logoUrl
      : null;
  if (rasterLogoUrl) {
    return (
      <Img
        src={rasterLogoUrl}
        alt={emailTranslator(locale)("common.logo", { name })}
        width={145}
        height={40}
        style={{ display: "block", maxHeight: "40px", objectFit: "contain" }}
      />
    );
  }

  if (isPlomum) {
    return (
      <Img
        src={PLOMUM_LOGO_URL}
        alt="Plomum"
        width={PLOMUM_LOGO_WIDTH}
        height={PLOMUM_LOGO_HEIGHT}
        style={{ display: "block" }}
      />
    );
  }

  // Workspace lockup: evergreen monogram tile (first letter) + company name.
  const monogram = name.trim().charAt(0).toUpperCase() || "•";

  return (
    <Text className="m-0 text-fg" style={{ margin: "0" }}>
      <span
        style={{
          backgroundColor: "#2f63ff",
          borderRadius: "7px",
          color: "#ffffff",
          display: "inline-block",
          fontSize: "14px",
          fontWeight: 700,
          height: "26px",
          lineHeight: "26px",
          textAlign: "center" as const,
          verticalAlign: "middle",
          width: "26px",
        }}
      >
        {monogram}
      </span>
      <span
        style={{
          color: "#14171b",
          fontSize: "16px",
          fontWeight: 700,
          letterSpacing: "-0.02em",
          marginLeft: "9px",
          verticalAlign: "middle",
        }}
      >
        {name}
      </span>
    </Text>
  );
}

/**
 * Inline "Powered by Plomum" wordmark — render inside a <Text> footer, not
 * standalone. Uses an inline-styled link so it composes inside any footer
 * <Text> regardless of the surrounding Tailwind className.
 */
export function poweredByPlomumInline(locale?: string | null) {
  const label = (locale ?? "").toLowerCase().startsWith("pt")
    ? "Desenvolvido pela"
    : "Developed by";
  return (
    <>
      {label}{" "}
      <Link
        href="https://www.plomum.com"
        style={{
          color: "#2f63ff",
          fontWeight: 600,
          textDecoration: "underline",
        }}
      >
        Plomum
      </Link>
    </>
  );
}

/** Back-compat alias; renders Plomum credit, never Harly. */
export const poweredByHarlyInline = poweredByPlomumInline;

/** Single footer credit line: copyright + developed-by, never duplicated. */
export function emailCopyrightLine(name: string, locale?: string | null) {
  const year = new Date().getFullYear();
  const isPlomum = name.trim().toLowerCase() === "plomum";
  return (
    <>
      © {year} {name}.{" "}
      {isPlomum ? poweredByPlomumInline(locale) : null}
    </>
  );
}

export type EmailFooterLink = { icon: string; label: string; url: string };

/**
 * Distinct, named Plomum footer links with icon tiles. Stored career-page
 * socials seeded homepage/portal/suite all as platform "website", which
 * rendered as three identical "Website" links — the email footer therefore
 * always uses this canonical named set instead of raw platform labels.
 */
export function plomumFooterLinks(locale?: string | null): EmailFooterLink[] {
  const pt = (locale ?? "pt-BR").toLowerCase().startsWith("pt");
  return [
    { icon: "⌂", label: pt ? "Página inicial" : "Homepage", url: "https://www.plomum.com/" },
    { icon: "▦", label: pt ? "Portal de vagas" : "Jobs portal", url: "https://people.plomum.com/" },
    { icon: "⬢", label: pt ? "Suíte Corporativa" : "Corporate Suite", url: "https://suite.plomum.com/" },
    { icon: "C", label: "Crunchbase", url: "https://www.crunchbase.com/organization/plomum" },
    { icon: "S", label: "StartupBase", url: "https://startupbase.app/startup/u-plomum-inova-simples" },
    { icon: "in", label: "LinkedIn", url: "https://www.linkedin.com/company/plomum82" },
    { icon: "◎", label: "Instagram", url: "https://www.instagram.com/plomum82" },
    { icon: "GH", label: "GitHub", url: "https://github.com/plomum" },
  ];
}

export function EmailFooterLinks({ locale }: { locale?: string | null }) {
  return (
    <Text className="text-[13px] leading-[2] font-inter text-fg-3 m-0 mt-3">
      {plomumFooterLinks(locale).map((link, index) => (
        <span key={link.url}>
          {index > 0 ? "  " : null}
          <Link href={link.url} style={{ color: "#14171b", textDecoration: "none", fontWeight: 600 }}>
            <span style={{ backgroundColor: "#14171b", borderRadius: "5px", color: "#ffffff", display: "inline-block", fontSize: "10px", fontWeight: 700, height: "18px", lineHeight: "18px", textAlign: "center" as const, verticalAlign: "middle", width: "18px" }}>{link.icon}</span>
            <span style={{ marginLeft: "5px", textDecoration: "underline", verticalAlign: "middle" }}>{link.label}</span>
          </Link>
        </span>
      ))}
    </Text>
  );
}
