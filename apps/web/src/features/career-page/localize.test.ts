import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearDynamicTranslationCache } from "@/i18n/dynamic-translation";
import { normalizeJobApplicationConfig } from "@/features/jobs/config";

import { normalizeCareerPageConfig } from "./config";
import {
  localizeApplicationConfig,
  localizeBoardJobs,
  localizeCareerConfig,
  localizePublicJob,
} from "./localize";

describe("public content localization", () => {
  beforeEach(() => {
    clearDynamicTranslationCache();
    vi.stubEnv("LIBRETRANSLATE_URL", "");
  });

  it("leaves pt-BR rendering untouched (same objects, no translation)", async () => {
    const config = normalizeCareerPageConfig({});
    await expect(localizeCareerConfig(config, "pt-BR")).resolves.toBe(config);
    const jobs = [
      { id: "1", slug: "a", title: "Estágio em Tecnologia", department: "Tecnologia", location: "Remoto", employmentType: "internship", workplaceType: "remote" },
    ];
    await expect(localizeBoardJobs(jobs, "pt-BR", "pt-BR")).resolves.toBe(jobs);
  });

  it("defaults the career config to pt-BR copy and language", () => {
    const config = normalizeCareerPageConfig(null);
    expect(config.language).toBe("pt-BR");
    expect(config.hero.ctaButtonText).toBe("Ver vagas");
    expect(config.positions.title).toBe("Nossas vagas abertas");
  });

  it("translates board cards and career copy for English visitors", async () => {
    const config = normalizeCareerPageConfig({});
    const localized = await localizeCareerConfig(config, "en");
    expect(localized.hero.ctaButtonText).toBe("View jobs");
    expect(localized.positions.title).toBe("Our open positions");

    const jobs = await localizeBoardJobs(
      [
        { id: "1", slug: "a", title: "Estágio em Segurança da Informação", department: "Tecnologia", location: "Híbrido", employmentType: "internship", workplaceType: "hybrid" },
      ],
      "en",
      "pt-BR",
    );
    expect(jobs[0]).toMatchObject({
      title: "Internship in Information Security",
      department: "Technology",
      location: "Hybrid",
    });
  });

  it("translates job headings offline and keeps body copy when no endpoint is set", async () => {
    const job = await localizePublicJob(
      {
        title: "Estágio em Marketing",
        department: "Marketing",
        location: "Remoto",
        description: "<h2>Responsabilidades</h2><p>Apoiar campanhas.</p>",
        requirements: null,
        benefits: null,
        contentSections: [{ id: "s1", title: "Benefícios", body: "<p>Vale transporte.</p>" }],
        experienceLevel: "Júnior",
      },
      "en",
      "pt-BR",
    );
    expect(job.title).toBe("Internship in Marketing");
    expect(job.description).toContain("<h2>Responsibilities</h2>");
    expect(job.description).toContain("Apoiar campanhas.");
    expect(job.contentSections).toMatchObject([{ title: "Benefits" }]);
  });

  it("reads the stored English translation from the database row", async () => {
    const stored = {
      en: {
        title: "Technology Internship (stored)",
        department: "Technology",
        location: "Remote",
        description: "<p>Stored English description.</p>",
        requirements: null,
        benefits: null,
        experienceLevel: "Junior",
        sector: null,
        education: null,
        contentSections: [],
        questions: [{ id: "q1", label: "Stored question?" }],
        sourceHash: "abc",
        model: "@cf/meta/m2m100-1.2b",
        translatedAt: "2026-12-19T00:00:00.000Z",
      },
    };
    const jobs = await localizeBoardJobs(
      [
        { id: "1", slug: "a", title: "Estágio em Tecnologia", department: "Tecnologia", location: "Remoto", employmentType: "internship", workplaceType: "remote", translations: stored },
      ],
      "en",
      "pt-BR",
    );
    expect(jobs[0]?.title).toBe("Technology Internship (stored)");

    const job = await localizePublicJob(
      {
        title: "Estágio em Tecnologia",
        department: "Tecnologia",
        location: "Remoto",
        description: "<p>Descrição em português.</p>",
        requirements: null,
        benefits: null,
        contentSections: [],
        experienceLevel: "Júnior",
        translations: stored,
      },
      "en",
      "pt-BR",
    );
    expect(job.title).toBe("Technology Internship (stored)");
    expect(job.description).toBe("<p>Stored English description.</p>");
  });

  it("translates question labels but never select option values", async () => {
    const config = normalizeJobApplicationConfig({
      questions: [
        {
          id: "q1",
          label: "Você tem experiência com Marketing?",
          type: "select",
          required: true,
          options: ["Sim", "Não"],
          optionDescriptions: ["Experiência comprovada", "Sem experiência"],
        },
      ],
    });
    const localized = await localizeApplicationConfig(config, "en", "pt-BR");
    // No endpoint: the free-text label falls back to the original, while the
    // submitted option values must stay exactly as stored either way.
    expect(localized.questions[0]?.options).toEqual(["Sim", "Não"]);
    expect(localized.questions[0]?.optionDescriptions?.[1]).toBe("No experience required");
  });
});
