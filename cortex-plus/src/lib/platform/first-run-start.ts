import { WELCOME_CREDITS } from "@/lib/credits/config";
import type { SourceId } from "@/lib/platform/first-run";

/**
 * İlk açılış akışının "İlk adım" seçimi (10 Aralık 2026, ürün sahibinin kararı). Saf; depo erişimi
 * `first-run-storage.ts`te, ekran `native-onboarding.tsx`te.
 *
 * Hesap açılmadan hiçbir şey yüklenmez ya da üretilmez: akış yalnız seçimi saklar ("Planımı kaydet" anında). Hesap
 * açılıp doğrulanınca (Google girişi ya da onaylı e-posta; 25 Kredi Hediye o an tanımlanır) giriş sonrası açılış işi
 * kendiliğinden başlatır: fotoğrafta kamera açılır, hazır müfredatta kurulum açılır, dosyada seçici tek dokunuşla
 * açılır (tarayıcı dosya seçiciyi dokunuşsuz açtırmaz). Seçilen sayfalar bildiğimiz yükleme hattına girer
 * (`holdGuestDocuments` → kurulumun materyal adımı, orada kendiliğinden eklenir).
 *
 * Kayıt yalnız yeni hesaba uygulanır: seçim, hesap açılmadan önce saklanır; hesabı seçimden önce açılmış biri (aynı
 * telefonda var olan hesabıyla giriş yapan) bu kaydı görmez, kayıt silinir. Yedi gün sonra kendiliğinden düşer.
 */

export const FIRST_RUN_START_KEY = "cp.native.first-run.start.v1";
export const FIRST_RUN_START_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Saat farkı payı: hesap, seçimin saklandığı andan en çok bu kadar önce açılmış görünebilir. */
export const FIRST_RUN_START_CLOCK_SKEW_MS = 10 * 60 * 1000;

export type FirstRunStart = { source: SourceId; savedAt: number; cameraRequested?: true };

const SOURCES: readonly SourceId[] = ["foto", "dosya", "hazir"];

export function isStartSource(value: unknown): value is SourceId {
  return typeof value === "string" && (SOURCES as readonly string[]).includes(value);
}

export function parseFirstRunStart(raw: string | null | undefined, now: number): FirstRunStart | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<FirstRunStart> | null;
    if (!value || !isStartSource(value.source)) return null;
    const savedAt = Number(value.savedAt);
    if (!Number.isFinite(savedAt) || savedAt <= 0) return null;
    if (now - savedAt > FIRST_RUN_START_TTL_MS || savedAt - now > FIRST_RUN_START_CLOCK_SKEW_MS) return null;
    return value.source === "foto" && value.cameraRequested === true
      ? { source: value.source, savedAt, cameraRequested: true }
      : { source: value.source, savedAt };
  } catch {
    return null;
  }
}

/** Seçim bu hesaba mı ait: hesap, seçim saklandıktan sonra (saat payıyla) açılmış olmalı. */
export function startBelongsToAccount(start: FirstRunStart, accountCreatedAt: string | null | undefined): boolean {
  const created = accountCreatedAt ? Date.parse(accountCreatedAt) : Number.NaN;
  if (!Number.isFinite(created)) return false;
  return created >= start.savedAt - FIRST_RUN_START_CLOCK_SKEW_MS;
}

export type StartCopy = { title: string; lead: string; action: string; waiting: string };

const GIFT = `${WELCOME_CREDITS} Kredi Hediye`;

export const START_COPY: Record<SourceId, StartCopy> = {
  foto: {
    title: "Notunun fotoğrafını çekelim",
    lead: "Defter sayfalarını çek; çalışma yolun notundan kurulur.",
    action: "Fotoğraf çek",
    waiting: "fotoğrafın",
  },
  dosya: {
    title: "Notunu yükleyelim",
    lead: "PDF, slayt ya da Word dosyanı seç; çalışma yolun ondan kurulur.",
    action: "Dosyanı seç",
    waiting: "dosyan",
  },
  hazir: {
    title: "Hazır müfredatla başlıyoruz",
    lead: "Dersini seç; konular hazır gelir, ilk dersin hemen açılır.",
    action: "Hazır müfredatı aç",
    waiting: "hazır müfredatın",
  },
};

/** Doğrulanmamış hesaptaki kart. */
export function verifyCopy(source: SourceId): { title: string; body: string } {
  return {
    title: "Önce e-postanı doğrula",
    body: `E-postana gelen bağlantıya dokun. Doğrulanınca hesabına ${GIFT} yüklenir ve ${START_COPY[source].waiting} burada kendiliğinden başlar.`,
  };
}

export const VERIFY_ACTIONS = {
  check: "Doğruladım",
  checking: "Kontrol ediliyor…",
  resend: "E-postayı yeniden gönder",
  later: "Sonra",
  stillUnverified: "Henüz doğrulanmamış görünüyor. Bağlantıya dokunduktan sonra yeniden dene.",
} as const;

/** Doğrulanmamış hesapta kendiliğinden yeniden bakma aralığı (ekran görünürken). */
export const VERIFY_POLL_MS = 5000;
