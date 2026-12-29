#!/usr/bin/env bash
# iPhone için üretim derlemesini Apple hesabına bağlanmadan sına.
# "bash scripts/mobile/ios-archive-check.sh" öncesinde npm ci ve npx cap sync ios çalıştırın.
set -euo pipefail
cd "$(dirname "$0")/../.."
scratch="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/cortex-ios.XXXXXXXX")"
trap 'rm -rf "$scratch"' EXIT
archive="$scratch/CortexPlus.xcarchive"

xcodebuild -quiet archive \
  -project ios/App/App.xcodeproj -scheme App \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$archive" CODE_SIGNING_ALLOWED=NO

app="$archive/Products/Applications/App.app"
info() {
  /usr/libexec/PlistBuddy -c "Print :$2" "$1/Info.plist"
}
check_value() {
  local actual
  actual="$(info "$1" "$2")"
  if [[ "$actual" != "$3" ]]; then
    echo "::error::$1/$2 beklenen $3, bulunan $actual"
    return 1
  fi
}
version="$(info "$app" CFBundleShortVersionString)"
build="$(info "$app" CFBundleVersion)"
[[ -n "$version" && -n "$build" ]]

check_bundle() {
  local path="$1" id="$2" executable
  check_value "$path" CFBundleIdentifier "$id"
  check_value "$path" CFBundleSupportedPlatforms:0 iPhoneOS
  check_value "$path" CFBundleShortVersionString "$version"
  check_value "$path" CFBundleVersion "$build"
  executable="$(info "$path" CFBundleExecutable)"
  xcrun lipo "$path/$executable" -verify_arch arm64
  printf '%s %s (%s) arm64 iPhoneOS\n' "$id" "$version" "$build"
}
widget="$app/PlugIns/CortexWidgetExtension.appex"
share="$app/PlugIns/CortexShareExtension.appex"
check_bundle "$app" app.cortexplus.mobile
check_bundle "$widget" app.cortexplus.mobile.widget
check_bundle "$share" app.cortexplus.mobile.share
check_value "$widget" NSExtension:NSExtensionPointIdentifier com.apple.widgetkit-extension
check_value "$share" NSExtension:NSExtensionPointIdentifier com.apple.share-services
plutil -lint "$app/PrivacyInfo.xcprivacy"
test -s "$app/Assets.car"
test -s "$app/capacitor.config.json"
echo "İmzasız iPhone yayın arşivi kontrol edildi. Mağazaya gönderim yapılmadı."
