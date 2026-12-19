import { isDemoMode } from "@harly/config";
import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";

import { careerSiteLocaleForPath } from "@/features/career-page/site-locale";
import { REQUEST_PATHNAME_HEADER } from "@/lib/proxy-routes";

import { defaultLocale, isLocale, resolvePublicLocale, type Locale } from "./config";
import { messagesFor } from "./catalogs";
import { negotiateLocale } from "./negotiate";

export default getRequestConfig(async () => {
  const requestHeaders = await headers();
  // A public career page (board, job, apply and legal pages) renders in
  // pt-BR by default — jobs are authored in pt-BR first — or in English when
  // the visitor explicitly picked it: chrome, labels, validation,
  // <html lang> and the cookie banner included. Dynamic content follows the
  // same locale via career-page/localize.ts.
  const careerLocale = await careerSiteLocaleForPath(requestHeaders.get(REQUEST_PATHNAME_HEADER));
  const preference = (await cookies()).get("harly_locale")?.value;
  if (careerLocale) {
    // Public candidate portal: pt-BR by default, English when chosen. Only these two.
    const locale: Locale = resolvePublicLocale(preference);
    return { locale, messages: messagesFor(locale) };
  }

  // Saved cookie first; otherwise the browser's Accept-Language; otherwise English.
  // The public demo ignores Accept-Language so every visitor starts in English
  // until they pick a language explicitly.
  const locale: Locale =
    preference && isLocale(preference)
      ? preference
      : isDemoMode()
        ? defaultLocale
        : negotiateLocale(requestHeaders.get("accept-language"));
  return { locale, messages: messagesFor(locale) };
});
