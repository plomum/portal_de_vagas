import type { getPublicJobDetail } from "@/features/jobs/data";

import { canonicalBoardLinks, jobPostingJsonLd, serializeJsonLd } from "../seo";
import { JobChrome } from "./JobChrome";
import { JobOverviewBody } from "./JobOverviewBody";
import { effectiveRounded } from "../theme";
import { resolveNotices } from "@/features/compliance/config";
import { normalizeJobApplicationConfig } from "@/features/jobs/config";
import { getLocale } from "@/i18n/server";
import { translateDynamicTexts } from "@/i18n/dynamic-translation";
import { localizeCareerConfig, localizePublicJob } from "../localize";

type PublicJobDetail = NonNullable<Awaited<ReturnType<typeof getPublicJobDetail>>>;

/**
 * The public job overview, shared by the root site (`/jobs/[slug]`) and the
 * workspace board (`/board/[workspaceSlug]/jobs/[jobSlug]`) so both emit the
 * same markup and the same JobPosting structured data.
 */
export async function PublicJobOverview({
  detail,
  boardRoot,
  portalEnabled,
}: {
  detail: PublicJobDetail;
  boardRoot: string;
  portalEnabled: boolean;
}) {
  const { workspace, compliance } = detail;
  const locale = await getLocale();
  const [config, job] = await Promise.all([
    localizeCareerConfig(detail.config, locale),
    localizePublicJob(detail.job, locale, detail.config.language),
  ]);
  const rawNotices = resolveNotices(
    compliance,
    normalizeJobApplicationConfig(detail.job.applicationConfig).compliance,
    "job",
  );
  const noticeTexts = await translateDynamicTexts(
    rawNotices.map((notice) => notice.text),
    "text",
    { targetLocale: locale, sourceLocale: detail.config.language },
  );
  const notices = rawNotices.map((notice, i) => ({ ...notice, text: noticeTexts[i] ?? notice.text }));
  const jsonLd = config.seo.indexable
    ? jobPostingJsonLd(workspace, job, (await canonicalBoardLinks(workspace.slug)).jobUrl(job.slug), locale)
    : null;

  return (
    <>
      {jsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
        />
      ) : null}
      <JobChrome
        config={config}
        workspace={workspace}
        job={job}
        boardRoot={boardRoot}
        activeTab="overview"
        portalEnabled={portalEnabled}
      >
        <JobOverviewBody
          job={job}
          process={config.process}
          accent={config.theme.accent ?? workspace.primaryColor ?? undefined}
          rounded={effectiveRounded(config)}
          notices={notices}
        />
      </JobChrome>
    </>
  );
}
