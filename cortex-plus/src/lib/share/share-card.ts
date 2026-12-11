import { WELCOME_CREDITS } from "@/lib/credits/config";

/*
  Paylaşım kartları (11 Aralık 2026, L-3): içeriğin saf modeli. Kart yalnız öğrencinin kendi kaydındaki sayıdan
  kurulur; sayı yoksa ya da anlamsızsa (`shareCardFor` null) kart hiç sunulmaz. Çizim `paint-share-card.ts`'te,
  tarayıcı işleri `share-card-render.ts` ve `share-image.ts`'te. Ağ isteği ve model yok.

  Kartta okul adı ve e-posta hiçbir zaman yok; ad yalnız öğrenci "Adımı göster" derse ve 18 yaşından büyükse.
*/

export type ShareFormat = "story" | "post";

/** Hikâye 9:16 ve gönderi 4:5 (Instagram'ın önerdiği ölçüler). */
export const SHARE_SIZES: Record<ShareFormat, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
};

export const SHARE_FORMAT_LABEL: Record<ShareFormat, string> = {
  story: "Hikâye",
  post: "Gönderi",
};

/** "Üst üste" ancak iki günden sonra anlam taşır; tek günlük seri kart olmaz. */
export const STREAK_SHARE_MIN = 2;
/** "Yeni seviye": 1. seviye başlangıçtır, kart 2. seviyeden itibaren. */
export const LEVEL_SHARE_MIN = 2;

export type ShareCardInput =
  | { kind: "streak"; days: number | null | undefined }
  | { kind: "level"; level: number | null | undefined; stars: number | null | undefined }
  | { kind: "exam"; prepTitle: string | null | undefined; baseline: number | null | undefined; score: number | null | undefined }
  | { kind: "activity"; activity: string | null | undefined; correct: number | null | undefined; total: number | null | undefined; topic: string | null | undefined };

export type ShareCardKind = ShareCardInput["kind"];

/** Başlık parçası: `italic` serif italik vurgu (tasarımdaki "*üst üste.*"). */
export type ShareTitlePart = { text: string; italic?: boolean };

export type ShareCard = {
  kind: ShareCardKind;
  /** Üstte mono, büyük harfli satır (etkinlik türü, hazırlık adı, "YENİ SEVİYE"). */
  kicker: string | null;
  /** Büyük sayının solunda beyaz söz ("Seviye") ya da gri başlangıç ("42 →"). */
  lead: { text: string; tone: "white" | "muted" } | null;
  /** Kurdele gradyanıyla çok büyük yazılan sayı. */
  big: string;
  /** Sayının altındaki başlık (italik vurgulu parça içerebilir). */
  title: ShareTitlePart[] | null;
  /** Gövde satırı. */
  body: string | null;
  /** Ekran okuyucu ve paylaşım metni için düz cümle. */
  summary: string;
  /** Kayıt dosyasının adı (Türkçe harfsiz). */
  fileStem: string;
};

const trNumber = (value: number) => value.toLocaleString("tr-TR");

function wholeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) ? value : null;
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Mono satır Türkçe büyük harfle ("ı" → "I", "i" → "İ"). */
export function monoCaps(text: string): string {
  return text.toLocaleUpperCase("tr-TR");
}

/**
 * Kartın içeriği; kayıt yoksa ya da sayı anlamsızsa null (kart sunulmaz). Kod yalnız biçimlendirir, sayı uydurmaz.
 */
