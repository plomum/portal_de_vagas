import {
  Body,
  Container,
  Head,
  Html,
  Preview,
  Section,
  Tailwind,
  Text,
} from "react-email";

import { emailTranslator, resolveEmailLocale } from "../i18n";
import { harlyTailwindConfig } from "./theme";
import { HarlyFonts } from "./HarlyFonts";
import { EmailFooterLinks, EmailLogo, poweredByPlomumInline } from "./EmailLogo";

export type SocialLink = {
  platform: string;
  url: string;
};

export type WorkspaceEmailBranding = {
  name: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  websiteUrl?: string | null;
  socialLinks?: SocialLink[];
  /** When true, omit the "Powered by Plomum" footer credit for this workspace. */
  hideBranding?: boolean;
};

type HarlyLayoutProps = {
  preview: string;
  children: React.ReactNode;
  branding?: WorkspaceEmailBranding;
  bodyClassName?: string;
  locale?: string | null;
};

/**
 * Layout for product-originated emails (welcome, verify, reset, magic link,
 * workspace invitation, recruiter notifications). Structure mirrors the
 * Resend "Matte" demo: a card lifted on the paper canvas by a diffuse
 * evergreen-tinted shadow, with an inner bordered surface. Header shows the
 * workspace logo when branded, otherwise the Plomum product wordmark. Footer
 * is always "Powered by Plomum" because these originate from the product.
 */
export function HarlyLayout({
  preview,
  children,
  branding,
  locale,
  bodyClassName = "mobile:px-6! px-10 pt-8 pb-14",
}: HarlyLayoutProps) {
  const t = emailTranslator(locale);
  const workspaceName =
    branding?.name && branding.name !== "Plomum" ? branding.name : "Plomum";
  const hasBrandedLogo = Boolean(branding?.logoUrl);

  return (
    <Tailwind config={harlyTailwindConfig}>
      <Html lang={resolveEmailLocale(locale)}>
        <Head>
          <HarlyFonts />
        </Head>
        <Preview>{preview}</Preview>
        <Body className="bg-canvas font-inter text-[14px] leading-[1.5] text-fg m-0 p-0">
          <Container className="mx-auto max-w-card px-4 pt-16 pb-6">
            <Section className="shadow-harly-card rounded-[8px]">
              <Section className="border-stroke rounded-[8px] border bg-bg">
                <Section style={{ background: "linear-gradient(90deg,#2f63ff,#22cce6,#12b076)", height: "4px", lineHeight: "4px", fontSize: "4px" }}>&nbsp;</Section>
                {/* Header — the Matte reference keeps the mark airy and unadorned. */}
                <Section className="mobile:px-6! px-10 pt-16">
                  <EmailLogo
                    logoUrl={hasBrandedLogo ? branding?.logoUrl : undefined}
                    name={workspaceName}
                    locale={locale}
                    variant={hasBrandedLogo ? "workspace" : "harly"}
                  />
                </Section>

                {/* Body */}
                <Section className={`${bodyClassName} text-left`}>
                  {children}
                </Section>

                {/* Footer */}
                <Section className="border-stroke border-t px-10 py-8">
                  <Text className="text-[13px] leading-[1.5] tracking-[-0.039px] font-inter text-fg-3 m-0">
                    {workspaceName !== "Plomum" ? (
                      branding?.hideBranding ? (
                        t("common.sentBy", { name: workspaceName })
                      ) : (
                        <>
                          {t("common.sentBy", { name: workspaceName })} · {poweredByPlomumInline(locale)}
                        </>
                      )
                    ) : (
                      poweredByPlomumInline(locale)
                    )}
                  </Text>
                  <EmailFooterLinks locale={locale} />
                </Section>
              </Section>
            </Section>
          </Container>
        </Body>
      </Html>
    </Tailwind>
  );
}
