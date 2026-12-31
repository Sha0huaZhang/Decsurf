#!/bin/bash
#
# 把 Decsurf 打包成 iOS / iPadOS 的 .ipa。
#
# 用法：
#     Scripts/package-ipa.sh [输出目录]
#
# 产物：<输出目录>/Decsurf-<版本>.ipa（默认 ipa/）
#
# 两条安装路线共用这一个包：
#   1. TrollStore：直接把这个 .ipa（或解压出的 .app）丢给 TrollStore，它用自己的证书重签。
#   2. 开发者证书：用 Xcode 打开 ios/Decsurf.xcodeproj，在 Signing 里选自己的 Team，
#      连上设备 Run；或者改这里加 DEVELOPMENT_TEAM=xxx 打签名包（脚本默认不签名）。
#
# 这里刻意不调用 codesign：没有付费账号时 codesign 必然失败，
# ldid 的 ad-hoc 签名才是 TrollStore 路线的正确做法。

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

OUT_DIR="${1:-$REPO_ROOT/ipa}"
DERIVED_DATA="${DERIVED_DATA:-/tmp/decsurf-ios-derived}"
IOS_DIR="$REPO_ROOT/ios"

echo "==> 构建网页本体"
npm run build

echo "==> 复制 dist/ 到 ios/www"
rm -rf "$IOS_DIR/www"
cp -R "$REPO_ROOT/dist" "$IOS_DIR/www"

echo "==> 生成 Xcode 工程"
if command -v xcodegen >/dev/null 2>&1; then
    ( cd "$IOS_DIR" && xcodegen generate )
elif [[ ! -d "$IOS_DIR/Decsurf.xcodeproj" ]]; then
    echo "error: 需要 xcodegen（brew install xcodegen）" >&2
    exit 1
fi

echo "==> 构建 Decsurf (Release, iphoneos)"
xcodebuild \
    -project "$IOS_DIR/Decsurf.xcodeproj" \
    -scheme Decsurf \
    -configuration Release \
    -sdk iphoneos \
    -destination 'generic/platform=iOS' \
    -derivedDataPath "$DERIVED_DATA" \
    CODE_SIGNING_ALLOWED=NO \
    CODE_SIGNING_REQUIRED=NO \
    CODE_SIGN_IDENTITY="" \
    build

APP="$DERIVED_DATA/Build/Products/Release-iphoneos/Decsurf.app"
if [[ ! -d "$APP" ]]; then
    echo "error: 找不到 .app 产物: $APP" >&2
    exit 1
fi

VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$APP/Info.plist")"
EXECUTABLE="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP/Info.plist")"

echo "==> app: $APP"
echo "==> version: $VERSION"
echo "==> architectures: $(lipo -archs "$APP/$EXECUTABLE")"

if command -v ldid >/dev/null 2>&1; then
    echo "==> ldid -S（ad-hoc 签名）"
    ldid -S "$APP/$EXECUTABLE"
else
    echo "warning: 没找到 ldid，产物保持未签名（TrollStore 通常也能装）" >&2
fi

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/Payload"
cp -R "$APP" "$STAGE/Payload/"

mkdir -p "$OUT_DIR"
IPA="$OUT_DIR/Decsurf-$VERSION.ipa"
rm -f "$IPA"
( cd "$STAGE" && zip -qry "$IPA" Payload )

# TrollStore 认 .tipa 这个扩展名，内容与 .ipa 完全相同
cp "$IPA" "${IPA%.ipa}.tipa"

echo "==> ${IPA} ($(du -h "$IPA" | cut -f1))"
echo "    TrollStore：直接安装这个 .ipa"
echo "    开发者证书：用 Xcode 打开 ios/Decsurf.xcodeproj，选好 Team 后运行到设备"
