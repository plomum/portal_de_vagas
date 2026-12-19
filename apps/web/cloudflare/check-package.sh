#!/bin/sh
set -eu

report="$(mktemp)"
outdir="$(mktemp -d)"
trap 'rm -rf "$report" "$outdir"' EXIT
if ! NO_COLOR=1 wrangler deploy --dry-run --outdir "$outdir" "$@" >"$report"; then
  cat "$report"
  exit 1
fi
cat "$report"

if ! awk '
  /^Total Upload: / && $4 == "KiB" && $3 ~ /^[0-9]+(\.[0-9]+)?$/ {
    count++
    if ($3 > 65536) too_large = 1
  }
  END {
    if (count != 1) {
      print "Could not verify the uncompressed Worker upload size." > "/dev/stderr"
      exit 1
    }
    if (too_large) {
      print "The Worker exceeds Cloudflare’s 64 MiB uncompressed limit." > "/dev/stderr"
      exit 1
    }
  }
' "$report"; then
  exit 1
fi

# Startup guard (error 10021): the entry module is parsed in the 1s global
# scope budget, so it must stay small. The OpenNext handler ships as an
# additional module and loads on first request. If this check trips, the
# rules in wrangler.jsonc stopped externalizing and the deploy would be
# rejected by Cloudflare after a full build.
entry_bytes="$(wc -c <"$outdir/worker.js")"
if [ "$entry_bytes" -gt 2097152 ]; then
  echo "Entry module is $entry_bytes bytes; the OpenNext handler was bundled" >&2
  echo "into the startup script again (see rules in wrangler.jsonc)." >&2
  exit 1
fi
handler_module="$outdir/.open-next/server-functions/default/apps/web/handler.mjs"
if [ ! -f "$handler_module" ]; then
  echo "Additional handler module missing from the upload: $handler_module" >&2
  exit 1
fi
echo "Entry module: $entry_bytes bytes (handler ships as additional module)."
