"use client";

import { isNativeApp, getNativePlatform } from "@/lib/platform/native";
import { pushActionPath } from "@/lib/platform/native-links";
import { withTimeout } from "@/lib/platform/with-timeout";

/**
 * Mobil uygulamada anlık bildirim (26 Kasım 2026, Aşama 1). Yalnız uygulamada çalışır; web'de her işlev
 * "unavailable" / hiçbir şey döndürür.
 *
 * - İzin, açılış akışının üçüncü adımında değeri anlatıldıktan sonra istenir (`requestPushPermission`); öğrenci
 *   "Şimdi değil" derse uygulama bir daha kendiliğinden sormaz (işletim sistemi ayarlarından açılır).
 * - İzin verilmişse her açılışta cihaz kaydı yenilenir; anahtar `/api/push/token` ucuna yazılır ve cihazda saklanır
 *   (çıkışta formla birlikte silinsin diye: `NativePushTokenField`).
 * - Bildirime dokunulunca içindeki uygulama içi yol açılır (yalnız "/..." yolları).
 */

export const PUSH_TOKEN_KEY = "cp.push.token";

export type PushPermission = "granted" | "denied" | "prompt" | "unavailable";

/**
 * Uzaktan bildirim kaydı denenebilir mi (5 Aralık 2026, mağaza hazırlığı). Android'de Capacitor'un `register()`ı
 * Firebase ayarı (`google-services.json`) olmadan uygulamayı kapatıyor (eklentinin hatası çağrı iş parçacığında
 * yeniden fırlatılıyor). Android'de yalnız uygulamanın eklentisi Firebase'in derlemede olduğunu söylerse kayıt yapılır;
 * eklenti ya da yöntem yoksa yapılmaz. iOS'ta kayıt Apple'a gider, yetenek yoksa yalnız hata olayı gelir: her zaman
 * denenir. İzin istemek bundan bağımsız: yerel çalışma hatırlatmaları aynı izinle çalışır.
 */
export async function pushRegistrable(): Promise<boolean> {
  const platform = getNativePlatform();
  if (platform === "ios") return true;
  if (platform !== "android") return false;
  try {
    const { cortexDevice } = await import("@/lib/platform/native-device");
    const device = await cortexDevice();
    if (!device || typeof device.pushAvailable !== "function") return false;
    return (await device.pushAvailable()).available === true;
  } catch {
    return false;
  }
}

async function storeToken(token: string | null): Promise<void> {
  try {
    const { Preferences } = await import("@capacitor/preferences");
    if (token) await Preferences.set({ key: PUSH_TOKEN_KEY, value: token });
    else await Preferences.remove({ key: PUSH_TOKEN_KEY });
  } catch {
    /* saklanamazsa çıkışta silinmez; sunucu geçersiz anahtarı ilk gönderimde temizler */
  }
}

/** Cihazda saklanan bildirim anahtarı (çıkış formuna eklenir). */
export async function storedPushToken(): Promise<string | null> {
  if (!isNativeApp()) return null;
  try {
    const { Preferences } = await import("@capacitor/preferences");
    return (await Preferences.get({ key: PUSH_TOKEN_KEY })).value ?? null;
  } catch {
    return null;
  }
}

export async function pushPermissionState(): Promise<PushPermission> {
  if (!isNativeApp()) return "unavailable";
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const { receive } = await PushNotifications.checkPermissions();
    if (receive === "granted") return "granted";
    if (receive === "denied") return "denied";
    return "prompt";
  } catch {
    return "unavailable";
  }
}

async function saveTokenOnServer(token: string): Promise<void> {
  const platform = getNativePlatform();
  if (platform === "web") return;
  try {
    await fetch("/api/push/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ token, platform }),
    });
  } catch {
    /* ağ yoksa bir sonraki açılışta yeniden yazılır */
  }
}

let listenersReady = false;

/**
 * Dinleyicileri bir kez kurar: kayıt anahtarı gelince sunucuya yazılır, bildirime dokunulunca `navigate` çağrılır.
 * İzin zaten verilmişse cihaz kaydını yeniler. Uygulama açılışında (`NativeBootstrap`) çağrılır.
 */
export async function initNativePush(navigate: (path: string) => void): Promise<void> {
  if (!isNativeApp() || listenersReady) return;
  listenersReady = true;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    await PushNotifications.addListener("registration", ({ value }) => {
      void storeToken(value);
      void saveTokenOnServer(value);
    });
    await PushNotifications.addListener("registrationError", () => {
      /* Firebase ya da Apple bildirim yeteneği tanımlı değil: uygulama bildirimsiz çalışır */
    });
    await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
      const path = pushActionPath(notification?.data);
      if (path) navigate(path);
    });
    if ((await pushPermissionState()) === "granted" && (await pushRegistrable())) await PushNotifications.register();
  } catch {
    listenersReady = false;
  }
}

/** Bağlamsal izin isteğinin cihazdaki işareti: bir kez sorulur. */
export const PUSH_CONTEXT_ASKED_KEY = "cp.push.context-asked";

/**
 * Bağlamsal bildirim izni (4 Aralık 2026): öğrenci arka planda bir video ya da podcast başlattığında ("hazır olunca
 * haber verelim"), izin henüz sorulmadıysa sistem izni bir kez istenir. Soğuk açılışta sorulmaz. Hiçbir zaman atmaz.
 */
export async function askPushInContext(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    if ((await pushPermissionState()) !== "prompt") return;
    const { Preferences } = await import("@capacitor/preferences");
    if ((await Preferences.get({ key: PUSH_CONTEXT_ASKED_KEY })).value === "1") return;
    await Preferences.set({ key: PUSH_CONTEXT_ASKED_KEY, value: "1" });
    await requestPushPermission();
  } catch {
    /* izin bir kolaylık: düşerse iş sürer */
  }
}

/** İzin sorusunun ve cihaz kaydının en uzun bekleneceği süre (10 Aralık 2026, PR-1). */
export const PUSH_PERMISSION_WAIT_MS = 3000;
export const PUSH_REGISTER_WAIT_MS = 2000;

/**
 * Sistem iznini ister; verilirse cihazı kaydeder. Öğrencinin dokunuşuyla çağrılır.
 *
 * Asılı kalmaz (10 Aralık 2026, PR-1): açılıştaki bildirim adımında "İzin ver"den sonra iki düğme de kapalı kalıyordu;
 * izin sorusu ve `register()` süresiz bekleniyordu. Şimdi izin en çok 3 sn, kayıt en çok 2 sn beklenir; süre dolunca
 * akış kapanır, istek ve kayıt arkada sürer (izin sonradan verilirse cihaz yine kaydedilir).
 */
export async function requestPushPermission(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const register = async () => {
      // İzin yerel hatırlatmalar için de geçerli; uzaktan kayıt yalnız yapılabiliyorsa.
      if (await pushRegistrable()) await PushNotifications.register();
    };
    const asked = PushNotifications.requestPermissions().then((result) => result.receive === "granted");
    const answer = await withTimeout<boolean | null>(asked, PUSH_PERMISSION_WAIT_MS, null);
    if (answer === null) {
      // Süre doldu: cevap sonradan gelirse kayıt arkada yapılır.
      void asked.then((granted) => (granted ? register() : undefined)).catch(() => undefined);
      return false;
    }
    if (!answer) return false;
    await withTimeout(register().then(() => true), PUSH_REGISTER_WAIT_MS, false);
    return true;
  } catch {
    return false;
  }
}
