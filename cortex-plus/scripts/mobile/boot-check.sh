#!/usr/bin/env bash
# Temiz test cihazında yalnız herkese açık ilk ekran. Oturum açmaz, izin vermez, işlem başlatmaz.
set -euo pipefail
cd "$(dirname "$0")/../.."
app=app.cortexplus.mobile
out="${RUNNER_TEMP:-$PWD}/mobile-boot"
mkdir -p "$out"
# Tek kullanımlık API 35 emülatöründe bazen Android'in kendi başlatıcısının
# ANR penceresi açılışı örter. Uygulama veya izin pencerelerine dokunma.
launcher_reset=no
pixel_launcher_anr() {
  [[ "${GITHUB_ACTIONS:-}" == true && "${ANDROID_SERIAL:-}" == emulator-5554 ]] || return 1
  timeout 6 adb shell dumpsys window | tr -d '\r' |
    grep -E '^[[:space:]]*mCurrentFocus=Window\{[^ ]+ u0 Application Not Responding: com\.google\.android\.apps\.nexuslauncher\}$' >/dev/null || return 1
  timeout 6 adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME |
    tr -d '\r' | grep -E '^com\.google\.android\.apps\.nexuslauncher/' >/dev/null
}
# Ağ ve soğuk simülatör gecikmesini izleyip önceki boş kareyi de tanı için sakla.
check_screen() {
  local name="$1" started="$2" file="$out/$1.png" attempt status
  for ((attempt=1; attempt<=10; attempt++)); do
    if [[ "$name" == android-* ]]; then
      adb shell pidof "$app" >/dev/null
      adb exec-out screencap -p > "$file"
    else
      xcrun simctl io "$device" screenshot "$file"
    fi
    echo "$name: $((SECONDS-started)) sn"
    if node scripts/mobile/check-cover.cjs "$file"; then
      return 0
    else
      status=$?
      if [[ "$status" != 1 ]]; then return "$status"; fi
    fi
    if [[ "$attempt" == 1 ]]; then cp "$file" "$out/$name-initial.png"; fi
    if [[ "$name" == android-* && "$launcher_reset" == no && "$attempt" -lt 10 ]] && pixel_launcher_anr; then
      cp "$file" "$out/$name-launcher-anr.png"
      echo "::warning::Pixel Launcher yanıt vermiyor. Yalnız emülatörün başlatıcısı durduruluyor."
      launcher_reset=yes
      timeout 10 adb shell am force-stop --user 0 com.google.android.apps.nexuslauncher
      # Sonraki denemede yine PID, yeni ekran görüntüsü ve aynı görsel eşikler zorunlu.
    fi
    sleep 4
  done
  if [[ "$name" == android-* ]]; then
    adb logcat -d -s CortexStart:W | tail -20
  fi
  if [[ "$name" == ios-* ]]; then
    # Yalnız tanı sınıflarını say. URL, kimlik, cihaz günlüğü veya ham çökme raporu yükleme.
    if kill -0 "$pid" 2>/dev/null; then echo "iOS süreç ayakta"; else echo "iOS süreç sonlanmış"; fi
    xcrun simctl spawn "$device" log show --last 3m --style compact \
      --predicate 'process == "App" OR process CONTAINS "WebKit"' 2>/dev/null |
      awk '/NSURLErrorDomain/{url++} /[Pp]rocess.*[Tt]erminat/{term++} /[Cc]rash/{crash++} /[Nn]avigation.*[Ff]ail/{nav++}
        END {print "iOS tanı satırları", "url=" url+0,"termination=" term+0,"crash=" crash+0,"navigation=" nav+0}' || true
  fi
  echo "::error::Karşılama görünmedi ($name)"
  return 1
}
# Gerçek ilk açılış sayfası aynı Git ağacından, yalnız döngü adresinden.
# Canlı sunucuyu veya yayın paketini yedek olarak kullanma.
[[ "${GITHUB_ACTIONS:-}" == true && -n "${RUNNER_TEMP:-}" && -n "${GITHUB_SHA:-}" ]]
local_dir=$(mktemp -d "$RUNNER_TEMP/welcome.XXXXXX")
bash scripts/mobile/local-welcome.sh "$local_dir"
bash scripts/mobile/simulator-copy.sh "$local_dir" "${1:?}"
node scripts/mobile/welcome-server.mjs "$local_dir" "$1" &
site_pid=$!
stop_site() { kill "$site_pid" 2>/dev/null || true; }
trap stop_site EXIT
for ((i=0; i<150; i++)); do
  kill -0 "$site_pid"
  if [[ -f "$local_dir/ready" ]]; then break; fi
  sleep 0.25
