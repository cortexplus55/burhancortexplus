"use client";

import type { SolveDone } from "@/lib/solve/solve-client";
import { encodeImage } from "@/lib/upload/compress-image";

/**
 * Soru Çöz'de ekrandaki çözüm sayfa yenilenince kaybolmasın (30 Kasım 2026, stres testi: F5 çözümü siliyor, hak
 * düşmüş soru yeniden çözdürülmek zorunda kalıyordu). Çözüm bu sekmenin oturum deposunda durur (`sessionStorage`:
 * sekme kapanınca gider, sunucuya gitmez); "Yeni Soru Yükle" siler. Fotoğrafın yalnız küçük bir kopyası saklanır
 * (deponun 5 MB sınırı). Depolama kapalıysa (gizli pencere) hiçbir şey yazılmaz, sayfa bugünkü gibi çalışır.
 */
export const SOLVE_SESSION_KEY = "cp:soru-coz:cozum";
/** Bundan eski çözüm geri getirilmez (öğrenci başka bir gün açarsa boş ekran). */
export const SOLVE_SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const THUMB_MAX_SIDE = 720;
const THUMB_QUALITY = 0.72;
const THUMB_MAX_CHARS = 450_000;

export type SavedSolution = {
  v: 1;
  account?: string;
  hintsFirst?: boolean;
  savedAt: number;
  phase: SolveDone;
  text: string;
  image: string | null;
  prepId: string | null;
};

export function saveActiveSolution(entry: Omit<SavedSolution, "v" | "savedAt">, now = Date.now()) {
  const value: SavedSolution = { v: 1, savedAt: now, ...entry, phase: { ...entry.phase, verifying: false } };
  try {
    window.sessionStorage.setItem(SOLVE_SESSION_KEY, JSON.stringify(value));
  } catch {
    // Depo dolu ya da kapalı: fotoğrafsız bir kez daha dene, olmazsa yazma.
    try {
      window.sessionStorage.setItem(SOLVE_SESSION_KEY, JSON.stringify({ ...value, image: null }));
    } catch {
      /* kapalı */
    }
  }
}

export function loadActiveSolution(prepId: string | null, now = Date.now(), account?: string): SavedSolution | null {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(SOLVE_SESSION_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as Partial<SavedSolution>;
    if (saved.account !== account) return null;
    if (saved.v !== 1 || typeof saved.savedAt !== "number" || now - saved.savedAt > SOLVE_SESSION_TTL_MS) return null;
    const phase = saved.phase;
    if (!phase || phase.kind !== "done" || !phase.solution || !Array.isArray(phase.solution.steps)) return null;
    if ((saved.prepId ?? null) !== (prepId ?? null)) return null;
    return {
      v: 1,
      savedAt: saved.savedAt,
      account, hintsFirst: saved.hintsFirst === true,
      phase: { ...phase, verifying: false },
      text: typeof saved.text === "string" ? saved.text : "",
      image: typeof saved.image === "string" && saved.image.startsWith("data:image/") ? saved.image : null,
      prepId: saved.prepId ?? null,
    };
  } catch {
    return null;
  }
}

export function clearActiveSolution() {
  try {
    window.sessionStorage.removeItem(SOLVE_SESSION_KEY);
  } catch {
    /* kapalı */
  }
}

/** Fotoğrafın küçük kopyası (data URL); çözülemezse ya da çok büyükse null. */
export async function solutionThumbnail(file: File): Promise<string | null> {
  const encoded = await encodeImage(file, { maxSide: THUMB_MAX_SIDE, quality: THUMB_QUALITY }).catch(() => null);
  if (!encoded) return null;
  const url = await new Promise<string | null>((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(encoded.blob);
    } catch {
      resolve(null);
    }
  });
  return url && url.length <= THUMB_MAX_CHARS ? url : null;
}
