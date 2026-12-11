"use client";

import { isNativeApp, nativeShare } from "@/lib/platform/native";
import { nativePluginHasMethod } from "@/lib/platform/native-device";

/*
  Kart görselinin paylaşımı (11 Aralık 2026, L-3; ürün sahibinin onayıyla @capacitor/share + @capacitor/filesystem).

  - Uygulamada: PNG önbellek klasörüne yazılır (izin istemez; Android'de Share önbellekten paylaşır), telefonun
    paylaşım ekranı açılır, dosya sonra silinir. Hemen silinmez: Android'de alıcı uygulama dosyayı seçiciden sonra
    okuyabilir; dosya bir sonraki paylaşımda ya da iki dakika sonra silinir (önbelleği zaten işletim sistemi de boşaltır).
  - Eklentiyi taşımayan eski uygulama sürümünde görsel değil davet bağlantısı paylaşılır.
  - Web'de: tarayıcı dosya paylaşabiliyorsa paylaşım ekranı, yoksa PNG indirilir.
*/

export type ShareImageOutcome = "shared" | "cancelled" | "downloaded" | "link" | "unavailable";

const LAST_FILE_KEY = "cp:share-card:last-file";
const DELETE_AFTER_MS = 120_000;

function isCancel(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  return /abort|cancel/i.test(message);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result ?? "");
      const comma = value.indexOf(",");
      resolve(comma >= 0 ? value.slice(comma + 1) : value);
    };
    reader.onerror = () => reject(reader.error ?? new Error("read_failed"));
    reader.readAsDataURL(blob);
  });
}

function rememberFile(path: string | null) {
  try {
    if (path) window.localStorage.setItem(LAST_FILE_KEY, path);
    else window.localStorage.removeItem(LAST_FILE_KEY);
  } catch {
    // Depolama kapalı: önbellekteki dosyayı işletim sistemi temizler.
  }
}

function lastFile(): string | null {
  try {
    return window.localStorage.getItem(LAST_FILE_KEY);
  } catch {
    return null;
  }
}

/** Uygulama görseli paylaşabilir mi (eski sürümde Filesystem eklentisi yok). */
export function nativeImageShareAvailable(): boolean {
  return nativePluginHasMethod("writeFile", "Filesystem") && nativePluginHasMethod("share", "Share");
}

async function shareNative(blob: Blob, fileName: string, caption: string): Promise<ShareImageOutcome> {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
  ]);
  const remove = (path: string) =>
    Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => undefined);
  const previous = lastFile();
  if (previous) await remove(previous);
  const data = await blobToBase64(blob);
  const written = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache });
  rememberFile(fileName);
  try {
    await Share.share({ title: "Cortex Plus", text: caption, files: [written.uri], dialogTitle: "Kartı paylaş" });
    return "shared";
  } catch (error) {
    if (isCancel(error)) return "cancelled";
    throw error;
  } finally {
    setTimeout(() => {
      void remove(fileName).then(() => {
        if (lastFile() === fileName) rememberFile(null);
      });
    }, DELETE_AFTER_MS);
  }
}

function download(blob: Blob, fileName: string): ShareImageOutcome {
  if (typeof document === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) return "unavailable";
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return "downloaded";
}

/**
 * Kartı paylaşır. `inviteUrl` yalnız görsel paylaşılamayan eski uygulama sürümünde bağlantı olarak gider.
 */
export async function shareCardImage(
  blob: Blob,
  options: { fileName: string; caption: string; inviteUrl: string },
): Promise<ShareImageOutcome> {
  const { fileName, caption, inviteUrl } = options;
  if (isNativeApp()) {
    if (!nativeImageShareAvailable()) {
      const outcome = await nativeShare({ title: "Cortex Plus", text: caption, url: inviteUrl });
      if (outcome === "shared" || outcome === "copied") return "link";
      return outcome === "cancelled" ? "cancelled" : "unavailable";
    }
    try {
      return await shareNative(blob, fileName, caption);
    } catch {
      return "unavailable";
    }
  }
  if (typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof File !== "undefined") {
    const file = new File([blob], fileName, { type: "image/png" });
    let canShareFiles = false;
    try {
      canShareFiles = typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
    } catch {
      canShareFiles = false;
    }
    if (canShareFiles) {
      try {
        await navigator.share({ files: [file], title: "Cortex Plus", text: caption });
        return "shared";
      } catch (error) {
        if (isCancel(error)) return "cancelled";
      }
    }
  }
  return download(blob, fileName);
}

export const SHARE_OUTCOME_COPY: Record<ShareImageOutcome, string | null> = {
  shared: null,
  cancelled: null,
  downloaded: "Kart indirildi.",
  link: "Uygulamanın bu sürümü görsel paylaşamıyor; davet bağlantını paylaştık. Uygulamayı güncelleyince kartı da paylaşabilirsin.",
  unavailable: "Kart paylaşılamadı. Bir daha dene.",
};
