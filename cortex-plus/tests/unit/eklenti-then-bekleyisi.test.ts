import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/*
 * 10 Aralık 2026: Capacitor eklenti nesnesi her ad için bir yöntem döndürür, `then` dahil. Söz bir eklentiyle
 * çözülürken JavaScript `then`'i çağırır; telefonda bu yöntem yoktur, çağrı düşer ve söz hiç çözülmez. `cortexDevice()`
 * (kilit, değerlendirme, ses denetimleri, uygulama içi giriş, bildirim kaydı) ve yerel hatırlatmalar böyle bekliyordu.
 * Aşağıdaki sahte eklenti telefondaki davranışı taklit eder: `then` çağrısı resolve/reject'i hiç çağırmaz.
 */
function capacitorLikePlugin(methods: Record<string, () => unknown>) {
  return new Proxy(
    {},
    {
      get(_, prop) {
        if (typeof prop === "string" && prop in methods) return methods[prop];
        // Bilinmeyen her ad bir "yerel yöntem"; `then` de. Argümanlarını (resolve, reject) yok sayar.
        return () => Promise.reject(new Error(`${String(prop)}() is not implemented on android`)).catch(() => undefined);
      },
    },
  );
}

const settled = <T>(promise: Promise<T>, ms = 200) =>
  Promise.race([promise.then((value) => ({ value })), new Promise((resolve) => setTimeout(() => resolve("asılı"), ms))]);

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@capacitor/core");
  vi.doUnmock("@/lib/platform/native");
});

describe("eklenti sözden geçerken bekleyiş bitmeli", () => {
  it("sahte eklenti gerçekten asılı bırakır (sınamanın kendisi)", async () => {
    const plugin = capacitorLikePlugin({});
    expect(await settled(Promise.resolve(plugin))).toBe("asılı");
  });

  it("withoutThen: söz çözülür, yöntemler eklentiye gider", async () => {
    const { withoutThen } = await import("@/lib/platform/native-device");
    const plugin = capacitorLikePlugin({ ping: () => "pong" });
    const result = (await settled(Promise.resolve(withoutThen(plugin)))) as { value: { ping: () => string } };
    expect(result).not.toBe("asılı");
    expect(result.value.ping()).toBe("pong");
  });

  it("cortexDevice() telefonda çözülür", async () => {
    vi.doMock("@/lib/platform/native", () => ({ isNativeApp: () => true }));
    const plugin = capacitorLikePlugin({ ping: () => "pong" });
    vi.doMock("@capacitor/core", () => ({
      Capacitor: { isPluginAvailable: () => true },
      registerPlugin: () => plugin,
    }));
    const { cortexDevice, resetCortexDeviceForTests } = await import("@/lib/platform/native-device");
    resetCortexDeviceForTests();
    const result = await settled(cortexDevice());
    expect(result).not.toBe("asılı");
    expect((result as { value: { ping: () => string } }).value.ping()).toBe("pong");
  });

  it("eklentiyi sözden geçiren iki yer de sarmalayıcıyı kullanır", () => {
    const read = (file: string) => readFileSync(join(__dirname, "..", "..", file), "utf8");
    expect(read("src/lib/platform/native-device.ts")).toMatch(/withoutThen\(registerPlugin<CortexDevicePlugin>/);
    expect(read("src/lib/platform/native-reminders.ts")).toMatch(
      /return withoutThen\(\(await import\("@capacitor\/local-notifications"\)\)\.LocalNotifications\);/,
    );
  });
});
