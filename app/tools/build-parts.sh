#!/usr/bin/env bash
# Prepara net/parts-net.js (rete che riconosce le parti del brano). Uso: tools/build-parts.sh linkseg_7c.onnx   (serve onnx, onnxruntime, clang)
set -euo pipefail
M=$(realpath "$1"); cd "$(dirname "$0")"; T=$(mktemp -d)
python3 -I pack-parts.py "$M" "$T"
clang --target=wasm32 -O3 -msimd128 -mbulk-memory -ffast-math -nostdlib -Wl,--no-entry,--export-memory,--export=heap,--export=conv,--export=matmul,-z,stack-size=65536,--strip-all -o "$T/n.wasm" parts-net.c
node -e 'const fs=require("fs"),t=process.argv[1],b=f=>fs.readFileSync(t+"/"+f).toString("base64");fs.writeFileSync("../net/parts-net.js","/* Rete per le parti del brano: LinkSeg 7 classi (Buisson, McFee, Essid), pesi CC-BY 4.0, vedi net/NOTICE.md. File generato da tools/build-parts.sh */\nself.MM_PARTS_NET={wasm:\""+b("n.wasm")+"\",w:\""+b("pesi.bin")+"\",graph:"+fs.readFileSync(t+"/grafo.json","utf8")+"};\n")' "$T"
ls -la "$T/n.wasm" ../net/parts-net.js; rm -r "$T"
