#!/bin/sh
set -eu

sh cloudflare/check-package.sh "$@"
exec wrangler deploy --no-upload-source-maps "$@"
