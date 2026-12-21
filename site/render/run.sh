#!/usr/bin/env bash
# Rifà tutti i render e le immagini (circa mezz'ora su 4 core). Vedi LEGGIMI.md.
set -euo pipefail
cd "$(dirname "$0")"; P="${PY:-python3}"; export OUT="${OUT:-$PWD/out}"; mkdir -p "$OUT"
$P vinyl.py hero; $P vinyl.py herom; $P waves.py final; $P booth.py final "$APP"; $P vinyl.py sprite; $P vinyl.py loop 0 72; $P phone.py final "$PHONE"
$P assets.py
F=(-y -v error -framerate 30 -i "$OUT/loop/%03d.png"); I=../public/img/asterisco
ffmpeg "${F[@]}" -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libvpx-vp9 -b:v 0 -crf 32 -pix_fmt yuv420p -an "$I.webm"
ffmpeg "${F[@]}" -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -crf 21 -preset slow -pix_fmt yuv420p -movflags +faststart -an "$I.mp4"
