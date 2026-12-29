"use client";

import { useRef, useState } from "react";
import { isCompressibleImage } from "@/lib/upload/compress-image";
import { usePhotoTray } from "@/lib/upload/use-photo-tray";
import { PhotoPageTray } from "./photo-page-tray";

// Aynı fotoğraf farklı adla da seçilebilir. Yalnız aynı boydaki dosyaları,
// telefon belleğine bütün seçimi almadan, küçük parçalar halinde karşılaştır.
async function samePhoto(a: File, b: File) {
  if (a.size !== b.size) return false;
  if (a === b) return true;
  const chunk = 64 * 1024;
  for (let offset = 0; offset < a.size; offset += chunk) {
    const [left, right] = await Promise.all([a, b].map(async file =>
      new Uint8Array(await file.slice(offset, offset + chunk).arrayBuffer())));
    if (left!.some((value, i) => value !== right![i])) return false;
  }
  return true;
}

export async function prepareRepairPhotos(files: File[], pages: number[]) {
  if (files.length !== pages.length || !files.length) {
    return { error: `Eksik sayfalar için ${pages.length} fotoğraf seç.` };
  }
  const named = new Map<number, File>();
  for (const [i, file] of files.entries()) {
    if (!file.size || !file.type.startsWith("image/") || !isCompressibleImage(file)) {
      return { error: "Her sayfa için okunabilir bir fotoğraf seç." };
    }
    for (let j = 0; j < i; j++) {
      if (await samePhoto(file, files[j]!)) {
        return { error: "Aynı fotoğrafı birden fazla kez seçtin. Her sayfa için ayrı bir fotoğraf seç." };
      }
    }
    const number = /^(?:(?:sayfa|page)[ _-]*)?(\d+)\.[^.]+$/i.exec(file.name);
    if (number) named.set(Number(number[1]), file);
  }
  // Yalnız bütün dosya adları tam eşleşirse sırala. Kamera adları sayfa
  // numarası değildir. İki durumda da öğrenci fotoğrafları görüp onaylar.
  const ordered = pages.every(page => named.has(page)) ? pages.map(page => named.get(page)!) : files;
  return { files: ordered };
}

export function RepairPhotoPicker({ pages, busy, onUpload }: {
  pages: number[];
  busy: boolean;
  onUpload: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const tray = usePhotoTray();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const open = () => input.current?.click();
  async function select(added: File[]) {
    if (!added.length || busy || checking) return;
    setChecking(true);
    setError("");
    try {
      const result = await prepareRepairPhotos([...tray.pages.map(p => p.file), ...added], pages);
      if (!result.files) return setError(result.error);
      tray.clear();
      tray.add(result.files);
    } catch {
      setError("Fotoğraflar açılamadı. Lütfen yeniden seç.");
    } finally {
      setChecking(false);
    }
  }
  return (
    <>
      <input ref={input} hidden type="file" accept="image/*" multiple disabled={busy || checking}
        onChange={event => {
          const added = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          void select(added);
        }} />
      {error ? <p role="alert" className="apw-card-hint">{error}</p> : null}
      {tray.pages.length ? (
        <PhotoPageTray tray={tray} repairPages={pages} busy={busy || checking} onAddPage={open} onUpload={onUpload} />
      ) : (
        <button type="button" className="apw-ghost" disabled={busy || checking} onClick={open}>
          {checking ? "Fotoğraflar kontrol ediliyor…" : `${pages.length} sayfayı yeniden yükle`}
        </button>
      )}
    </>
  );
}
