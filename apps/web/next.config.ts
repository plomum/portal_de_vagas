import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { readFileSync } from "node:fs";
import path from "node:path";

// The product version is the monorepo root package.json version (bumped on
// every release), inlined at build time so client UI can show it.
const harlyVersion = (
  JSON.parse(
    readFileSync(path.join(process.cwd(), "../../package.json"), "utf8"),
  ) as { version?: string }
).version;

// Content-Security-Policy, rolled out in two parts.
//
// Enforced baseline: only directives that cannot break a page. `form-action`
// is deliberately absent: the OAuth consent form posts to our own endpoint,
// which then redirects to the client's registered redirect URI (any host, or a
// custom scheme), and Chromium applies `form-action` to that redirect too.
// `frame-ancestors 'self'` matches the existing X-Frame-Options: SAMEORIGIN, so
// career pages stay embeddable by customers only through the widget script
// (/embed/widget.js is loaded with <script>, which frame-ancestors never
// affects), not through an iframe.
//
// Report-Only: the stricter script/frame policy. Next.js inlines bootstrap
// scripts and our theme bootstrap is inline, so a nonce-based `script-src`
// would need per-request nonces from proxy.ts and fully dynamic rendering.
// Until then this only restricts script sources and frame targets to known
// origins; violations show in the browser console without breaking anything.
const isProd = process.env.NODE_ENV === "production";
const embedHosts =
  "https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com";
// CAPTCHA widgets load their script and challenge frame from the vendor.
const captchaScriptHosts =
  "https://challenges.cloudflare.com https://www.google.com https://www.gstatic.com https://js.hcaptcha.com https://*.hcaptcha.com";
const captchaFrameHosts =
  "https://challenges.cloudflare.com https://www.google.com https://*.hcaptcha.com";
// Enforced policy. `script-src` keeps 'unsafe-inline' (Next.js bootstrap and
// the theme script are inline; a nonce policy needs per-request nonces from
// proxy.ts), but every other source is pinned: no foreign scripts, objects,
// frames or workers, and images/media/connect limited to https (candidate
// avatars, presigned uploads to object storage). `form-action` stays absent
// for the OAuth redirect reason above.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} ${captchaScriptHosts}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss:",
  "media-src 'self' blob: https:",
  `frame-src 'self' blob: ${embedHosts} ${captchaFrameHosts}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join("; ");
const contentSecurityPolicyReportOnly = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} ${captchaScriptHosts}`,
  `frame-src 'self' blob: ${embedHosts} ${captchaFrameHosts}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join("; ");
const workersBuild = process.env.HARLY_WORKERS_BUILD === "1";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_HARLY_VERSION: harlyVersion ?? "",
    HARLY_WORKERS_RUNTIME: workersBuild ? "1" : "0",
  },
  output: "standalone",
  productionBrowserSourceMaps: false,
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  outputFileTracingExcludes: {
    "/*": ["src/lib/ai/surfaces/*.ts"],
  },
  outputFileTracingIncludes: {
    "/api/pdfjs/*": [
      "./node_modules/pdfjs-dist/build/pdf.min.mjs",
      "./node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
    ],
    // Native signing embeds this font in offer letters and signed PDFs; it is
    // read from disk at runtime (src/lib/esign/native/unicode-font-node.ts).
    "/*": ["./src/lib/esign/native/fonts/NotoSans-Variable.ttf"],
  },
  // These controls make the standalone production build deterministic and
  // memory-aware. Turbopack does not need them during `next dev`, and keeping
  // them out of development avoids reserving build workers on small machines.
  experimental:
    process.env.NODE_ENV === "production"
      ? {
          cpus: 2,
          memoryBasedWorkersCount: false,
          parallelServerBuildTraces: false,
          parallelServerCompiles: false,
          // Some constrained runners can leave the isolated worker waiting
          // indefinitely. CI keeps the faster worker by default, while this
          // escape hatch makes the build recoverable for those environments.
          webpackBuildWorker:
            process.env.HARLY_DISABLE_WEBPACK_BUILD_WORKER !== "1",
          webpackMemoryOptimizations: true,
        }
      : {
          // Keep development predictable across machines. Turbopack's
          // persistent cache can otherwise grow to several GB under .next/dev.
          turbopackFileSystemCacheForDev: false,
        },
  // Dev only: lets another device on the LAN load dev assets and HMR
  // (hosts from `HARLY_DEV_ORIGINS`, the same list the auth origin check uses).
  allowedDevOrigins: (process.env.HARLY_DEV_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/^https?:\/\//, "").replace(/:\d+$/, ""))
    .filter(Boolean),
  typedRoutes: true,
  ...(workersBuild && { images: { unoptimized: true } }),
  transpilePackages: [
    "@harly/db",
    "@harly/auth",
    "@harly/storage",
    "@harly/emails",
    "@harly/api",
    "@harly/config",
  ],
  serverExternalPackages: [
    "postgres", "unpdf",
    ...(workersBuild ? ["@pdf-lib/fontkit", "pdf-lib", "imapflow", "mailparser", "nodemailer", "mammoth"] : []),
  ],
  ...(workersBuild && {
    // Check types in a separate process so Webpack can release its heap first.
    typescript: { ignoreBuildErrors: true },
    webpack(config, { isServer, webpack }) {
      if (isServer) {
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(
          /code-highlight-client$/,
          path.join(process.cwd(), "cloudflare/shiki-server.ts"),
        ));
        // Both spellings: relative imports inside src/i18n and the "@/"
        // alias used elsewhere. Missing the alias bundled every locale
        // catalog into the Worker script instead of serving them as assets.
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(
          /^(?:\.\/catalogs|@\/i18n\/catalogs)$/,
          path.join(process.cwd(), "src/i18n/catalogs-workers.ts"),
        ));
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(
          /(?:image-processor-node|unicode-font-node)$/,
          path.join(process.cwd(), "src/lib/image-processor-workers.ts"),
        ));
        // sharp cannot load in Workers (native libvips; its ESM entry
        // calls createRequire(import.meta.url), undefined in additional
        // modules) and crashed every page via the handler. Image work
        // uses the HARLY_IMAGES binding; resume-photo extraction is
        // best-effort and returns null on Workers.
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(
          /^sharp$/,
          path.join(process.cwd(), "cloudflare/sharp-stub.ts"),
        ));
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(
          /resume\/extract-photo$/,
          path.join(process.cwd(), "src/lib/resume/extract-photo-workers.ts"),
        ));
        // Plomum People bundle prune (Worker 64 MiB limit): the AI model
        // snapshot (755 KiB) is only an offline fallback; Workers fetch the
        // live catalog from models.dev, so ship an empty snapshot stub.
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(
          /models-snapshot\.json$/,
          path.join(process.cwd(), "cloudflare/models-snapshot-stub.json"),
        ));
        // Email catalogs: portal operates in pt-BR + en; other locales fall
        // back to English instead of bundling four extra catalogs.
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(
          /packages\/emails\/messages\/(?:es|de|fr|nl-NL)\.json$/,
          path.join(process.cwd(), "../../packages/emails/messages/en.json"),
        ));
      }
      return config;
    },
  }),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
          {
            key: "Content-Security-Policy-Report-Only",
            value: contentSecurityPolicyReportOnly,
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          ...(process.env.NODE_ENV === "production"
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=31536000; includeSubDomains",
                },
              ]
            : []),
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
export default withNextIntl(nextConfig);
