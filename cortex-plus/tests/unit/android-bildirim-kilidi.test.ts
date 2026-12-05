import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Android bildirim kilidi (5 Aralık 2026, mağaza hazırlığı). Capacitor'un `PushNotifications.register()`ı Android'de
 * Firebase ayarı (`google-services.json`) olmadan uygulamayı kapatıyor: Android 12 ve altında bildirim izni baştan açık
 * olduğu için her açılışta, 13 ve üstünde izin verildiği anda. Kayıt yalnız uygulamanın eklentisi Firebase'in derlemede
 * olduğunu söylerse yapılır; izin isteği (yerel hatırlatmalar için) bundan bağımsız.
 */

const env = vi.hoisted(() => ({ platform: "android" as "android" | "ios" | "web", device: null as unknown }));
const push = vi.hoisted(() => ({
  register: vi.fn(async () => undefined),
  requestPermissions: vi.fn(async () => ({ receive: "granted" })),
  checkPermissions: vi.fn(async () => ({ receive: "granted" })),
  addListener: vi.fn(async () => ({ remove: async () => undefined })),
}));

vi.mock("@/lib/platform/native", () => ({ isNativeApp: () => env.platform !== "web", getNativePlatform: () => env.platform }));
vi.mock("@/lib/platform/native-device", () => ({ cortexDevice: async () => env.device }));
vi.mock("@capacitor/push-notifications", () => ({ PushNotifications: push }));
vi.mock("@capacitor/preferences", () => ({ Preferences: { get: async () => ({ value: null }), set: async () => undefined, remove: async () => undefined } }));

async function load() {
  vi.resetModules();
  return import("@/lib/platform/native-push");
}

beforeEach(() => {
  push.register.mockClear();
  push.requestPermissions.mockClear();
  env.platform = "android";
  env.device = null;
});

describe("uzaktan bildirim kaydı kilidi", () => {
  it("Android'de Firebase yokken açılışta kayıt denenmez (izin baştan açık olsa da)", async () => {
    env.device = { pushAvailable: async () => ({ available: false }) };
    const { initNativePush, pushRegistrable } = await load();
    expect(await pushRegistrable()).toBe(false);
    await initNativePush(() => undefined);
    expect(push.register).not.toHaveBeenCalled();
  });

  it("eklentisi bu yöntemi taşımayan eski sürümde de denenmez", async () => {
    env.device = {};
    const { initNativePush } = await load();
    await initNativePush(() => undefined);
    expect(push.register).not.toHaveBeenCalled();
  });

  it("izin yine istenir ve verilir (yerel hatırlatmalar için); kayıt yalnız Firebase varken", async () => {
    env.device = { pushAvailable: async () => ({ available: false }) };
    let mod = await load();
    expect(await mod.requestPushPermission()).toBe(true);
    expect(push.requestPermissions).toHaveBeenCalledTimes(1);
    expect(push.register).not.toHaveBeenCalled();

    env.device = { pushAvailable: async () => ({ available: true }) };
    mod = await load();
    expect(await mod.requestPushPermission()).toBe(true);
    expect(push.register).toHaveBeenCalledTimes(1);
  });

  it("Firebase varken açılışta kayıt yenilenir; iOS'ta her zaman (Apple'a gider, çökmez)", async () => {
    env.device = { pushAvailable: async () => ({ available: true }) };
    await (await load()).initNativePush(() => undefined);
    expect(push.register).toHaveBeenCalledTimes(1);

    push.register.mockClear();
    env.platform = "ios";
    env.device = null;
    await (await load()).initNativePush(() => undefined);
    expect(push.register).toHaveBeenCalledTimes(1);
  });

  it("kayıt çağrısı yalnız kilitli iki yerde; Android eklentisi google_app_id kaynağına bakar", () => {
    const source = readFileSync("src/lib/platform/native-push.ts", "utf8");
    expect(source.match(/PushNotifications\.register\(\)/g)?.length).toBe(2);
    expect(source).toContain('(await pushPermissionState()) === "granted" && (await pushRegistrable())');
    expect(source).toContain("if (await pushRegistrable()) await PushNotifications.register();");
    const java = readFileSync("android/app/src/main/java/app/cortexplus/mobile/CortexDevicePlugin.java", "utf8");
    expect(java).toContain('getIdentifier("google_app_id", "string", getContext().getPackageName())');
  });
});
