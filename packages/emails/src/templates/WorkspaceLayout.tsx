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
import type { SocialLink } from "./HarlyLayout";

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** A brand color that is safe to put in an inline style, or undefined. */
export function safeAccentColor(value?: string | null): string | undefined {
  const color = value?.trim();
  return color && HEX_COLOR.test(color) ? color : undefined;
}

type WorkspaceLayoutProps = {
  preview: string;
  locale?: string | null;
  companyName: string;
  companyLogoUrl?: string;
  accentColor?: string;
  socialLinks?: SocialLink[];
  /** When true, omit the "Powered by Plomum" footer credit. */
  hideBranding?: boolean;
  children: React.ReactNode;
};

/**
 * Layout for candidate-facing emails sent on behalf of a hiring company
 * (applications, interviews, offers, stage updates, rejections, withdrawals).
 * Structure mirrors the Resend "Matte" demo: a card lifted on the paper
 * canvas by a diffuse evergreen-tinted shadow, with an inner bordered
 * surface. Header shows the company logo (email-optimized PNG from
 * /api/logo/convert) or a typographic lockup with the company name. Footer
 * credits both the sender company and "Powered by Plomum".
 */
export function WorkspaceLayout({
  preview,
  locale,
  companyName,
  companyLogoUrl,
  accentColor,
  socialLinks,
  hideBranding,
  children,
}: WorkspaceLayoutProps) {
  const t = emailTranslator(locale);
  const accent = safeAccentColor(accentColor);
  void socialLinks; // canonical named Plomum links below; raw platform labels repeated "Website"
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
              <Section
                className="border-stroke rounded-[8px] border bg-bg"
                style={accent ? { borderTop: `4px solid ${accent}` } : undefined}
              >
                <Section style={{ background: "linear-gradient(90deg,#2f63ff,#22cce6,#12b076)", height: "4px", lineHeight: "4px", fontSize: "4px" }}>&nbsp;</Section>
                {/* Header — the Matte reference keeps the mark airy and unadorned. */}
                <Section className="mobile:px-6! px-10 pt-16">
                  <EmailLogo
                    logoUrl={companyLogoUrl}
                    name={companyName}
                    locale={locale}
                    variant="workspace"
                  />
                </Section>

                {/* Body */}
                <Section className="mobile:px-6! px-10 pt-8 pb-14 text-left">
                  {children}
                </Section>

                {/* Footer */}
                <Section className="border-stroke border-t px-10 py-8">
                  <Text className="text-[13px] leading-[1.5] tracking-[-0.039px] font-inter text-fg-3 m-0">
                    {hideBranding ? (
                      t("common.sentBy", { name: companyName })
                    ) : (
                      <>
                        {t("common.sentBy", { name: companyName })} · {poweredByPlomumInline(locale)}
                      </>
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
