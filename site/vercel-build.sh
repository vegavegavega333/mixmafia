#!/usr/bin/env bash
# Build del sito su Vercel: pagine statiche + web player (app con licenza attiva).
set -euo pipefail
API="${MM_API:-https://tvqrqhqhebqvltjiulwx.supabase.co/functions/v1/api}"
SITE="${MM_SITE:-https://mixmafia.vercel.app}"
rm -rf out && mkdir -p out/player
cp -r site/public/. out/
cp app/src/avatars.js out/avatars.js   # avatar pronti del profilo DJ: gli stessi dell'app
cp app/src/link.js out/link.js   # collegamento condiviso: telecomando (/t) e app
cp app/src/vote-ui.js out/vote-ui.js   # cuore e pollice giù: gli stessi dell'app
node app/build.js --api="$API" --site="$SITE"
cp app/dist/index.html out/player/index.html
cp app/dist/voice-net.js out/player/voice-net.js   # rete per separare la voce, caricata solo quando serve
cp app/dist/parts-net.js out/player/parts-net.js   # rete per le parti del brano, idem
# web player installabile come app (PWA): manifest, icona, service worker
PWA='<link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#0b0b0f"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><script src="/pwa.js" defer></script>'
python3 - "$PWA" <<'PY' || node -e 'const f="out/player/index.html",fs=require("fs");fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace("</head>",process.argv[1]+"</head>"))' "$PWA"
import sys; f='out/player/index.html'; s=open(f,encoding='utf-8').read(); open(f,'w',encoding='utf-8').write(s.replace('</head>', sys.argv[1]+'</head>',1))
PY
node site/tools/versiona.mjs out   # indirizzi con impronta: il browser tiene i file e non li richiede a ogni visita
node site/tools/csp.mjs out         # per ultimo: script estranei bloccati in ogni pagina
grep -q 'manifest.webmanifest' out/player/index.html
grep -q 'Content-Security-Policy' out/player/index.html
echo "Sito pronto in out/ (player incluso)"
