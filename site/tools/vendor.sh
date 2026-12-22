#!/usr/bin/env bash
# Rifà site/public/vendor/supabase.js. Uso: bash site/tools/vendor.sh 2.121.0
set -euo pipefail
V="${1:?versione di @supabase/supabase-js}"; OUT="$(cd "$(dirname "$0")/.." && pwd)/public/vendor/supabase.js"
T="$(mktemp -d)"; cd "$T"; npm init -y >/dev/null; npm i "@supabase/supabase-js@$V" esbuild >/dev/null
echo 'export { createClient } from "@supabase/supabase-js";' > e.js
npx esbuild e.js --bundle --format=esm --minify --target=es2022 --outfile=o.js
{ echo "/*! @supabase/supabase-js $V, MIT. File unico servito dal sito: niente attesa di un altro server. Si rifà con site/tools/vendor.sh */"; cat o.js; } > "$OUT"
