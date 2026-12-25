#!/usr/bin/env bash
# Compila tools/keylock-dsp.c in WebAssembly e lo mette in src/keylock-dsp.js. Uso: tools/build-keylock.sh
set -euo pipefail
cd "$(dirname "$0")"; T=$(mktemp -d)
clang --target=wasm32 -O3 -msimd128 -mbulk-memory -ffast-math -nostdlib -fno-builtin-memset -Wl,--no-entry,--export-memory,-z,stack-size=65536,--strip-all $(for f in init reset ringp outp frame take; do echo "-Wl,--export=$f"; done) -o "$T/k.wasm" keylock-dsp.c
node -e 'const fs=require("fs");fs.writeFileSync("../src/keylock-dsp.js","// Motore del keylock in WebAssembly. File generato da tools/build-keylock.sh a partire da tools/keylock-dsp.c\nconst KEYLOCK_DSP = \""+fs.readFileSync(process.argv[1]).toString("base64")+"\";\n")' "$T/k.wasm"
ls -la "$T/k.wasm"; rm -r "$T"
