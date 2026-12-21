#!/usr/bin/env bash
# Compila tools/voice-net.c in WebAssembly e lo mette, con i pesi già impacchettati, in net/voice-net.js.
# Uso: tools/build-net.sh pesi.bin   (pesi.bin viene da tools/pack-net.py)
set -euo pipefail
cd "$(dirname "$0")"; T=$(mktemp -d)
clang --target=wasm32 -O3 -msimd128 -mbulk-memory -ffast-math -nostdlib -Wl,--no-entry,--export-memory,-z,stack-size=65536,--strip-all -o "$T/n.wasm" voice-net.c
node -e 'const fs=require("fs"),[,w,p]=process.argv;const b=f=>fs.readFileSync(f).toString("base64");fs.writeFileSync("../net/voice-net.js","/* Rete per separare la voce: Open-Unmix umxhq (Inria, Stoeter/Liutkus), pesi con licenza MIT, vedi net/NOTICE.md. File generato da tools/build-net.sh */\nself.MM_VOICE_NET={wasm:\""+b(w)+"\",w:\""+b(p)+"\"};\n")' "$T/n.wasm" "$(realpath "$OLDPWD/$1" 2>/dev/null || realpath "$1")"
ls -la "$T/n.wasm" ../net/voice-net.js
