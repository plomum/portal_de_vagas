#!/bin/sh
set -eu

# Next collects route metadata at build time. Use fixtures; real values are
# Worker runtime bindings and must never be supplied to the Next build.
export HARLY_WORKERS_BUILD=1
export NEXT_TELEMETRY_DISABLED=1
export HARLY_DISABLE_WEBPACK_BUILD_WORKER=1
export HARLY_URL=https://build.invalid
export DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
export BETTER_AUTH_SECRET=build-only-better-auth-secret-000000000000
export AI_ENCRYPTION_KEY=build-only-ai-encryption-key-0000000000000
export STORAGE_UPLOAD_SECRET=build-only-storage-secret-000000000000000
export CRON_SECRET=build-only-cron-secret-000000000000000000
export HARLY_SETUP_SECRET=build-only-setup-secret-0000000000000000
export HARLY_INITIAL_ADMIN_EMAIL=owner@example.com

opennextjs-cloudflare build "$@"
pdfjs_assets=.open-next/assets/_harly/pdfjs
mkdir -p "$pdfjs_assets"
cp node_modules/pdfjs-dist/build/pdf.min.mjs node_modules/pdfjs-dist/build/pdf.worker.min.mjs "$pdfjs_assets/"

locale_assets=.open-next/assets/_harly/locales
mkdir -p "$locale_assets"
cp messages/*.json "$locale_assets/"
cp src/lib/esign/native/fonts/NotoSans-Variable.ttf .open-next/assets/_harly/

# Additional modules upload unbundled (see wrangler.jsonc rules), so wrangler
# minify no longer touches them. Minify the two large handlers here: without
# this the upload sits ~200 KiB under the 64 MiB ceiling; with it, ~6 MB of
# headroom. Same identifier minification wrangler applied to the old bundle.
for handler in \
  .open-next/middleware/handler.mjs \
  .open-next/server-functions/default/apps/web/handler.mjs
do
  ../../node_modules/.bin/esbuild "$handler" --minify --log-level=error \
    --outfile="$handler.min"
  mv "$handler.min" "$handler"
done
