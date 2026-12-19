import { getCloudflareContext } from "@opennextjs/cloudflare";
import en from "../../messages/en.json";
import { locales, type Locale } from "./config";
import { mergeMessages } from "./messages";

function loadedCatalogs(): Record<Locale, typeof en> | null {
  // Next prerenders a few public pages under Node during the Worker build.
  if (!("Cloudflare" in globalThis)) return null;
  const { HARLY_CATALOGS } = getCloudflareContext().env as unknown as {
    HARLY_CATALOGS: Record<Locale, typeof en>;
  };
  return HARLY_CATALOGS;
}

/**
 * Raw catalog per language, mirroring `catalogs` in catalogs.ts. On Workers
 * the catalogs ship as static assets and are injected per request as
 * HARLY_CATALOGS (see cloudflare/worker.js), so they must not be bundled
 * into the Worker script. During the Node prerender only English is
 * available, matching messagesFor below.
 */
export const catalogs: Record<Locale, typeof en> = new Proxy(
  {} as Record<Locale, typeof en>,
  {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      const loaded = loadedCatalogs();
      if (!loaded) return en;
      return loaded[prop as Locale] ?? loaded.en;
    },
    has(_target, prop) {
      return typeof prop === "string" && (locales as readonly string[]).includes(prop);
    },
    ownKeys() {
      return [...locales];
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop !== "string" || !(locales as readonly string[]).includes(prop)) {
        return undefined;
      }
      return { enumerable: true, configurable: true, value: catalogs[prop as Locale] };
    },
  },
);

export function messagesFor(locale: Locale) {
  const loaded = loadedCatalogs();
  if (!loaded) return en;
  return mergeMessages(loaded.en, loaded[locale]);
}
