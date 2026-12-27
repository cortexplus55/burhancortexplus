import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadDaily } from "@/lib/platform/offline-daily";
import {
  bindOfflineOwner, clearOfflineStudy, queueOfflineProgress, syncOfflineProgress,
  compactEntry, STORAGE_KEY,
} from "../../mobile/www/offline-study.js";

const connection = vi.hoisted(() => ({ getStatus: vi.fn(), addListener: vi.fn() }));
vi.mock("@capacitor/network", () => ({ Network: connection }));
const wifi = { connectionType: "wifi", connected: true };
const cell = { connectionType: "cellular", connected: true };
const pack = { owner: "a".repeat(64), entries: [{ title: "Bölüm", kind: "podcast", lines: ["Giriş"],
  tracks: ["https://storage.invalid/one", "https://storage.invalid/two"], ticket: "v1." + "c".repeat(60) }] };
const store = new Map<string, string>();
const remove = vi.fn(async () => undefined);

beforeEach(() => {
  vi.resetAllMocks();
  store.clear();
  connection.getStatus.mockResolvedValue(wifi);
  connection.addListener.mockResolvedValue({ remove });
  vi.stubGlobal("window", { Capacitor: {
    async nativePromise(_plugin: string, method: string, options: { key: string; value?: string }) {
      if (method === "set" && options.value) store.set(options.key, options.value);
      if (method === "remove") store.delete(options.key);
      return { value: store.get(options.key) ?? null };
    },
  } });
  vi.stubGlobal("navigator", { onLine: true });
});
afterEach(async () => { await clearOfflineStudy(); vi.unstubAllGlobals(); });

describe("Wi-Fi ile günlük paket", () => {
  it("Wi-Fi doğrulanmadan veya geçersiz sınırla hiçbir indirme başlatmaz", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    connection.getStatus.mockResolvedValue(cell);
    await expect(downloadDaily(4, new AbortController().signal)).rejects.toThrow("Wi-Fi");
    await expect(downloadDaily(128, new AbortController().signal)).rejects.toThrow("sığmadı");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("bağlantı türü değişince devam eden isteği keser", async () => {
    let disconnect: () => void = () => {};
    connection.addListener.mockImplementation(async (_name, listener) => {
      disconnect = () => listener(cell);
      return { remove };
    });
    const fetch = vi.fn().mockImplementation(async () => { disconnect(); return Response.json(pack); });
    vi.stubGlobal("fetch", fetch);
    await expect(downloadDaily(4, new AbortController().signal)).rejects.toThrow("Wi-Fi");
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalled();
  });

  it("belirtilen disk sınırına şifreleme payını da katar", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(pack))
      .mockResolvedValueOnce(new Response("audio", { headers: { "Content-Length": "4000000" } }));
    vi.stubGlobal("fetch", fetch);
    await expect(downloadDaily(4, new AbortController().signal)).rejects.toThrow("sığmadı");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][1]).toMatchObject({ cache: "no-store", credentials: "omit" });
    expect(store.size).toBe(0);
  });

  it("tam ses paketini alır, imzalı adresler kalıcı metne eklenmez", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(pack))
      .mockResolvedValueOnce(new Response("one")).mockResolvedValueOnce(new Response("two"));
    vi.stubGlobal("fetch", fetch);
    const result = await downloadDaily(4, new AbortController().signal);
    expect(result.audio.map(bytes => new TextDecoder().decode(bytes))).toEqual(["one", "two"]);
    expect(JSON.stringify(compactEntry(result.entries[0]))).not.toContain("https:");
  });

  it("uçak modunda bileti bir kez kuyruğa alır ve iki bağlantı dönüşünde tek istek yollar", async () => {
    await bindOfflineOwner("student-a");
    const ticket = pack.entries[0].ticket;
    const fetch = vi.fn(async () => Response.json({ synced: true }));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", { onLine: false });
    await Promise.all([queueOfflineProgress(ticket), queueOfflineProgress(ticket)]);
    await syncOfflineProgress();
    expect(fetch).not.toHaveBeenCalled();
    await bindOfflineOwner("student-b");
    vi.stubGlobal("navigator", { onLine: true });
    await syncOfflineProgress();
    expect(fetch).not.toHaveBeenCalled();
    await bindOfflineOwner("student-a");
    await Promise.all([syncOfflineProgress(), syncOfflineProgress()]);
    await syncOfflineProgress();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("/api/learning/offline-study", expect.objectContaining({ body: JSON.stringify({ ticket }) }));
    expect([...store.keys()].some(key => key.endsWith(".queue"))).toBe(false);
    expect(JSON.stringify([...store])).not.toContain("student");
  });

  it("eşitleme kesilirse kayıt korunur, çıkışta sadece bu hesaptan temizlenir", async () => {
    await bindOfflineOwner("student-a");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await queueOfflineProgress(pack.entries[0].ticket);
    await syncOfflineProgress();
    const key = STORAGE_KEY + "." + store.get(STORAGE_KEY + ".owner") + ".queue";
    expect(store.has(key)).toBe(true);
    await clearOfflineStudy();
    expect(store.has(key)).toBe(false);
  });
});
