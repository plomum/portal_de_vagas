import type { WorkspaceBoardBranding } from "@/features/workspaces/board";

import type { CareerPageConfig } from "./config";
import type { Job } from "./types";
import { CareerPageRender } from "./CareerPageRender";
import { getLocale } from "@/i18n/server";
import { translateDynamicTexts } from "@/i18n/dynamic-translation";
import { localizeBoardJobs, localizeCareerConfig } from "./localize";

/**
 * The public careers surface. Used by both the workspace homepage (`/`) and the
 * slugged board (`/board/[slug]`). Always renders the career-page template; an
 * unconfigured workspace (`template === ""`) falls back to the Minimal template
 * inside {@link CareerPageRender}, so a fresh self-host deployment shows a real
 * career page instead of a bare board.
 */
export async function PublicCareerPage({
  workspace,
  jobs,
  config,
  boardRoot,
  portalEnabled,
}: {
  workspace: WorkspaceBoardBranding & { id: string };
  jobs: Job[];
  config: CareerPageConfig;
  boardRoot: string;
  portalEnabled?: boolean;
}) {
  const locale = await getLocale();
  const [localizedConfig, localizedJobs, [tagline, description]] = await Promise.all([
    localizeCareerConfig(config, locale),
    localizeBoardJobs(jobs, locale, config.language),
    translateDynamicTexts([workspace.tagline ?? "", workspace.description ?? ""], "text", {
      targetLocale: locale,
      sourceLocale: config.language,
    }),
  ]);
  return (
    <CareerPageRender
      workspace={{
        ...workspace,
        tagline: workspace.tagline ? tagline : workspace.tagline,
        description: workspace.description ? description : workspace.description,
      }}
      jobs={localizedJobs}
      config={localizedConfig}
      boardRoot={boardRoot}
      portalEnabled={portalEnabled}
    />
  );
}