export function shareCardFor(input: ShareCardInput): ShareCard | null {
  switch (input.kind) {
    case "streak": {
      const days = wholeNumber(input.days);
      if (days == null || days < STREAK_SHARE_MIN) return null;
      return {
        kind: "streak",
        kicker: null,
        lead: null,
        big: trNumber(days),
        title: [{ text: "gün " }, { text: "üst üste.", italic: true }],
        body: "Her gün bir adım. Bugün de çalıştım.",
        summary: `${days} gün üst üste çalıştım.`,
        fileStem: `cortex-plus-seri-${days}`,
      };
    }
    case "level": {
      const level = wholeNumber(input.level);
      const stars = wholeNumber(input.stars);
      if (level == null || level < LEVEL_SHARE_MIN || stars == null || stars < 1) return null;
      return {
        kind: "level",
        kicker: "YENİ SEVİYE",
        lead: { text: "Seviye", tone: "white" },
        big: trNumber(level),
        title: null,
        body: `${trNumber(stars)} yıldız topladım.`,
        summary: `Seviye ${level}: ${trNumber(stars)} yıldız topladım.`,
        fileStem: `cortex-plus-seviye-${level}`,
      };
    }
    case "exam": {
      const baseline = wholeNumber(input.baseline);
      const score = wholeNumber(input.score);
      const prep = cleanText(input.prepTitle, 48);
      if (baseline == null || score == null || !prep) return null;
      if (baseline < 0 || baseline > 100 || score < 0 || score > 100 || score <= baseline) return null;
      const diff = score - baseline;
      return {
        kind: "exam",
        kicker: monoCaps(prep),
        lead: { text: `${baseline} →`, tone: "muted" },
        big: String(score),
        title: [{ text: `+${diff} puan. ` }, { text: "Oldu.", italic: true }],
        body: `Başlangıç seviyem ${baseline} idi; sınavdan ${score} aldım.`,
        summary: `Başlangıç seviyem ${baseline} idi; sınavdan ${score} aldım (+${diff} puan).`,
        fileStem: `cortex-plus-sinav-${score}`,
      };
    }
    case "activity": {
      const correct = wholeNumber(input.correct);
      const total = wholeNumber(input.total);
      const activity = cleanText(input.activity, 32);
      if (correct == null || total == null || !activity) return null;
      if (total < 1 || correct < 1 || correct > total) return null;
      const topic = cleanText(input.topic, 70);
      return {
        kind: "activity",
        kicker: monoCaps(activity),
        lead: null,
        big: `${correct}/${total}`,
        title: null,
        body: topic,
        summary: `${activity}: ${total} sorudan ${correct} doğru${topic ? ` (${topic})` : ""}.`,
        fileStem: `cortex-plus-sonuc-${correct}-${total}`,
      };
    }
    default:
      return null;
  }
}

/** Kartın altındaki mono satır; hediye sayısı kredi tablosundan. */
export const SHARE_FOOTER_TITLE = "Sen de başla";
export function shareFooterLine(): string {
  return `CORTEXPLUS.APP · ${WELCOME_CREDITS} KREDİ HEDİYE`;
}

/** Davet kodunun kabul edilen biçimi (kayıtta okunan kodla aynı ölçü). */
const REF_CODE = /^[A-Za-z0-9_-]{4,40}$/;
export function validReferralCode(code: unknown): code is string {
  return typeof code === "string" && REF_CODE.test(code);
}

/** QR'ın gittiği adres: ana sayfa + davet kodu (uygulamada kayda, web'de tanıtım sayfasına; kod kayıtta okunur). */
export function shareInviteUrl(origin: string, code: string | null | undefined): string {
  const base = origin.replace(/\/+$/, "");
  return validReferralCode(code) ? `${base}/?ref=${encodeURIComponent(code)}` : `${base}/`;
}

/** Karttaki ad: yalnız ilk ad, en çok 24 harf; e-posta ya da boş ad yazılmaz. */
export function shareDisplayName(fullName: string | null | undefined): string | null {
  if (typeof fullName !== "string") return null;
  const text = fullName.replace(/\s+/g, " ").trim();
  if (!text || text.includes("@")) return null;
  const first = text.split(" ")[0]!;
  if (!/\p{L}/u.test(first)) return null;
  const word = first.length > 24 ? first.slice(0, 24) : first;
  return word.charAt(0).toLocaleUpperCase("tr-TR") + word.slice(1);
}

/** Etkinlik türünün karttaki adı; listede olmayan tür (puansız) kart almaz. */
const ACTIVITY_LABEL: Record<string, string> = {
  lesson: "Ders",
  quiz: "Konu testi",
  true_false: "Doğru/Yanlış",
  qa: "Soru-Cevap Turu",
  oral: "Sözlü sınav",
  spaced: "Kartlarla tekrar",
  flashcards: "Kartlar",
  gaps: "Zayıf nokta",
  focused: "Odaklı pratik",
  final_check: "Son kontrol",
};
export function activityShareLabel(kind: string | null | undefined): string | null {
  return kind ? (ACTIVITY_LABEL[kind] ?? null) : null;
}

/** Paylaşım metni (görselin yanında giden kısa satır). */
export function shareCaption(card: ShareCard): string {
  return `${card.summary} Cortex Plus ile çalışıyorum.`;
}

/** Dosya adı (Türkçe harfsiz, uzantılı). */
export function shareFileName(card: ShareCard, format: ShareFormat): string {
  return `${card.fileStem}-${format === "story" ? "hikaye" : "gonderi"}.png`;
}