done
test -f "$local_dir/ready"
case "${1:?android veya ios gerekli}" in
  android)
    sdk="${ANDROID_HOME:?Android SDK gerekli}"
    export PATH="$sdk/platform-tools:$sdk/emulator:$sdk/cmdline-tools/latest/bin:$PATH"
    avd="cortex_ci_$$"
    export ANDROID_USER_HOME="$RUNNER_TEMP/cortex-android"
    export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
    export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
    mkdir -p "$ANDROID_AVD_HOME"
    # Bu komutların tamamı yalnızca GitHub'ın tek kullanımlık emülatörüne uygulanır.
    image='system-images;android-35;google_apis;x86_64'
    sdkmanager "$image" "emulator" "platform-tools" >/dev/null
    device_dir="$ANDROID_AVD_HOME/$avd.avd"
    avdmanager create avd -n "$avd" -k "$image" --device pixel_6 --path "$device_dir" <<<"no"
    test -s "$device_dir/config.ini"
    # Komut satırı araçları ve emülatör farklı varsayılan dizinler seçebiliyor.
    # Bağlantı dosyası yalnız bu işin geçici dizininde ve yalnız bu cihaz için.
    if [[ ! -s "$ANDROID_AVD_HOME/$avd.ini" ]]; then
      printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-35\n' "$device_dir" > "$ANDROID_AVD_HOME/$avd.ini"
    fi
    emulator -list-avds | grep -Fx "$avd"
    emulator -accel-check
    export ANDROID_SERIAL=emulator-5554
    adb start-server
    log="$out/../emulator.log"
    trap 'stop_site; adb emu kill >/dev/null 2>&1 || true; avdmanager delete avd -n "$avd" >/dev/null || true' EXIT
    # GitHub Linux'taki 127.0.0.53 ana makinenin yerel çözücüsü. Varsa aynı
    # makinenin gerçek üst DNS adreslerini emülatöre ilet. Harici bir servis seçme.
    resolver=()
    if [[ -r /run/systemd/resolve/resolv.conf ]]; then
      dns=$(awk '$1 == "nameserver" && $2 ~ /^[0-9]+([.][0-9]+){3}$/ && $2 !~ /^127[.]/ {print $2; if (++n == 3) exit}' /run/systemd/resolve/resolv.conf | paste -sd, -)
      if [[ -n "$dns" ]]; then resolver=(-dns-server "$dns"); fi
    fi
    # Yeni SDK yazılım motorunu kendi seçer. Eski sürümler için ikinci sürücüyle tekrar dene.
    for gpu in software swiftshader_indirect; do
      emulator -avd "$avd" "${resolver[@]}" -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu "$gpu" -cores 2 -memory 2048 -no-snapshot-save >"$log" 2>&1 &
      emulator_pid=$!
      for ((i=0; i<100; i++)); do
        kill -0 "$emulator_pid" 2>/dev/null || break
        if [[ "$(timeout 6 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; then
          ready=yes
          break
        fi
        sleep 2
      done
      if [[ ${ready:-no} == yes ]]; then break; fi
      tail -60 "$log"
      adb devices
      df -h "$HOME"
      kill "$emulator_pid" 2>/dev/null || true
      wait "$emulator_pid" || true
    done
    test "${ready:-no}" == yes
    adb shell input keyevent 82
    adb shell wm size 720x1600
    adb shell wm density 320
    adb reverse tcp:3177 tcp:3177
    adb install "$local_dir/android/app/build/outputs/apk/debug/app-debug.apk"
    started=$SECONDS
    adb shell am start -W -n "$app/.MainActivity"
    sleep 8
    adb shell pidof "$app"
    check_screen android-start "$started"
    test -f "$local_dir/webview"
    adb shell input keyevent KEYCODE_HOME
    sleep 2
    if [[ "$launcher_reset" == yes ]]; then
      # Durdurulan başlatıcı geri açılmadıysa dönüş ölçümü geçerli olmaz.
      for ((attempt=1; attempt<=10; attempt++)); do
        if timeout 6 adb shell dumpsys window | tr -d '\r' |
          grep -E '^[[:space:]]*mCurrentFocus=Window\{[^ ]+ u0 com\.google\.android\.apps\.nexuslauncher/' >/dev/null; then
          break
        fi
        sleep 2
      done
      if ((attempt > 10)); then echo "::error::Android ana ekranı açılamadı"; exit 1; fi
    fi
    started=$SECONDS
    adb shell am start -W -n "$app/.MainActivity"
    sleep 5
    adb shell pidof "$app"
    check_screen android-resume "$started"
    if [[ "${GITHUB_ACTIONS:-}" == true ]]; then bash scripts/mobile/bilge-device.sh android; fi
    ;;
  ios)
    product="$local_dir/App.app"
    test -d "$product/PlugIns/CortexWidgetExtension.appex"
    test -d "$product/PlugIns/CortexShareExtension.appex"
    test -s "$product/public/offline-study.js"
    # Ev sahibi makinenin açık simülatörünü kullanmadan ayrı bir test cihazı oluştur.
    runtime=$(xcrun simctl list runtimes available -j | python3 -c 'import json,sys; print(max((v for v in json.load(sys.stdin)["runtimes"] if ".iOS-" in v["identifier"] and v.get("isAvailable")), key=lambda v:tuple(map(int,v["version"].split("."))))["identifier"])')
    device=$(xcrun simctl create "CortexCi-$$" com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$runtime")
    trap 'stop_site; xcrun simctl shutdown "$device" || true; xcrun simctl delete "$device" || true' EXIT
    xcrun simctl bootstatus "$device" -b
    xcrun simctl install "$device" "$product"
    started=$SECONDS
    pid=$(xcrun simctl launch "$device" "$app" | awk 'END{print $NF}')
    sleep 8
    [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" || exit 1
    check_screen ios-start "$started"
    test -f "$local_dir/webview"
    xcrun simctl terminate "$device" "$app"
    started=$SECONDS
    pid=$(xcrun simctl launch "$device" "$app" | awk 'END{print $NF}')
    sleep 8
    check_screen ios-reopen "$started"
    if [[ "${GITHUB_ACTIONS:-}" == true ]]; then bash scripts/mobile/bilge-device.sh ios "$device"; fi
    ;;
  *) exit 2 ;;
esac
