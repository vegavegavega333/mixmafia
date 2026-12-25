#!/usr/bin/env bash
# Rifà tutti i render e le immagini (circa mezz'ora su 4 core). Vedi LEGGIMI.md.
set -euo pipefail
cd "$(dirname "$0")"; P="${PY:-python3}"; export OUT="${OUT:-$PWD/out}"; mkdir -p "$OUT"
$P vinyl.py hero; $P vinyl.py herom; $P waves.py final; $P booth.py final "$APP"; $P vinyl.py sprite; $P vinyl.py loop 0 72; $P vinyl.py loopm 0 72; $P phone.py final "$PHONE"
$P assets.py
I=../public/img/asterisco
for v in "loop:$I" "loopm:$I-telefono"; do
  F=(-y -v error -framerate 30 -i "$OUT/${v%%:*}/%03d.png"); D="${v#*:}"
  ffmpeg "${F[@]}" -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libvpx-vp9 -b:v 0 -crf 32 -pix_fmt yuv420p -an "$D.webm"
  ffmpeg "${F[@]}" -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -crf 21 -preset slow -pix_fmt yuv420p -movflags +faststart -an "$D.mp4"
done
