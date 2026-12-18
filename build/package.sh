#!/bin/bash
# 把 Electron 运行时 + src/ 打成 dist/NeonMark.app 与 dist/NeonMark.zip
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/dist"
APP="$DIST/NeonMark.app"
ELECTRON_APP="$ROOT/node_modules/electron/dist/Electron.app"
PB=/usr/libexec/PlistBuddy

[ -d "$ELECTRON_APP" ] || { echo "缺少 Electron 运行时：先 npm install，再 node node_modules/electron/install.js"; exit 1; }
[ -f "$ROOT/src/renderer/vendor/marked/marked.umd.js" ] || { echo "缺少 vendor：先 node build/vendor.js"; exit 1; }

mkdir -p "$DIST"
rm -rf "$APP"
cp -R "$ELECTRON_APP" "$APP"

RES="$APP/Contents/Resources"
rm -rf "$RES/app" "$RES/default_app.asar"
mkdir -p "$RES/app"
cp -R "$ROOT/src" "$RES/app/src"
cat > "$RES/app/package.json" <<'JSON'
{ "name": "neonmark", "productName": "NeonMark", "version": "1.0.0", "main": "src/main.js" }
JSON

if [ -f "$ROOT/assets/icon.icns" ]; then
  cp "$ROOT/assets/icon.icns" "$RES/icon.icns"
fi

PLIST="$APP/Contents/Info.plist"
"$PB" -c "Set :CFBundleName NeonMark" "$PLIST"
"$PB" -c "Set :CFBundleDisplayName NeonMark" "$PLIST"
"$PB" -c "Set :CFBundleExecutable NeonMark" "$PLIST"
"$PB" -c "Set :CFBundleIdentifier com.peterwen.neonmark" "$PLIST"
"$PB" -c "Set :CFBundleShortVersionString 1.0.0" "$PLIST"
"$PB" -c "Set :CFBundleVersion 1.0.0" "$PLIST"
"$PB" -c "Set :CFBundleIconFile icon.icns" "$PLIST"
"$PB" -c "Delete :ElectronAsarIntegrity" "$PLIST" 2>/dev/null || true
"$PB" -c "Delete :LSApplicationCategoryType" "$PLIST" 2>/dev/null || true
"$PB" -c "Add :LSApplicationCategoryType string public.app-category.productivity" "$PLIST"
"$PB" -c "Delete :CFBundleDocumentTypes" "$PLIST" 2>/dev/null || true
"$PB" -c "Add :CFBundleDocumentTypes array" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0 dict" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:CFBundleTypeName string Markdown 文档" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:CFBundleTypeRole string Editor" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:LSHandlerRank string Alternate" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:CFBundleTypeExtensions array" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:CFBundleTypeExtensions:0 string md" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:CFBundleTypeExtensions:1 string markdown" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:CFBundleTypeExtensions:2 string mdown" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:LSItemContentTypes array" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:LSItemContentTypes:0 string net.daringfireball.markdown" "$PLIST"
"$PB" -c "Add :CFBundleDocumentTypes:0:LSItemContentTypes:1 string public.plain-text" "$PLIST"

mv "$APP/Contents/MacOS/Electron" "$APP/Contents/MacOS/NeonMark"

codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || echo "提示：ad-hoc 签名失败（可忽略）"

rm -f "$DIST/NeonMark.zip"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$DIST/NeonMark.zip"
echo "OK: $APP"
du -sh "$APP" "$DIST/NeonMark.zip"
