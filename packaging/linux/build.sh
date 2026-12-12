#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export VERSION ARCH STAGE
VERSION=$(node -p "require('./package.json').version")
mkdir -p release
npx neu build --release --embed-resources

for build in x64:amd64:x86_64 arm64:arm64:aarch64; do
  IFS=: read -r name ARCH machine <<< "$build"
  STAGE=dist/linux-$name/New
  rm -rf "dist/linux-$name"
  mkdir -p "$STAGE"
  install -m755 "dist/hey-new/hey-new-linux_$name" "$STAGE/new"
  install -m755 packaging/linux/new-assistant "$STAGE/"
  install -m644 LICENSE "$STAGE/"

  tar -czf "release/New-$VERSION-linux-$name-portable.tar.gz" -C "dist/linux-$name" New
  for format in deb rpm; do
    nfpm package -f packaging/linux/nfpm.yaml -p "$format" -t "release/New-$VERSION-linux-$name.$format"
  done

  appdir=dist/linux-$name/New.AppDir
  cp -r "$STAGE" "$appdir"
  mv "$appdir/new-assistant" "$appdir/AppRun"
  cp packaging/linux/new-assistant.desktop "$appdir/"
  cp resources/icons/app.png "$appdir/new-assistant.png"
  ARCH=$machine appimagetool --appimage-extract-and-run --runtime-file "dist/runtime-$machine" "$appdir" "release/New-$VERSION-linux-$name.AppImage"
done
