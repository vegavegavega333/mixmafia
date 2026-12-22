#!/usr/bin/env bash
# Ricompila il WebAssembly delle due reti lasciando i pesi già presenti in net/*.js. Due versioni: "wasm" gira ovunque, "wasmR" usa le
# istruzioni relaxed SIMD (Chrome/Edge 114+ e l'app desktop) ed è più veloce; il worker sceglie da solo. Da rilanciare dopo build-net.sh e build-parts.sh.
set -euo pipefail
cd "$(dirname "$0")"; T=$(mktemp -d)
F="--target=wasm32 -O3 -msimd128 -mbulk-memory -ffast-math -nostdlib -Wl,--no-entry,--export-memory,-z,stack-size=65536,--strip-all"
P="-Wl,--export=heap,--export=conv,--export=matmul"
clang $F -o "$T/voice.wasm" voice-net.c; clang $F -mrelaxed-simd -o "$T/voiceR.wasm" voice-net.c
clang $F $P -o "$T/parts.wasm" parts-net.c; clang $F $P -mrelaxed-simd -o "$T/partsR.wasm" parts-net.c
node -e '
const fs = require("fs"), b = (f) => fs.readFileSync(process.argv[1] + "/" + f + ".wasm").toString("base64");
for (const k of ["voice", "parts"]) { const f = "../net/" + k + "-net.js", s = fs.readFileSync(f, "utf8"), n = s.replace(/=\{wasm:"[^"]*"(,wasmR:"[^"]*")?/, () => "={wasm:\"" + b(k) + "\",wasmR:\"" + b(k + "R") + "\""); if (n === s && !s.includes("wasmR")) throw Error(f); fs.writeFileSync(f, n); }' "$T"
rm -r "$T"; ls -la ../net/*.js
