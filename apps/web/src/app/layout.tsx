import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";

import Script from "next/script";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CookiePanel } from "@/components/CookieConsentBanner";
import { getHarlyPublicOrigin } from "@/lib/public-origin";
import { themeBootstrapScript } from "@/lib/theme-bootstrap";

import "./globals.css";

// Plomum (manual v2.1): Geist e a familia de interface e texto; Geist Mono
// para numeros, dados e rotulos tecnicos. Pesos 400/500/600; 700 so em
// numeros de destaque. Self-hosted pelo pacote geist, sem Google Fonts.

export const dynamic = "force-dynamic";

// Browser chrome follows the device scheme until a stored preference overrides
// it (the bootstrap script rewrites these metas). Colors are --warm-paper.
export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#14171b" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(getHarlyPublicOrigin()),
    title: "Plomum People",
    // No default description: one host serves the career site and the staff
    // app, so a product description here would become the search snippet of
    // any public page that does not set its own. Career pages describe the
    // hiring company (features/career-page/seo.ts); staff pages are noindex.
    icons: {
      shortcut: "/favicon.ico",
      apple: "/apple-icon.png",
      icon: [
        { url: "/plomum/icon_dark.svg", media: "(prefers-color-scheme: light)" },
        { url: "/plomum/icon_light.svg", media: "(prefers-color-scheme: dark)" },
      ],
    },
    // iOS Safari otherwise rewrites phone numbers, dates and addresses into
    // links before hydration, which breaks it (seen on candidate pages).
    formatDetection: { telephone: false, date: false, address: false, email: false },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
      data-scroll-behavior="smooth"
    >
      <head>
        {/* Applies the stored theme before first paint; see lib/theme-bootstrap.ts. */}
        <Script
          id="theme-bootstrap"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: themeBootstrapScript() }}
        />
        <link rel="preconnect" href="https://lh3.googleusercontent.com" />
        <link rel="dns-prefetch" href="https://lh3.googleusercontent.com" />
      </head>
      <body className="min-h-full">
        <NextIntlClientProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <TooltipProvider delayDuration={200}>
              <ConfirmProvider>{children}</ConfirmProvider>
            </TooltipProvider>
            <Toaster position="bottom-center" closeButton />
            <CookiePanel />
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
