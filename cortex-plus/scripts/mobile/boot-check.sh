#!/usr/bin/env bash
# Temiz test cihazında yalnız herkese açık ilk ekran. Oturum açmaz, izin vermez, işlem başlatmaz.
set -euo pipefail
cd "$(dirname "$0")/../.."
app=app.cortexplus.mobile
out="${RUNNER_TEMP:-$PWD}/mobile-boot"
mkdir -p "$out"
case "${1:?android veya ios gerekli}" in
  android)
    sdk="${ANDROID_HOME:?Android SDK gerekli}"
    export PATH="$sdk/platform-tools:$sdk/emulator:$sdk/cmdline-tools/latest/bin:$PATH"
    avd="CortexCi_$$"
    # Bu komutların tamamı yalnızca GitHub'ın tek kullanımlık emülatörüne uygulanır.
    image='system-images;android-35;google_apis;x86_64'
    sdkmanager "$image" "emulator" "platform-tools" >/dev/null
    echo no | avdmanager create avd -n "$avd" -k "$image"
    emulator -avd "$avd" -port 5580 -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -camera-back none -camera-front none >"$RUNNER_TEMP/emulator.log" 2>&1 &
    emulator_pid=$!
    export ANDROID_SERIAL=emulator-5580
    trap 'adb emu kill >/dev/null 2>&1 || true; kill "$emulator_pid" 2>/dev/null || true; avdmanager delete avd -n "$avd" >/dev/null || true' EXIT
    timeout 120 adb wait-for-device
    timeout 240 bash -c 'until adb shell getprop sys.boot_completed | grep -q 1; do sleep 2; done'
    adb shell input keyevent 82
    adb shell wm size 720x1600
    adb shell wm density 320
    adb install android/app/build/outputs/apk/debug/app-debug.apk
    adb shell am start -W -n "$app/.MainActivity"
    sleep 16
    adb shell pidof "$app"
    adb exec-out screencap -p >"$out/android-start.png"
    adb shell input keyevent KEYCODE_HOME
    sleep 2
    adb shell am start -W -n "$app/.MainActivity"
    sleep 5
    adb shell pidof "$app"
    adb exec-out screencap -p >"$out/android-resume.png"
    ;;
  ios)
    product=ios/build/Build/Products/Debug-iphonesimulator/App.app
    test -d "$product/PlugIns/CortexWidgetExtension.appex"
    # Ev sahibi makinenin açık simülatörünü kullanmadan ayrı bir test cihazı oluştur.
    runtime=$(xcrun simctl list runtimes available -j | python3 -c 'import json,sys; print(max((v for v in json.load(sys.stdin)["runtimes"] if ".iOS-" in v["identifier"] and v.get("isAvailable")), key=lambda v:tuple(map(int,v["version"].split("."))))["identifier"])')
    device=$(xcrun simctl create "CortexCi-$$" com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$runtime")
    trap 'xcrun simctl shutdown "$device" || true; xcrun simctl delete "$device" || true' EXIT
    xcrun simctl bootstatus "$device" -b
    xcrun simctl install "$device" "$product"
    pid=$(xcrun simctl launch "$device" "$app" | awk 'END{print $NF}')
    sleep 16
    [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" || exit 1
    xcrun simctl io "$device" screenshot "$out/ios-start.png"
    xcrun simctl terminate "$device" "$app"
    xcrun simctl launch "$device" "$app"
    sleep 8
    xcrun simctl io "$device" screenshot "$out/ios-reopen.png"
    ;;
  *) exit 2 ;;
esac
