import { cortexDevice, nativePluginHasMethod } from "@/lib/platform/native-device";

/**
 * K0 (17 Aralık 2026): uygulama açılınca cihaz kimliğini bir kez sunucuya gönderir; sunucu özetini `cp_did` çerezine
 * yazar (cihaz başına bir kez kuralı). Yöntemi taşımayan eski sürümde sessizce atlanır. Asla atmaz.
 */
let sent = false;

export async function syncNativeDeviceId(): Promise<void> {
  if (sent) return;
  sent = true;
  try {
    if (!nativePluginHasMethod("getDeviceId")) return;
    const plugin = await cortexDevice();
    const result = await plugin?.getDeviceId?.();
    const id = result?.id?.trim();
    if (!id) return;
    await fetch("/api/app/device", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ id }),
    });
  } catch {
    // Kimlik gönderilemezse web çerezi geçerli kalır.
  }
}

/** Testler için. */
export function resetNativeDeviceIdForTests(): void {
  sent = false;
}
