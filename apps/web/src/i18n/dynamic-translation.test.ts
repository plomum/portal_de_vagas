import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearDynamicTranslationCache,
  glossaryTranslate,
  offlineTranslateBody,
  offlineTranslateShort,
  translateDynamicTexts,
} from "./dynamic-translation";

describe("dynamic translation glossary", () => {
  it("translates structured values case/accent-insensitively", () => {
    expect(glossaryTranslate("Tecnologia")).toBe("Technology");
    expect(glossaryTranslate("segurança da informação")).toBe("Information Security");
    expect(glossaryTranslate("Remoto")).toBe("Remote");
    expect(glossaryTranslate("Belo Horizonte")).toBeNull();
  });

  it("translates common job-title patterns offline", () => {
    expect(offlineTranslateShort("Estágio em Tecnologia")).toBe("Internship in Technology");
    expect(offlineTranslateShort("Analista de Marketing")).toBe("Analyst, Marketing");
    expect(offlineTranslateShort("Pessoa Desenvolvedora Sênior")).toBe("Software Developer Senior");
    expect(offlineTranslateShort("Platform Engineer")).toBe("Platform Engineer");
  });

  it("only replaces known headings inside HTML bodies", () => {
    const html = "<h2>Responsabilidades</h2><p>Você vai construir produtos.</p><h2>Benefícios</h2>";
    expect(offlineTranslateBody(html, "html")).toBe(
      "<h2>Responsibilities</h2><p>Você vai construir produtos.</p><h2>Benefits</h2>",
    );
  });
});

describe("translateDynamicTexts", () => {
  beforeEach(() => {
    clearDynamicTranslationCache();
    vi.unstubAllEnvs();
  });

  it("is a no-op for pt-BR visitors and English-authored content", async () => {
    const fetchImpl = vi.fn();
    await expect(
      translateDynamicTexts(["Tecnologia"], "text", { targetLocale: "pt-BR", fetchImpl }),
    ).resolves.toEqual(["Tecnologia"]);
    await expect(
      translateDynamicTexts(["Technology"], "text", {
        targetLocale: "en",
        sourceLocale: "en",
        fetchImpl,
      }),
    ).resolves.toEqual(["Technology"]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("uses the glossary without any endpoint configured", async () => {
    await expect(
      translateDynamicTexts(["Comercial", "Estágio em Design", "Belo Horizonte"], "text", {
        targetLocale: "en",
        endpoint: null,
      }),
    ).resolves.toEqual(["Sales", "Internship in Design", "Belo Horizonte"]);
  });

  it("machine-translates free text through a LibreTranslate endpoint and caches it", async () => {
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe("https://translate.example.test/translate");
      const body = JSON.parse(String(init.body)) as { q: string[]; source: string; target: string; format: string };
      expect(body).toMatchObject({ source: "pt", target: "en", format: "html" });
      return new Response(
        JSON.stringify({ translatedText: body.q.map(() => "<p>You will build products.</p>") }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    const options = {
      targetLocale: "en",
      endpoint: "https://translate.example.test",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    };
    const text = "<p>Você vai construir produtos.</p>";
    await expect(translateDynamicTexts([text], "html", options)).resolves.toEqual([
      "<p>You will build products.</p>",
    ]);
    // Second call is served from cache: no extra request to the endpoint.
    await expect(translateDynamicTexts([text], "html", options)).resolves.toEqual([
      "<p>You will build products.</p>",
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("falls back to the original text when the endpoint fails", async () => {
    const fetchImpl = vi.fn(async () => new Response("down", { status: 503 }));
    await expect(
      translateDynamicTexts(["<p>Texto livre da vaga.</p>"], "html", {
        targetLocale: "en",
        endpoint: "https://translate.example.test/translate",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).resolves.toEqual(["<p>Texto livre da vaga.</p>"]);
  });

  it("ignores a malformed endpoint instead of calling it", async () => {
    const fetchImpl = vi.fn();
    await expect(
      translateDynamicTexts(["Marketing"], "text", {
        targetLocale: "en",
        endpoint: "not a url",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).resolves.toEqual(["Marketing"]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
