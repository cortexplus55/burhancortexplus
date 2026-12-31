import { Network } from "@capacitor/network";
import { compactEntry, type DailyBundle } from "../../../mobile/www/offline-study.js";

const WIFI = "İndirmek için Wi-Fi bağlantısı gerekli. Eski kayıtların korundu.";
const FULL = "Paket seçtiğin alana sığmadı. Eski kayıtların korundu.";
const FAILED = "Paket indirilemedi. Önceki kayıtların korundu.";
export const PACK_SIZES = [4, 12, 32] as const;

// Yalnızca açık onaydan sonra çağrılır. Uygulama gizlenirse veya Wi-Fi koparsa istekleri durdur.
export async function downloadDaily(megabytes: number, stopped: AbortSignal): Promise<DailyBundle> {
  if (!PACK_SIZES.some(size => size === megabytes)) throw new Error(FULL);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const wifi = async () => {
    const state = await Network.getStatus().catch(() => null);
    if (stopped.aborted || controller.signal.aborted || !state?.connected || state.connectionType !== "wifi") throw new Error(WIFI);
  };
  await wifi();
  const listener = await Network.addListener("networkStatusChange", state => {
    if (!state.connected || state.connectionType !== "wifi") cancel();
  }).catch(() => null);
  if (!listener) throw new Error(WIFI);
  stopped.addEventListener("abort", cancel);
  try {
    await wifi();
    const res = await fetch("/api/learning/offline-study", { cache: "no-store", signal: controller.signal, redirect: "error" });
    if (!res.ok) throw new Error(FAILED);
    const pack = await res.json() as DailyBundle & { entries: ({ kind: string; tracks?: string[] })[] };
    await wifi();
    if (!pack.entries?.length) throw new Error("Bugün indirilebilecek hazır içerik bulunamadı.");
    if (!/^[a-f0-9]{64}$/.test(pack.owner) || !Array.isArray(pack.entries) || pack.entries.length>16 ||
      pack.entries.filter(entry=>entry.kind==="podcast").length>1) throw new Error(FAILED);
    const entries = pack.entries.map(compactEntry);
    if (entries.some(entry=>!entry.ticket)) throw new Error(FAILED);
    const spoken = pack.entries.find(entry => entry.kind === "podcast") as { tracks?: string[] } | undefined;
    const audio: Uint8Array[] = [];
    // Şifreli metin, yerel kuyruk, sesin şifreleme ve Base64 payı dahil.
    let remaining = Math.floor((megabytes * 1024 * 1024 - 256 * 1024) * 0.75) - 128;
    for (const url of spoken?.tracks ?? []) {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error(FAILED);
      await wifi();
      const stream = await fetch(url, {
        cache: "no-store", signal: controller.signal, redirect: "error", credentials: "omit", referrerPolicy: "no-referrer",
      });
      if (!stream.ok || !stream.body) throw new Error(FAILED);
      remaining -= 4;
      if (Number(stream.headers.get("content-length")) > remaining) throw new Error(FULL);
      const reader = stream.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        remaining -= value.byteLength;
        if (remaining < 0) throw new Error(FULL);
        chunks.push(value);
      }
      if (!size) throw new Error(FAILED);
      const track = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { track.set(chunk, offset); offset += chunk.length; }
      audio.push(track);
    }
    await wifi();
    if (spoken && !audio.length) throw new Error(FAILED);
    return { owner: pack.owner, entries, today: pack.today, missingAudio: pack.missingAudio, audio };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (controller.signal.aborted || reason === WIFI) throw new Error(WIFI);
    if (reason === FULL || reason === "Bugün indirilebilecek hazır içerik bulunamadı.") throw error;
    throw new Error(FAILED);
  } finally {
    cancel();
    stopped.removeEventListener("abort", cancel);
    await listener.remove().catch(() => undefined);
  }
}
