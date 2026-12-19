import {
  isEmailLocale,
  supportedEmailLocales,
} from "@harly/config/email-locale";

export const locales = supportedEmailLocales;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

/**
 * Public candidate portal (career board, job, apply, legal): jobs are
 * authored in pt-BR first, so pt-BR is the default public locale — never
 * English — and English is the one explicit alternative a visitor can pick.
 * Dynamic pt-BR content is auto-translated for English visitors (see
 * dynamic-translation.ts); UI chrome comes from the message catalogs.
 */
export const publicLocales = ["pt-BR", "en"] as const;
export type PublicLocale = (typeof publicLocales)[number];
export const publicDefaultLocale: PublicLocale = "pt-BR";

/** Public locale from the visitor's saved preference: English only when chosen. */
export function resolvePublicLocale(preference: string | null | undefined): PublicLocale {
  return preference === "en" ? "en" : publicDefaultLocale;
}

export function isLocale(value: string): value is Locale {
  return isEmailLocale(value);
}

/** Each language's name in that language, for language pickers. */
export const localeNativeNames: Record<Locale, string> = {
  en: "English",
  es: "Español",
  "pt-BR": "Português (Brasil)",
  de: "Deutsch",
  fr: "Français",
  "nl-NL": "Nederlands",
};
