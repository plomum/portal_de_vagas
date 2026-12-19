import { notFound } from "next/navigation";

import { ApplyForm } from "@/features/applications/ApplyForm";
import { isSelfIdentificationEnabled, resolveNotices } from "@/features/compliance/config";
import { resolveSelfIdForm } from "@/features/compliance/self-id-form";
import { JobChrome } from "@/features/career-page/job/JobChrome";
import { normalizeJobApplicationConfig } from "@/features/jobs/config";
import { getPublicJobDetail } from "@/features/jobs/data";
import { resolveCaptchaSiteKey } from "@/lib/captcha";
import { isPortalEnabled } from "@/lib/portal-auth";
import { getLocale } from "@/i18n/server";
import { translateDynamicTexts } from "@/i18n/dynamic-translation";
import {
  localizeApplicationConfig,
  localizeCareerConfig,
  localizePublicJob,
} from "@/features/career-page/localize";
import {
  ensureJobEnglishTranslation,
  jobTranslations,
  storedEnglishTranslation,
} from "@/features/jobs/translation";

/**
 * The hosted application page. The workspace-scoped board route and the
 * site-root route render this same component, so the form, the consent notice
 * and the chrome cannot drift apart. `boardRoot` and `legalBasePath` are the
 * only things that differ between the two entry points.
 */
export async function PublicApplyPage({
  workspaceSlug,
  jobSlug,
  boardRoot,
  legalBasePath,
}: {
  workspaceSlug: string;
  jobSlug: string;
  boardRoot: string;
  legalBasePath?: string;
}) {
  const detail = await getPublicJobDetail({ workspaceSlug, jobSlug });
  if (!detail) notFound();
  const { workspace, compliance } = detail;
  const locale = await getLocale();
  const storedEn =
    locale === "en"
      ? await ensureJobEnglishTranslation(detail.job)
      : storedEnglishTranslation(jobTranslations(detail.job));
  const [config, job, applicationConfig, [consentCheckboxText]] = await Promise.all([
    localizeCareerConfig(detail.config, locale),
    localizePublicJob(detail.job, locale, detail.config.language, storedEn),
    localizeApplicationConfig(
      normalizeJobApplicationConfig(detail.job.applicationConfig),
      locale,
      detail.config.language,
      storedEn?.questions,
    ),
    translateDynamicTexts([workspace.consentCheckboxText ?? ""], "text", {
      targetLocale: locale,
      sourceLocale: detail.config.language,
    }),
  ]);
  const rawFormNotices = resolveNotices(compliance, applicationConfig.compliance, "form");
  const formNoticeTexts = await translateDynamicTexts(
    rawFormNotices.map((notice) => notice.text),
    "text",
    { targetLocale: locale, sourceLocale: detail.config.language },
  );
  const formNotices = rawFormNotices.map((notice, i) => ({
    ...notice,
    text: formNoticeTexts[i] ?? notice.text,
  }));
  const [captcha, portalEnabled] = await Promise.all([
    resolveCaptchaSiteKey(workspace.id),
    isPortalEnabled(),
  ]);

  return (
    <JobChrome
      config={config}
      workspace={workspace}
      job={job}
      boardRoot={boardRoot}
      activeTab="application"
      portalEnabled={portalEnabled}
    >
      <ApplyForm
        jobSlug={job.slug}
        workspaceSlug={workspace.slug}
        applicationConfig={applicationConfig}
        companyName={workspace.name}
        selfIdForm={
          isSelfIdentificationEnabled(compliance, applicationConfig.compliance)
            ? resolveSelfIdForm(compliance.selfIdentification, locale)
            : null
        }
        notices={formNotices}
        variant={
          config.template === "ashby"
            ? "ashby"
            : config.template === "join"
              ? "join"
              : config.template === "playful"
                ? "playful"
                : "default"
        }
        captchaProvider={captcha?.provider ?? null}
        captchaSiteKey={captcha?.siteKey ?? null}
        legalConfigured={workspace.legalConfigured}
        phoneCountry={job.jobLocationCountry ?? null}
        consentCheckboxText={workspace.consentCheckboxText ? consentCheckboxText : workspace.consentCheckboxText}
        legalPages={workspace.legalPages}
        legalBasePath={legalBasePath}
      />
    </JobChrome>
  );
}
