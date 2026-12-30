#!/usr/bin/env bash
# Değişiklikler yalnız CI simülatörü için geçici kopyaya yazılır.
set -euo pipefail
dir=${1:?}
platform=${2:?}
[[ "${GITHUB_ACTIONS:-}" == true && -d "$dir" && "$dir" == "${RUNNER_TEMP:?}"/welcome.* ]]
case "$platform" in
  ios)
    dest="$dir/App.app"
    ditto ios/build/Build/Products/Debug-iphonesimulator/App.app "$dest"
    /usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity" "$dest/Info.plist" >/dev/null 2>&1 ||
      /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" "$dest/Info.plist"
    /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" "$dest/Info.plist"
    ;;
  android)
    mkdir "$dir/android"
    (cd android && tar --exclude=build --exclude=.gradle --exclude=.idea --exclude=.cxx -cf - .) | tar -xf - -C "$dir/android"
    ln -s "$PWD/node_modules" "$dir/node_modules"
    dest="$dir/android/app/src/main/assets"
    ;;
  *) exit 2 ;;
esac
node - "$dest/capacitor.config.json" <<'NODE'
const fs = require("node:fs"), path = process.argv[2];
const cfg = JSON.parse(fs.readFileSync(path, "utf8"));
if (cfg.server?.url !== "https://cortexplus.app") throw Error("Beklenmeyen kaynak yapılandırması");
cfg.server = { url: "http://127.0.0.1:3177", cleartext: true };
fs.writeFileSync(path,JSON.stringify(cfg));
// Even an offline retry must stay inside this disposable copy.
const offline = require("node:path").resolve(path, "../public/offline.html");
const local = fs.readFileSync(offline, "utf8").replaceAll("https://cortexplus.app/ogretmen", cfg.server.url);
if (local.includes("cortexplus.app")) throw Error("Unexpected offline destination");
fs.writeFileSync(offline,local);
if (path.endsWith("/assets/capacitor.config.json")) {
  const main = require("node:path").resolve(path, "../../");
  fs.mkdirSync(main+"/res/xml", {recursive:true});
  fs.writeFileSync(main+"/res/xml/qa_loopback.xml",
    '<network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain>127.0.0.1</domain></domain-config></network-security-config>');
  const manifest = main+"/AndroidManifest.xml";
  const source = fs.readFileSync(manifest, "utf8");
  if (source.includes("networkSecurityConfig")) throw Error("Test kopyası için ağ kuralını gözden geçir.");
  fs.writeFileSync(manifest, source.replace("<application", '<application android:networkSecurityConfig="@xml/qa_loopback"'));
}
NODE
if [[ "$platform" == android ]]; then
  cd "$dir/android"
  ./gradlew assembleDebug --no-daemon --quiet
  unzip -p app/build/outputs/apk/debug/app-debug.apk assets/capacitor.config.json |
    node -e 'const cfg=JSON.parse(require("fs").readFileSync(0)); if(cfg.server.url !== "http://127.0.0.1:3177")process.exit(1)'
fi
