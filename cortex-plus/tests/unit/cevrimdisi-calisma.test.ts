import { describe, expect, it, vi } from "vitest";
import { interceptNativeOverlay, runNativeBackHandler, setNativeBackHandler } from "@/lib/platform/native-back-intercept";
import { readFileSync } from "node:fs";
import {
  bindOfflineOwner, clearOfflineStudy, offlineSnapshot, addEntry, compactEntry, decryptStudy, encryptStudy, STORAGE_KEY, type OfflineEntry,
} from "../../mobile/www/offline-study.js";

const summary = { kind: "summary" as const, title: "Akşam özeti", lines: ["Not bir", "Not iki"] };
const deck = { kind: "cards" as const, title: "Üçgen", cards: [{ id: "private-id", front: "Ön", back: "Arka" }] };

describe("Cihazdaki çevrimdışı özet ve kartlar", () => {
  it("yalnız görünen metni alır, kullanıcı ve kaynak alanlarını taşımaz", () => {
    const compact = compactEntry({ ...deck, userId: "öğrenci", link: "bağlantı" } as OfflineEntry);
    expect(compact).toEqual({ kind: "cards", title: "Üçgen", cards: [{ front: "Ön", back: "Arka" }] });
    expect(() => compactEntry({ ...summary, lines: [""] })).toThrow();
    expect(() => compactEntry({ ...deck, cards: [] })).toThrow();
  });

  it("aynı kopyayı çoğaltmaz, aynı başlıklı ayrı içeriği ve eski kayıtları korur", () => {
    const once = addEntry([], summary);
    expect(addEntry(once, summary)).toEqual(once);
    expect(addEntry(once, { ...summary, lines: ["Yeni"] })).toHaveLength(2);
    const full = Array.from({ length: 16 }, (_, key) => ({ ...summary, title: String(key) }));
    expect(() => addEntry(full, deck)).toThrow("dolu");
    expect(full).toHaveLength(16);
  });

  it("içeriği ve başlıkları şifreler, doğru parolayla okur ve yanlış parolayla kapalı kalır", async () => {
    const entries = addEntry([summary], deck);
    const phrase = "deneme parolası 234";
    const copy = await encryptStudy(entries, phrase);
    expect(copy.startsWith("v1.")).toBe(true);
    expect(copy).not.toContain("Akşam");
    expect(copy).not.toContain("Üçgen");
    expect(copy).not.toContain(phrase);
    await expect(decryptStudy(copy, phrase)).resolves.toEqual(entries);
    await expect(decryptStudy(copy, "başka bir deneme")).rejects.toThrow("açılamadı");
    await expect(encryptStudy(entries, "kısa")).rejects.toThrow("10 karakter");
    await expect(encryptStudy([{ ...summary, lines: ["a".repeat(120001)] }], phrase)).rejects.toThrow("dolu");
  });

  it("zorunlu çıkıştan sonra B, A’nın kaydını göremez ve kendi çıkışında silemez", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", { Capacitor: {
      async nativePromise(_plugin: string, method: string, options: { key: string; value?: string }) {
        if (method === "set" && options.value) store.set(options.key, options.value);
        if (method === "remove") store.delete(options.key);
        return { value: store.get(options.key) ?? null };
      },
    } });
    const pointer = STORAGE_KEY + ".owner";
    try {
      await bindOfflineOwner("ilk-ogrenci");
      const first = store.get(pointer);
      expect(first).toMatch(/^[a-f0-9]{64}$/);
      store.set(STORAGE_KEY + "." + first, "A kopyası");
      await expect(offlineSnapshot()).resolves.toBe("A kopyası");
      await bindOfflineOwner(null);
      await expect(offlineSnapshot()).resolves.toBeNull();
      await bindOfflineOwner("ikinci-ogrenci");
      await expect(offlineSnapshot()).resolves.toBeNull();
      const other = store.get(pointer);
      expect(other).not.toBe(first);
      store.set(STORAGE_KEY + "." + other, "B kopyası");
      await expect(offlineSnapshot()).resolves.toBe("B kopyası");
      await clearOfflineStudy();
      expect(store.has(STORAGE_KEY + "." + other)).toBe(false);
      expect(store.has(pointer)).toBe(false);
      await bindOfflineOwner("ilk-ogrenci");
      await expect(offlineSnapshot()).resolves.toBe("A kopyası");
      expect(JSON.stringify(Array.from(store))).not.toContain("ogrenci");
    } finally {
      await clearOfflineStudy();
      vi.unstubAllGlobals();
    }
  });

  it("Android geri tuşu önce okuma panelini kapatır, sonra önceki ekrana döner", () => {
    let origin = false;
    setNativeBackHandler(() => { origin = true; return true; });
    const release = interceptNativeOverlay(() => true);
    try {
      expect(runNativeBackHandler()).toBe(true);
      expect(origin).toBe(false);
      release();
      expect(runNativeBackHandler()).toBe(true);
      expect(origin).toBe(true);
    } finally {
      release();
      setNativeBackHandler(null);
    }
  });

  it("Android ilk açılışı yerel sayfa ve tek şifreli anahtarla sınırlar", () => {
    const dir = "android/app/src/main/java/app/cortexplus/mobile/";
    const client = readFileSync(dir + "OfflineStudyClient.java", "utf8");
    expect(client).toContain(STORAGE_KEY);
    expect(client).toContain("https://localhost/offline.html");
    expect(client).toContain("super.shouldInterceptRequest(view, request)");
    expect(client).not.toContain("addJavascriptInterface");
    expect(readFileSync(dir + "MainActivity.java", "utf8")).toContain("new OfflineStudyClient(bridge)");
    expect(readFileSync("src/components/native/native-push-token-field.tsx", "utf8")).toContain("void clearOfflineStudy()");
  });
});
