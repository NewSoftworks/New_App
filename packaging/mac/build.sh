#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
version=$(node -p "require('./package.json').version")
mkdir -p release
npm run pack

make_disk_image() {
  for pause in 2 5 10 20 0; do
    hdiutil create -volname New -srcfolder "$1" -ov -format UDZO "$2" && return
    sleep $pause
  done
  return 1
}

iconset=dist/AppIcon.iconset
mkdir -p "$iconset"
for size in 16 32 128 256; do
  sips -z $size $size resources/icons/app.png --out "$iconset/icon_${size}x${size}.png" >/dev/null
  half=$((size / 2))
  [ $size = 16 ] || [ $size = 128 ] || cp "$iconset/icon_${size}x${size}.png" "$iconset/icon_${half}x${half}@2x.png"
done
iconutil -c icns "$iconset" -o dist/AppIcon.icns

for build in arm64:arm64 x64:x86_64; do
  IFS=: read -r name machine <<< "$build"
  stage=dist/mac-$name
  app=$stage/New.app
  rm -rf "$stage"
  mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
  sed "s/VERSION/$version/" packaging/mac/Info.plist > "$app/Contents/Info.plist"
  cp dist/AppIcon.icns LICENSE "$app/Contents/Resources/"
  install -m755 "dist/hey-new/hey-new-mac_$name" "$app/Contents/MacOS/New"
  swiftc -O -swift-version 5 -target "$machine-apple-macos12.0" packaging/mac/helper.swift -o "$app/Contents/MacOS/new-helper"
  codesign --force --sign - "$app/Contents/MacOS/new-helper"
  codesign --force --sign - "$app"
  codesign --verify --strict "$app"

  ditto -c -k --keepParent "$app" "release/New-$version-mac-$name-portable.zip"
  pkgbuild --component "$app" --install-location /Applications "release/New-$version-mac-$name.pkg"
  ln -s /Applications "$stage/Applications"
  make_disk_image "$stage" "release/New-$version-mac-$name.dmg"
done
