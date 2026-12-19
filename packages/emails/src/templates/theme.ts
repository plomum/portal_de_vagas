import { pixelBasedPreset, type TailwindConfig } from "react-email";

// ---------------------------------------------------------------------------
// Tailwind theme for all Plomum email templates.
//
// Mirrors the structure of the Resend "Matte" demo set
// (apps/demo/emails/02-Matte/theme.ts): a small Tailwind config wrapped on
// top of `pixelBasedPreset` (email clients don't support rem), with the
// palette mapped to the web app's "paper + evergreen" design language
// (apps/web/src/app/globals.css). Email clients can't read CSS variables, so
// every colour is an inlined literal hex here.
//
// We deliberately avoid the `plugin()` API (addUtilities / addVariant): it
// relies on Tailwind v3 internals that changed in v4, and react-email v2
// bundles Tailwind v4. Type-scale and the mobile padding override are
// therefore applied as explicit Tailwind values / shared style objects rather
// than generated utilities.
// ---------------------------------------------------------------------------

const colors = {
  // Surfaces
  canvas: "#f5f6f8", // warm off-white canvas (--paper)
  bg: "#ffffff", // pure white card (--paper-raised)
  "bg-2": "#eceef1", // muted band surface (--kraft)
  // Ink
  fg: "#14171b", // near-black headings (--ink)
  "fg-2": "#4a525d", // mid grey body text (warmer, ≥4.5:1 on white)
  "fg-3": "#5e6875", // footer / meta (≥4.5:1 on paper)
  "fg-inverted": "#ffffff", // text on pine
  stroke: "#d9dde2", // hairline border (--hairline)
  // Evergreen accent
  brand: "#2f63ff", // pine (--pine)
  "brand-strong": "#1a4bf0", // pressed/hover (--pine-strong)
  sage: "#dce7ff", // lime wash (--sage)
  "sage-ink": "#172f7a", // text on lime wash (--sage-ink)
  rust: "#b91c1c", // destructive / withdrawal (--rust)
  clay: "#b45309", // warning (--clay)
} as const;

export const harlyTailwindConfig: TailwindConfig = {
  presets: [pixelBasedPreset],
  theme: {
    extend: {
      colors,
      // Diffuse "collage-card" style elevation, tinted toward the evergreen
      // accent so the card lifts off the paper canvas with brand warmth
      // rather than a flat grey cloud. Clients without box-shadow support
      // (Outlook Windows) degrade to a flat white card — acceptable.
      boxShadow: {
        "harly-card":
          "0px 76px 21px 0px rgba(47,99,255,0), 0px 49px 19px 0px rgba(47,99,255,0.01), 0px 27px 16px 0px rgba(47,99,255,0.05), 0px 12px 12px 0px rgba(47,99,255,0.09), 0px 3px 7px 0px rgba(20,23,27,0.10)",
      },
      fontFamily: {
        sans: ["Arial", "Helvetica", "sans-serif"],
        inter: ['Inter', "Arial", "sans-serif"],
      },
      // Display + body scale, in px (pixelBasedPreset already neutralises rem).
      // Matte uses a 48px display for the reset-password hero. Other templates
      // can use the smaller 32px scale when their content is more verbose.
      // Applied via arbitrary Tailwind values (text-[32px] leading-[1.2]
      // tracking-[-0.6px]) in templates — Tailwind v4 doesn't expose named
      // font-NN utilities from theme.extend.fontSize keys, so defining them
      // here would produce dead classes.
      maxWidth: {
        card: "640px",
      },
    },
  },
};
