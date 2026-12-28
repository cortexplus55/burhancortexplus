"use client";

import { isNativeApp } from "@/lib/platform/native";
import type { WidgetPayload } from "@/lib/mobile/widget";

/**
 * Uygulamanın kendi yerel eklentisi (26 Kasım 2026, mobil 1. adım): `ios/App/App/CortexDevicePlugin.swift` ve
 * `android/app/src/main/java/app/cortexplus/mobile/CortexDevicePlugin.java`. Tek yerden yüklenir; web'de ve eklentiyi
 * taşımayan eski uygulama sürümünde `null` döner, her çağıran bunu "özellik yok" diye okur.
 */

export type BiometricKind = "face" | "fingerprint" | "biometric" | "passcode" | "none";
export type BiometricStatus = { available: boolean; biometric: boolean; kind: BiometricKind };
export type VerifyFailure = "cancelled" | "unavailable" | "lockout" | "failed";
export type VerifyOutcome = { verified: boolean; reason?: VerifyFailure };

export type NativeMediaAction =
  | "play"
  | "pause"
  | "previoustrack"
  | "nexttrack"
  | "seekbackward"
  | "seekforward"
  | "seekto";

export type NativeMediaState = {
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  rate: number;
  canPrevious: boolean;
  canNext: boolean;
};

export type NativeMediaEvent = { action: NativeMediaAction; positionMs?: number };

export type AuthSessionResult = { callbackUrl?: string; opened?: boolean; cancelled?: boolean; error?: string };

/** Yerel Apple girişinin cevabı; Apple adı ve e-postayı yalnız ilk yetkilendirmede verir. */
export type AppleSignInResult = {
  identityToken?: string;
  authorizationCode?: string;
  givenName?: string;
  familyName?: string;
  email?: string;
  cancelled?: boolean;
  error?: string;
};

type ListenerHandle = { remove: () => Promise<void> };

export type CortexDevicePlugin = {
  /** Yalnız Cortex Plus'ın sistem ayarlarını açar. İzinleri değiştirmez. */
  openAppSettings?(): Promise<void>;
  /** K038. Öğrencinin seçtiği net belgesini cihazda tanı. Dosya veya ağ erişimi yok. */
  readReportText?(data: {jpeg:string}): Promise<{text:string}>;
  biometricStatus(): Promise<BiometricStatus>;
  biometricVerify(options: { title?: string; reason?: string; cancelTitle?: string }): Promise<VerifyOutcome>;
  requestReview(): Promise<{ requested: boolean }>;
  mediaUpdate(state: NativeMediaState): Promise<{ native: boolean }>;
  mediaStop(): Promise<void>;
  /** Google ve Apple ile giriş (4 Aralık 2026): iOS dönüş adresini verir, Android tarayıcıyı açar (`opened`). */
  startAuthSession?(options: { url: string; callbackScheme: string }): Promise<AuthSessionResult>;
  /**
   * iPhone'da yerel Apple girişi (10 Aralık 2026, G-2): `nonce` ham nonce'un SHA-256 özetidir. Yalnız yeni iOS
   * sürümünde var; varlığı `nativePluginHasMethod("signInWithApple")` ile sorulur.
   */
  signInWithApple?(options: { nonce: string; scopes: string[] }): Promise<AppleSignInResult>;
  /**
   * Android'de uzaktan bildirim kaydı yapılabilir mi (5 Aralık 2026): Firebase ayar dosyası (`google-services.json`)
   * derlemeye girdiyse true. Yoksa kayıt denenmez: Capacitor'un kaydı Firebase'siz uygulamayı çökertir. Bu yöntemi
   * taşımayan eski sürüm de "yok" sayılır.
   */
  pushAvailable?(): Promise<{ available: boolean }>;
  /**
   * Ana ekran widget'ı (L-6, 11 Aralık 2026): verisi yerel tarafa yazılır (Android SharedPreferences, iOS App Group),
   * widget ağa çıkmaz. Yalnız yeni sürümde var; varlığı `nativePluginHasMethod("setWidgetData")` ile sorulur.
   */
  setWidgetData?(data: WidgetPayload): Promise<{ saved: boolean }>;
  clearWidgetData?(): Promise<void>;
  /** K0 (17 Aralık 2026): cihaz kuralı için kimlik (Android ANDROID_ID, iOS identifierForVendor). Yeni sürümde var. */
  getDeviceId?(): Promise<{ id: string }>;
  addListener(event: "mediaAction", handler: (event: NativeMediaEvent) => void): Promise<ListenerHandle>;
};

export const CORTEX_DEVICE_PLUGIN = "CortexDevice";

/**
 * Capacitor eklenti nesnesi her ad için bir yöntem döndürür, `then` dahil. Söz (Promise) bir nesneyle çözülürken
 * JavaScript önce `nesne.then`'e bakar; eklenti `then`'i yerel bir yöntem sanıp çağırır, telefonda "then() is not
 * implemented" ile düşer ve söz hiç çözülmez (10 Aralık 2026, canlı denetimde bulundu: `cortexDevice()` ve yerel
 * hatırlatmalar telefonda sonsuza kadar bekliyordu). Bir eklentiyi sözden geçirmeden önce buradan geçirin: `then`
 * yok sayılır, öbür her ad eklentiye gider.
 */
export function withoutThen<T extends object>(plugin: T): T {
  return new Proxy(plugin, {
    get(target, prop, receiver) {
      if (prop === "then") return undefined;
      return Reflect.get(target, prop, receiver);
    },
  });
}

/**
 * Eklenti bu yöntemi taşıyor mu (10 Aralık 2026)? Capacitor eklenti nesnesi her ada bir işlev döndürdüğü için
 * `plugin.yöntem` her zaman doludur; gerçek liste yerel köprünün eklenti başlıklarındadır
 * (`window.Capacitor.PluginHeaders`). Liste okunamazsa `true` (eski davranış: çağrı denenir, düşerse hata söylenir).
 */
export function nativePluginHasMethod(method: string, pluginName: string = CORTEX_DEVICE_PLUGIN, fallback = true): boolean {
  if (typeof window === "undefined") return false;
  const headers = (window as unknown as { Capacitor?: { PluginHeaders?: unknown } }).Capacitor?.PluginHeaders;
  if (!Array.isArray(headers)) return fallback;
  const plugin = headers.find((entry) => (entry as { name?: unknown })?.name === pluginName) as
    | { methods?: { name?: unknown }[] }
    | undefined;
  if (!plugin || !Array.isArray(plugin.methods)) return false;
  return plugin.methods.some((entry) => entry?.name === method);
}

let loading: Promise<CortexDevicePlugin | null> | null = null;

/** Eklenti (uygulamada ve bu sürüm taşıyorsa); aksi hâlde `null`. Hiçbir zaman atmaz. */
export function cortexDevice(): Promise<CortexDevicePlugin | null> {
  if (!isNativeApp()) return Promise.resolve(null);
  loading ??= import("@capacitor/core")
    .then(({ Capacitor, registerPlugin }) =>
      Capacitor.isPluginAvailable(CORTEX_DEVICE_PLUGIN)
        ? withoutThen(registerPlugin<CortexDevicePlugin>(CORTEX_DEVICE_PLUGIN))
        : null,
    )
    .catch(() => null);
  return loading;
}

/** Testler için: yüklenmiş eklentiyi unutur. */
export function resetCortexDeviceForTests(): void {
  loading = null;
}
