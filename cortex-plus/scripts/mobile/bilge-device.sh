#!/usr/bin/env bash
# Mevcut ilk açılış kontrolünden sonra, yalnız tek kullanımlık CI cihazında.
# İmzalı yayın paketini, ilk derlemeyi ve asıl kaynak dizinini değiştirme.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ "${GITHUB_ACTIONS:-}" == true && -n "${RUNNER_TEMP:-}" && -n "${GITHUB_SHA:-}" ]]
dir=$(mktemp -d "$RUNNER_TEMP/bilge.XXXXXX")
app=app.cortexplus.mobile
platform="${1:?}"
if [[ "$platform" == ios ]]; then
  device="${2:?}"
  xcrun simctl terminate "$device" "$app"
  assets="$dir/App.app"
  ditto ios/build/Build/Products/Debug-iphonesimulator/App.app "$assets"
else
  [[ "$platform" == android && "$ANDROID_SERIAL" == emulator-5554 ]]
  adb shell am force-stop "$app"
  mkdir "$dir/android"
  (cd android && tar --exclude=build --exclude=.gradle --exclude=.idea --exclude=.cxx -cf - .) | tar -xf - -C "$dir/android"
  ln -s "$PWD/node_modules" "$dir/node_modules"
  assets="$dir/android/app/src/main/assets"
fi
# Capacitor kendi paketindeki yerel React bileşenlerini açar. Ağ ve sunucu yok.
node - "$assets/capacitor.config.json" <<'NODE'
const fs = require('node:fs'), path = process.argv[2];
const config = JSON.parse(fs.readFileSync(path, "utf8"));
delete config.server;
fs.writeFileSync(path, JSON.stringify(config));
NODE
web="$assets/public"
test -d "$web"
node_modules/.bin/esbuild scripts/mobile/bilge-device.tsx --bundle --jsx=automatic --platform=browser \
  --define:process.env.NODE_ENV='"production"' --target=es2022 --loader:.woff2=file --loader:.woff=file \
  --loader:.ttf=file --outfile="$web/probe.js" --metafile="$dir/inputs.json"
# WKWebView ve Android WebView Node paketlerini diskte arayamaz. Bütün
# çalışma zamanı bağımlılıkları ve ders stilleri test paketinde olmalı.
node - "$dir/inputs.json" <<'NODE'
const manifest = require(process.argv[2]);
const js = Object.entries(manifest.outputs).find(([file]) => file.endsWith('/probe.js'))?.[1];
if (!js?.cssBundle || js.imports.some(entry => entry.external)) throw new Error("Bilge WebView paketi eksik.");
for (const input of ["src/components/chat/realtime/teacher-deck.tsx", "src/lib/tutor/use-teacher-deck.ts",
    "src/components/chat/realtime/voice-deck-offer.tsx"]) {
  if (!js.inputs[input]?.bytesInOutput) throw new Error("Eksik bileşen " + input);
}
NODE
cat > "$web/index.html" <<'HTML'
<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none'; img-src 'self' data:; font-src 'self'">
<link rel="stylesheet" href="probe.css"><title>Bilge</title></head>
<body style="background:#050506;color:white;font-family:system-ui;padding-top:env(safe-area-inset-top)">
<div id="root"></div><script src="probe.js"></script></body></html>
HTML
if [[ "$platform" == ios ]]; then
  xcrun simctl install "$device" "$assets"
  xcrun simctl launch "$device" "$app"
  data=$(xcrun simctl get_app_container "$device" "$app" data)
else
  # boot-check yalnız emülatörü ayırmak için ANDROID_USER_HOME tanımlar.
  # Gradle asıl APK ile aynı geçici imza anahtarını kullanmalı. Bu alt kabuk
  # emülatörün ana dizinini veya yüklü uygulamanın verisini değiştirmez.
  (cd "$dir/android" && env -u ANDROID_USER_HOME -u ANDROID_AVD_HOME -u ANDROID_EMULATOR_HOME \
    ./gradlew assembleDebug --no-daemon --quiet)
  adb install -r "$dir/android/app/build/outputs/apk/debug/app-debug.apk"
  adb shell am start -W -n "$app/.MainActivity"
fi
result=""
for n in $(seq 1 40); do
  if [[ "$platform" == ios ]]; then
    result=$(cat "$data/Documents/bilge-probe.txt" 2>/dev/null || true)
  else
    result=$(adb exec-out run-as "$app" cat files/bilge-probe.txt 2>/dev/null || true)
  fi
  [[ "$result" == PASS-* || "$result" == FAIL-* ]] && break
  sleep 1
done
sleep 4
file="$RUNNER_TEMP/mobile-boot/$platform-bilge.png"
if [[ "$platform" == ios ]]; then
  xcrun simctl io "$device" screenshot "$file"
else
  adb exec-out screencap -p > "$file"
fi
echo "Bilge · $platform · $GITHUB_SHA · yerel WebView, örnek veri · $result"
[[ "$result" == "PASS-$platform" ]]
