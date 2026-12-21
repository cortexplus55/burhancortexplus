"use client";

import { LARGE_UPLOAD_MAX_BYTES, SMALL_UPLOAD_MAX_BYTES } from "@/lib/documents/upload-accept";
import { withoutThen } from "@/lib/platform/native-device";
import { isNativeApp } from "@/lib/platform/native";
import { withTimeout } from "@/lib/platform/with-timeout";

export const SHARE_DRAFT_EVENT = "cp:teacher-share-draft";
const CHUNK = 128 * 1024;
const TYPES = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
type ShareMime = keyof typeof TYPES;
export type ShareItem = { id: string; mime: ShareMime; size: number; remainingMs?: number };

export type ShareBridge = {
  peek(): Promise<unknown>;
  read(options: { id: string; offset: number }): Promise<{ data: string }>;
  discard(options: { id: string }): Promise<void>;
  addListener(event: "received", fn: () => void): Promise<{ remove(): Promise<void> }>;
};

let loading: Promise<ShareBridge | null> | undefined;

export function shareBridge(): Promise<ShareBridge | null> {
  if (!isNativeApp()) return Promise.resolve(null);
  loading ??= import("@capacitor/core")
    .then(({ Capacitor, registerPlugin }) =>
      Capacitor.isPluginAvailable("CortexShare") ? withoutThen(registerPlugin<ShareBridge>("CortexShare")) : null,
    )
    .catch(() => null);
  return loading;
}

/** Kaynak uygulamanın ad, yol ve bağlantıları asla web katmanına taşınmaz. */
export function sharedItem(value: unknown): ShareItem | null {
  if (!value || typeof value !== "object") return null;
  const { id, mime, size, remainingMs } = value as Partial<ShareItem>;
  if (typeof id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  if (typeof mime !== "string" || !Object.hasOwn(TYPES, mime)) return null;
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 12) return null;
  if (size > (mime === "application/pdf" ? LARGE_UPLOAD_MAX_BYTES : SMALL_UPLOAD_MAX_BYTES)) return null;
  if (remainingMs === undefined) return { id, mime, size };
  if (!Number.isSafeInteger(remainingMs) || remainingMs <= 0 || remainingMs > 600_000) return null;
  return { id, mime, size, remainingMs };
}

function matches(type: ShareMime, binary: string) {
  switch (type) {
    case "application/pdf": return binary.startsWith("%PDF-");
    case "image/jpeg": return binary.startsWith("\xff\xd8\xff");
    case "image/png": return binary.startsWith("\x89PNG\r\n\x1a\n");
    case "image/webp": return binary.startsWith("RIFF") && binary.slice(8, 12) === "WEBP";
  }
}

/** Yalnız öğrencinin dokunuşundan sonra, küçük parçalarla. Bu yolda ağ veya kredi işlemi yok. */
export async function sharedDraft(
  bridge: ShareBridge,
  item: ShareItem,
  signal: AbortSignal,
): Promise<File> {
  if (!sharedItem(item)) throw new Error("invalid_item");
  const parts: BlobPart[] = [];
  for (let offset = 0; offset < item.size; offset += CHUNK) {
    if (signal.aborted) throw new Error("cancelled");
    const part = await withTimeout(bridge.read({ id: item.id, offset }), 10_000, null);
    if (signal.aborted || typeof part?.data !== "string" || part.data.length > 4 * Math.ceil(CHUNK / 3)) {
      throw new Error("invalid_chunk");
    }
    const binary = atob(part.data);
    if (binary.length !== Math.min(CHUNK, item.size - offset) || (offset === 0 && !matches(item.mime, binary))) {
      throw new Error("unexpected_content");
    }
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    parts.push(bytes);
  }
  const base = item.mime === "application/pdf" ? "Paylaşılan not" : "Paylaşılan fotoğraf";
  return new File(parts, base + "." + TYPES[item.mime], { type: item.mime });
}

// Yalnız o anda hazır olan öğretmen taslağı kabul ederse dosya geçici kutudan çıkarılır.
export function offerSharedDraft(file: File) {
  const event = new CustomEvent<File>(SHARE_DRAFT_EVENT, { cancelable: true, detail: file });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
