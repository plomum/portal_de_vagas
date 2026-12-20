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

const PLOMUM_ADDRESS_LINES = [
  "R. Piauí, 73 — Sala 1310, Santa Efigênia",
  "Belo Horizonte — MG, 30150-320",
  "CNPJ 70.596.084/0001-53",
];

function plomumPolicyLinks(locale?: string | null) {
  const pt = (locale ?? "pt-BR").toLowerCase().startsWith("pt");
  return [
    { label: pt ? "Política de Privacidade" : "Privacy Policy", url: "https://people.plomum.com/legal/privacy-policy" },
    { label: pt ? "Termos de Serviço" : "Terms of Service", url: "https://people.plomum.com/legal/terms-of-service" },
    { label: pt ? "Política de Cookies" : "Cookie Policy", url: "https://people.plomum.com/legal/cookie-policy" },
    { label: pt ? "Aviso de Privacidade para Candidatos" : "Candidate Privacy Notice", url: "https://people.plomum.com/legal/candidate-notice" },
  ];
}

/**
 * Clean email footer: full Plomum address and CNPJ, one copyright line and
 * essential policy links only. No social/icon link row.
 */
export function EmailFooter({
  name,
  locale,
  hideBranding,
}: {
  name: string;
  locale?: string | null;
  hideBranding?: boolean;
}) {
  const isPlomum = name.trim().toLowerCase() === "plomum";
  const year = new Date().getFullYear();
  const muted = { color: "#5b6472", fontSize: "12px", lineHeight: "1.6", margin: "0" } as const;
  return (
    <>
      {isPlomum ? (
        <Text className="font-inter" style={{ ...muted, marginBottom: "10px" }}>
          <span style={{ color: "#14171b", fontWeight: 700 }}>Plomum</span>
          {PLOMUM_ADDRESS_LINES.map((line) => (
            <span key={line}>
              <br />
              {line}
            </span>
          ))}
        </Text>
      ) : null}
      <Text className="font-inter" style={muted}>
        © {year} {name}.
        {!hideBranding ? <> {poweredByPlomumInline(locale)}.</> : null}
      </Text>
      {isPlomum ? (
        <Text className="font-inter" style={{ ...muted, marginTop: "8px" }}>
          {plomumPolicyLinks(locale).map((link, index) => (
            <span key={link.url}>
              {index > 0 ? " · " : null}
              <Link href={link.url} style={{ color: "#2f63ff", textDecoration: "underline" }}>
                {link.label}
              </Link>
            </span>
          ))}
        </Text>
      ) : null}
    </>
  );
}
