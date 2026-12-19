import { describe, expect, it, vi } from "vitest";

import {
  ensureJobEnglishTranslation,
  freshEnglishTranslation,
  jobTranslationSourceHash,
  splitForTranslation,
  storedEnglishTranslation,
  translateHtml,
  translateJobToEnglish,
  type WorkersAiRunner,
} from "./translation";

const DICTIONARY: Record<string, string> = {
  "Estágio em Tecnologia": "Internship in Technology",
  Tecnologia: "Technology",
  Remoto: "Remote",
  "Você vai construir produtos.": "You will build products.",
  Responsabilidades: "Responsibilities",
  "Apoiar campanhas.": "Support campaigns.",
  "Você tem experiência?": "Do you have experience?",
  Júnior: "Junior",
};

function fakeRunner(): WorkersAiRunner {
  return vi.fn(async (model, input) => {
    expect(model).toBe("@cf/meta/m2m100-1.2b");
    expect(input.source_lang).toBe("portuguese");
    expect(input.target_lang).toBe("english");
    return { translated_text: DICTIONARY[input.text] ?? `EN:${input.text}` };
  });
}

function jobFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "job-1",
    title: "Estágio em Tecnologia",
    department: "Tecnologia",
    location: "Remoto",
    description: "<h2>Responsabilidades</h2><p>Você vai construir produtos.</p>",
    requirements: null,
    benefits: null,
    experienceLevel: "Júnior",
    sector: null,
    education: null,
    contentSections: [{ id: "s1", title: "Responsabilidades", body: "<p>Apoiar campanhas.</p>" }],
    applicationConfig: {
      questions: [
        { id: "q1", label: "Você tem experiência?", type: "select", required: true, options: ["Sim", "Não"] },
      ],
    },
    boardConfig: {},
    ...overrides,
  } as never;
}

describe("job English translation (Workers AI m2m100)", () => {
  it("translates every public field, preserving HTML markup", async () => {
    const translation = await translateJobToEnglish(jobFixture(), fakeRunner());
    expect(translation.title).toBe("Internship in Technology");
    expect(translation.department).toBe("Technology");
    expect(translation.location).toBe("Remote");
    expect(translation.description).toBe(
      "<h2>Responsibilities</h2><p>You will build products.</p>",
    );
    expect(translation.contentSections).toEqual([
      { id: "s1", title: "Responsibilities", body: "<p>Support campaigns.</p>" },
    ]);
    expect(translation.questions).toEqual([
      { id: "q1", label: "Do you have experience?" },
    ]);
    expect(translation.model).toBe("@cf/meta/m2m100-1.2b");
    expect(translation.sourceHash).toHaveLength(64);
  });

  it("keeps tags and attributes untouched in HTML", async () => {
    const run = fakeRunner();
    await expect(
      translateHtml(run, '<p class="x">Você vai construir produtos.</p>'),
    ).resolves.toBe('<p class="x">You will build products.</p>');
  });

  it("splits long text on sentence boundaries", () => {
    const text = `${"Frase de teste. ".repeat(80)}Fim.`;
    const chunks = splitForTranslation(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("")).toBe(text);
    expect(chunks.every((chunk) => chunk.length <= 700)).toBe(true);
  });

  it("detects stale stored translations by source hash", async () => {
    const job = jobFixture();
    const translation = await translateJobToEnglish(job, fakeRunner());
    const stored = jobFixture({ boardConfig: { __translations: { en: translation } } });
    await expect(freshEnglishTranslation(stored)).resolves.toMatchObject({
      title: "Internship in Technology",
    });
    const edited = jobFixture({
      title: "Estágio em Marketing",
      boardConfig: { __translations: { en: translation } },
    });
    await expect(freshEnglishTranslation(edited)).resolves.toBeNull();
    expect(await jobTranslationSourceHash(edited)).not.toBe(translation.sourceHash);
  });

  it("parses stored translations defensively", () => {
    expect(storedEnglishTranslation(null)).toBeNull();
    expect(storedEnglishTranslation({})).toBeNull();
    expect(storedEnglishTranslation({ en: { title: 42 } })).toBeNull();
  });

  it("ensure is a no-op without the AI binding (portal falls back to pt-BR)", async () => {
    await expect(ensureJobEnglishTranslation(jobFixture(), null)).resolves.toBeNull();
  });

  it("ensure never throws when Workers AI fails", async () => {
    const failing: WorkersAiRunner = async () => {
      throw new Error("neurons exhausted");
    };
    await expect(ensureJobEnglishTranslation(jobFixture(), failing)).resolves.toBeNull();
  });
});
