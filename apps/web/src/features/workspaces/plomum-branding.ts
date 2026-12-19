/**
 * Plomum People defaults: the portal is Plomum's own, so branding is correct
 * out of the box — no manual logo upload required. Stored workspace values
 * always win; these only fill gaps. Official signatures, never redrawn:
 * `plomum_dark` on light backgrounds, `plomum_light` on dark ones.
 */
export const PLOMUM_BRANDING = {
  name: "Plomum",
  tagline: "Inteligência que sustenta.",
  websiteUrl: "https://plomum.com",
  primaryColor: "#2F63FF",
  logoUrl: "/plomum/icon_dark.svg",
  fullLogoUrl: "/plomum/plomum_dark.svg",
  fullLogoDarkUrl: "/plomum/plomum_light.svg",
  timezone: "America/Sao_Paulo",
} as const;
