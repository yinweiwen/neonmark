#!/bin/bash
# 用本机 Chrome 无头模式把 assets/icon.svg 栅格化成 PNG，再合成 .icns
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
SRC="$ROOT/assets/icon.svg"
PNG="$ROOT/assets/icon.png"
ICONSET="$ROOT/assets/icon.iconset"
ICNS="$ROOT/assets/icon.icns"

[ -x "$CHROME" ] || { echo "未找到 Google Chrome，无法栅格化图标"; exit 1; }

"$CHROME" --headless=new --disable-gpu --hide-scrollbars \
  --default-background-color=00000000 \
  --window-size=1024,1024 \
  --screenshot="$PNG" \
  "file://$SRC" >/dev/null 2>&1

[ -f "$PNG" ] || { echo "截图失败：$PNG"; exit 1; }

rm -rf "$ICONSET"
mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z "$s" "$s" "$PNG" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  d=$((s * 2))
  sips -z "$d" "$d" "$PNG" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
cp "$PNG" "$ICONSET/icon_512x512@2x.png"
iconutil -c icns "$ICONSET" -o "$ICNS"
rm -rf "$ICONSET"
echo "OK: $ICNS"
