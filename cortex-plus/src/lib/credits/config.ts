import type { ActionCode } from "@/lib/env";

/**
 * Merkezi Kredi Sistemi — TEK KAYNAK (3 Aralık 2026, Burhan'ın kararı).
 *
 * Bir işin kaç kredi tuttuğu, belge yükleme kademeleri, paketlerin Paket Kredisi, Ek Kredi paketleri, ödüller ve
 * tahmini üretim süreleri yalnız burada yazılır. Sunucu (`service.ts` → `credit_reserve_amount`), arayüz (üst bardaki
 * kredi göstergesi, "Hangi özellik kaç kredi?" tablosu, `Aç ({X} Kredi)` düğmeleri, yetersiz kredi penceresi) ve
 * pazarlama sayfaları buradan okur. `credit_rules` tablosu yalnız yönetim görünümü için aynadır; göç
 * (`20261203120000_merkezi_kredi_sistemi`) ile bu dosya bekçi testle eşit tutulur.
 *
 * İki havuz:
 *   - Paket Kredisi (`period_credits`): aboneliğe bağlı, paket yenilenince yeni paketin kredisiyle yenilenir, süresi
 *     dolunca 0'lanır.
 *   - Ek Kredi (`bonus_topup_credits`): süresiz; hoş geldin hediyesi, satın alınan Ek Kredi paketi ve ödüller.
 * Harcama sırası: önce Paket Kredisi, yetmezse Ek Kredi. Üretim kaydedilmeden düşerse kesinti aynı havuzlara döner.
 *
 * Paket bazlı özellik kilidi YOK: kredisi yeten herkes (25 Kredi Hediye ile gelen yeni kullanıcı dahil) her özelliği
 * kullanır. Kurucu ve yönetici sınırsız (SQL `deduct_user_credits`, "Ücretsiz gibi gör" açıkken kendi cüzdanından).
 */

/** Doğrulanmış hesaba (Google ya da onaylı e-posta) bir kez tanımlanan hediye. SQL `welcome_credit_amount()` ile eşit. */
export const WELCOME_CREDITS = 25;

/**
 * Özellik tarifesi (kredi). Listede olmayan ama üründe olan işler Burhan'ın 3 Aralık kararıyla en yakın türe eşlendi:
 * Adımı farklı anlat 1, İki şık ipucu ve ikiz soru 0, düello / Soru-Cevap / odaklı pratik / son kontrol / zayıf nokta /
 * tanı testi 4, kartlarla tekrar 3, resimli Video ders 20. Öğretmenin yanıtını sesli okuma sohbet gibi 1.
 */
export const CREDIT_COSTS_V1 = {
  /** Sohbet / Eğitmene Sor (mesaj başı; /ogretmen ve ders içi). */
  chat_message: 1,
  /** Ders adımını farklı anlat (sohbet gibi). */
  step_reexplain: 1,
  /** Öğretmen yanıtını sesli okuma (yanıt başına; sohbet gibi). */
  tutor_speech: 1,
  /** Soru Çöz: soru başına; İpucu Modu ilk çözüme dahil. */
  question_solve: 2,
  /** Belgesiz ders yolu planı (yalnız iskelet; hiçbir adım ön-üretilmez). */
  roadmap_without_document: 2,
  /** Ders programı fotoğrafını okuma (L-5): tek çağrı; okunamazsa iade. */
  schedule_photo: 2,
  flashcards: 3,
  true_false: 3,
  cram_sheet: 3,
  spaced_review: 3,
  quiz: 4,
  /** Sözlü Sınav ve Anlatarak Öğren. */
  oral_exam: 4,
  duel: 4,
  /** Soru-Cevap turu, odaklı pratik, son kontrol, zayıf nokta, tanı testi. */
  practice_set: 4,
  /** Ders + Canlı Defter. */
  lesson: 5,
  /** Tahtada anlat (11 Aralık 2026): öğretmen canlı tahtada çizerek, sesli anlatır; sesi dahil. */
  board_lesson: 5,
  sketch_video: 8,
  written_exam: 12,
  /** Podcast (sesi dahil). */
  podcast: 15,
  /** Resimli Video ders (1 Dk Çizimli'den ayrı). */
  video_lesson: 20,
  /** Canlı Sesli Öğretmen: dakika başına; ilk ücretli dakika ilk soru gönderilince başlar. */
  live_voice_minute: 15,
  two_option_hint: 0,
  twin_question: 0,
  exam_radio: 0,
  mood_checkin: 0,
  mistake_review: 0,
  reopen: 0,
  skip_step: 0,
} as const;

/** Bugünkü tarife (bayrak `credit_tariff_v2` kapalıyken). Ekranlar ve tablolar bunu okur. */
export const CREDIT_COSTS = CREDIT_COSTS_V1;

/**
 * K1 (17 Aralık 2026): yeni tarife, yalnız `credit_tariff_v2` bu kullanıcıda açıkken. Paket kredileri ve fiyatlar aynı;
 * değişen kalemler: ders 5 → 6, tahta 5 → 25, podcast 15 → 30, resimli video 20 → 40. Sesli okuma her başlayan
 * 150 karakter için 1 (`tutorSpeechCreditsV2`), taranmış/fotoğraf belge her başlayan 3 sayfa için 1, en az 2
 * (`scannedDocumentCreditsV2`), iki şık ipucu ve ikiz soru günlük ücretsiz haktan sonra 1 (`HINT_DAILY_FREE_V2`).
 */
export const CREDIT_COSTS_V2 = {
  ...CREDIT_COSTS_V1,
  lesson: 6,
  board_lesson: 25,
  podcast: 30,
  video_lesson: 40,
} as const;

export type CreditTariff = "v1" | "v2";

export function creditCostsFor(tariff: CreditTariff): Readonly<Record<FeatureKey, number>> {
  return tariff === "v2" ? CREDIT_COSTS_V2 : CREDIT_COSTS_V1;
}

/** K1: sesli okumada her başlayan 150 karakter 1 kredi. */
export const TUTOR_SPEECH_CHARS_PER_CREDIT_V2 = 150;
export function tutorSpeechCreditsV2(chars: number): number {
  const count = Math.max(0, Math.floor(chars));
  return count === 0 ? 0 : Math.ceil(count / TUTOR_SPEECH_CHARS_PER_CREDIT_V2);
}

/** K1: taranmış ya da fotoğraf belge her başlayan 3 sayfa 1 kredi, en az 2; 150 sayfa sınırı aynı. */
export function scannedDocumentCreditsV2(pages: number): DocumentUploadCost {
  const base = documentUploadCost(pages);
  if (!base.ok) return base;
  return { ...base, credits: Math.max(2, Math.ceil(base.pages / 3)) };
}

/** K1: iki şık ipucu ve ikiz soru günlük ücretsiz hak (ücretli 10, ücretsiz 3); sonrası 1 kredi. */
export const HINT_DAILY_FREE_V2 = { paid: 10, free: 3 } as const;
export const HINT_OVERAGE_CREDITS_V2 = 1;

/** K1: tahta dersinde seslendirilen satır sınırı (bayrak açıkken 80 → 40). */
export const BOARD_AUDIO_MAX_LINES_V2 = 40;

export type FeatureKey = keyof typeof CREDIT_COSTS_V1;

/** Belge yükleme (ders yolu iskeleti dahil): toplam sayfa / fotoğraf sayfası eşdeğerine göre kademeli. */
export const DOCUMENT_UPLOAD_TIERS = [
  { maxPages: 10, credits: 2 },
  { maxPages: 50, credits: 5 },
  { maxPages: 150, credits: 10 },
] as const;

/** Tek seferde yüklenebilecek en çok sayfa; üstü kredi düşmeden reddedilir. */
export const DOCUMENT_MAX_PAGES = 150;

export type DocumentUploadCost =
  | { ok: true; credits: number; pages: number; maxPages: number }
  | { ok: false; error: "DOCUMENT_TOO_LARGE" | "DOCUMENT_EMPTY"; pages: number; maxPages: number };

/** Sayfa sayısından belge kredisi: 1–10 → 2, 11–50 → 5, 51–150 → 10, 151+ → hata (kredi düşmez). */
export function documentUploadCost(pages: number): DocumentUploadCost {
  const count = Math.floor(Number.isFinite(pages) ? pages : 0);
  if (count < 1) return { ok: false, error: "DOCUMENT_EMPTY", pages: Math.max(0, count), maxPages: DOCUMENT_MAX_PAGES };
  const tier = DOCUMENT_UPLOAD_TIERS.find((row) => count <= row.maxPages);
  if (!tier) return { ok: false, error: "DOCUMENT_TOO_LARGE", pages: count, maxPages: DOCUMENT_MAX_PAGES };
  return { ok: true, credits: tier.credits, pages: count, maxPages: tier.maxPages };
}

/** `Belgelerim`'de zaten işlenmiş belgeyi yeniden seçmek: belge ücreti yok (yalnız üretilecek içerik ücretlidir). */
export const SAVED_DOCUMENT_REUSE_CREDITS = 0;

export type PlanCreditGrant = {
  slug: string;
  name: string;
  credits: number;
  days: number;
  priceTry: number;
};

/** Paket Kredisi (`period_credits`). SQL `plans.monthly_allowance` ile eşit (göç 20261203120000). */
export const PLAN_CREDIT_GRANTS: readonly PlanCreditGrant[] = [
  { slug: "plus-haftalik", name: "Sınav Haftası", credits: 350, days: 7, priceTry: 349 },
  { slug: "plus-aylik", name: "Plus", credits: 600, days: 30, priceTry: 599 },
  { slug: "sigma-aylik", name: "Sigma", credits: 2200, days: 30, priceTry: 1999 },
];

/** Satıştan kalkmış yıllık satırlar: elinde olanın Paket Kredisi aylık karşılığıyla aynı. */
export const LEGACY_PLAN_CREDITS: Readonly<Record<string, number>> = {
  "plus-yillik": 600,
  "sigma-yillik": 2200,
};

export function planCredits(slug: string | null | undefined): number | null {
  if (!slug) return null;
  return PLAN_CREDIT_GRANTS.find((plan) => plan.slug === slug)?.credits ?? LEGACY_PLAN_CREDITS[slug] ?? null;
}

/**
 * Mağaza aboneliğinin ücretsiz denemesi (L-2, 11 Aralık 2026). Yalnız Plus aylık; deneme boyunca Paket Kredisi planın
 * gün sayısıyla orantılı (600 × 3 / 30 = 60). Deneme bitip ücretli döneme geçilince planın tam Paket Kredisi yazılır.
 * Sayılar tek kaynak: abonelik ekranı, deneme teklifi, SQL işlevine giden kredi ve hukuki metin buradan okur.
 */
export const STORE_TRIAL_DAYS = 3;
export const STORE_TRIAL_PLAN_SLUG = "plus-aylik";

export function storeTrialCredits(days: number = STORE_TRIAL_DAYS): number {
  const plan = PLAN_CREDIT_GRANTS.find((item) => item.slug === STORE_TRIAL_PLAN_SLUG);
  if (!plan || !Number.isFinite(days) || days <= 0) return 0;
  return Math.max(1, Math.round((plan.credits * days) / plan.days));
}

export type TopupPack = {
  slug: string;
  name: string;
  credits: number;
  priceTry: number;
  /** Mobil mağaza (tüketilebilir ürün) kimliği; mağaza satışı açılınca kullanılır (`store-products.ts`). */
  storeProductId: string;
};

/** Tek seferlik, süresiz Ek Kredi paketleri. SQL `plans` satırları (`ek-kredi-200`, `ek-kredi-600`) ile eşit. */
export const TOPUP_PACKS: readonly TopupPack[] = [
  { slug: "ek-kredi-200", name: "200 Ek Kredi", credits: 200, priceTry: 199, storeProductId: "ek_kredi_200" },
  { slug: "ek-kredi-600", name: "600 Ek Kredi", credits: 600, priceTry: 599, storeProductId: "ek_kredi_600" },
];

/** Ödüller (Ek Kredi'ye). Burhan'ın 3 Aralık kararı; SQL'deki sabitlerle eşit. */
export const REWARD_CREDITS = {
  /** Davet: iki tarafa (davet eden en çok 3 davetten). SQL `grant_referral_gift`. */
  referral: 25,
  /** Sınıfla paylaş → arkadaş 1. ünitenin testini bitirince paylaşana. SQL `claim_clone_referral_reward`. */
  classClone: 10,
  /** Soruda geçerli hata bildirimi (günde en çok 3). */
  questionReport: 2,
} as const;

/**
 * K3 (17 Aralık 2026, bayrak `referral_v2`): davetli ilk dersini bitirince iki tarafa 15; davetli ilk kez paket alınca
 * davet edene 300 (ayda en çok 10 ödemeli davet; iade edilirse geri alınır). SQL göçü 20261217140000.
 */
export const REFERRAL_V2 = { lessonEach: 15, firstPayment: 300, monthlyPaidCap: 10 } as const;

/** Canlı Sesli Öğretmen faturalaması. */
export const LIVE_VOICE_BILLING = {
  minuteCredits: CREDIT_COSTS.live_voice_minute,
  /** Bağlantı bu süre dolmadan koparsa ilk dakika iade edilir. */
  graceSeconds: 5,
  /** Sonraki dakikaya bakiye yetmezse bitişten bu kadar önce nazik uyarı. */
  warnSecondsBeforeEnd: 15,
  minuteSeconds: 60,
} as const;

/**
 * Eylem kodu → özellik. Belge kodları kademelidir: tutar `documentUploadCost`'tan gelir (çağıran `amount` verir).
 * `null` = kredisiz iş.
 */
export const ACTION_FEATURE: Readonly<Record<ActionCode, FeatureKey | "document_upload" | null>> = {
  AI_CHAT_STANDARD: "chat_message",
  AI_CHAT_ADVANCED: "chat_message",
  AI_CHAT_PARENT: null,
  VOICE_TURN: "chat_message",
  AUDIO_SYNTHESIZE: "tutor_speech",
  IMAGE_SOLUTION: "question_solve",
  DOCUMENT_UPLOAD: "document_upload",
  DOCUMENT_PAGE_PROCESS: "document_upload",
  DOCUMENT_SCAN_PAGE: null,
  ROADMAP_CREATE: "roadmap_without_document",
  FLASHCARD_GENERATE: "flashcards",
  TRUE_FALSE_GENERATE: "true_false",
  CRAM_SHEET_GENERATE: "cram_sheet",
  SPACED_REVIEW_GENERATE: "spaced_review",
  QUIZ_GENERATE: "quiz",
  ORAL_EXAM_GENERATE: "oral_exam",
  DUEL_GENERATE: "duel",
  PRACTICE_SET_GENERATE: "practice_set",
  SCHEDULE_PHOTO_READ: "schedule_photo",
  STUDY_PLAN_GENERATE: "lesson",
  BOARD_LESSON_GENERATE: "board_lesson",
  DOCUMENT_SUPPLEMENT_GENERATE: "lesson",
  POOL_LESSON_VIEW: "lesson",
  POOL_CARDS: "flashcards",
  POOL_QUIZ: "quiz",
  STEP_REEXPLAIN: "step_reexplain",
  SKETCH_VIDEO_GENERATE: "sketch_video",
  PRACTICE_EXAM_GENERATE: "written_exam",
  PRACTICE_EXAM_GRADE: null,
  PODCAST_GENERATE: "podcast",
  REALTIME_VOICE_MINUTE: "live_voice_minute",
  VIDEO_GENERATE: "video_lesson",
  EXPORT_PDF: null,
};

/** Bir eylemin özellik anahtarı (defterin `feature_key`'i). */
export function featureForAction(code: ActionCode): FeatureKey | "document_upload" | null {
  return ACTION_FEATURE[code] ?? null;
}

/**
 * Bir eylemin kredisi. Soru çözümünde `quantity` soru sayısıdır; belge kodunda `quantity` sayfa sayısıdır
 * (kademe; 150'yi aşan belge için `null` — çağıran kredi düşmeden reddeder). Öteki işlerde `quantity` yok sayılır:
 * tarife iş başınadır.
 */
export function actionCreditCost(code: ActionCode, quantity = 1, tariff: CreditTariff = "v1"): number | null {
  const feature = featureForAction(code);
  if (feature === null) return 0;
  if (feature === "document_upload") {
    const cost = documentUploadCost(quantity);
    return cost.ok ? cost.credits : null;
  }
  const unit = creditCostsFor(tariff)[feature];
  if (feature === "question_solve") return unit * Math.min(Math.max(Math.trunc(quantity) || 1, 1), 20);
  return unit;
}

/** Hızlı adım sayfa içinde beklenir; uzun adım kalıcı arka plan işidir (sayfadan ayrılınca iptal olmaz). */
export type GenerationPace = "fast" | "long";

export type FeatureEstimate = { pace: GenerationPace; minSeconds: number; maxSeconds: number };

/** Gerçekçi ortalama bekleme (canlı ölçümlerden; `Ort. ~10–15 sn` etiketi). */
export const FEATURE_ESTIMATES: Partial<Record<FeatureKey, FeatureEstimate>> = {
  lesson: { pace: "fast", minSeconds: 10, maxSeconds: 15 },
  board_lesson: { pace: "fast", minSeconds: 10, maxSeconds: 20 },
  flashcards: { pace: "fast", minSeconds: 10, maxSeconds: 15 },
  true_false: { pace: "fast", minSeconds: 10, maxSeconds: 15 },
  quiz: { pace: "fast", minSeconds: 15, maxSeconds: 20 },
  cram_sheet: { pace: "fast", minSeconds: 3, maxSeconds: 5 },
  oral_exam: { pace: "fast", minSeconds: 10, maxSeconds: 15 },
  practice_set: { pace: "fast", minSeconds: 15, maxSeconds: 20 },
  spaced_review: { pace: "fast", minSeconds: 10, maxSeconds: 15 },
  duel: { pace: "fast", minSeconds: 15, maxSeconds: 20 },
  question_solve: { pace: "fast", minSeconds: 5, maxSeconds: 10 },
  schedule_photo: { pace: "fast", minSeconds: 5, maxSeconds: 10 },
  sketch_video: { pace: "long", minSeconds: 45, maxSeconds: 60 },
  video_lesson: { pace: "long", minSeconds: 60, maxSeconds: 90 },
  podcast: { pace: "long", minSeconds: 45, maxSeconds: 60 },
  written_exam: { pace: "long", minSeconds: 45, maxSeconds: 60 },
};

/** "Ort. ~10–15 sn" */
export function estimateLabel(feature: FeatureKey): string | null {
  const estimate = FEATURE_ESTIMATES[feature];
  return estimate ? `Ort. ~${estimate.minSeconds}–${estimate.maxSeconds} sn` : null;
}

/** Türkçe kısa adlar (öğrenciye dönük; "yapay zeka" / "AI" yazılmaz). */
export const FEATURE_LABELS: Readonly<Record<FeatureKey, string>> = {
  chat_message: "Sohbet / Eğitmene Sor (mesaj)",
  step_reexplain: "Adımı farklı anlat",
  tutor_speech: "Yanıtı sesli okuma",
  question_solve: "Soru Çözümü (soru başına)",
  roadmap_without_document: "Belgesiz ders yolu planı",
  schedule_photo: "Ders programı fotoğrafını okuma",
  flashcards: "Bilgi Kartları",
  true_false: "Doğru / Yanlış",
  cram_sheet: "Sınav Sabahı Kağıdı",
  spaced_review: "Kartlarla tekrar",
  quiz: "Konu Testi",
  oral_exam: "Sözlü Sınav / Anlatarak Öğren",
  duel: "Düello",
  practice_set: "Soru-Cevap, odaklı pratik, son kontrol",
  lesson: "Ders + Canlı Defter",
  board_lesson: "Tahtada anlat",
  sketch_video: "1 Dk Çizimli Video",
  written_exam: "Yazılı Deneme",
  podcast: "Podcast",
  video_lesson: "Video ders",
  live_voice_minute: "Canlı Sesli Öğretmen (dakika)",
  two_option_hint: "İki Şık Arasında Kaldım",
  twin_question: "İkiz soru",
  exam_radio: "Sınav Radyosu",
  mood_checkin: "Günlük ruh hali",
  mistake_review: "Yanlışlar Defteri",
  reopen: "Açılmış içeriği tekrar açma",
  skip_step: "Adımı atlama",
};

/** "Hangi özellik kaç kredi?" tablosunun sırası (kredi kullanan işler; 0 krediler not satırında). */
export const CREDIT_TABLE_ORDER: readonly FeatureKey[] = [
  "chat_message",
  "question_solve",
  "roadmap_without_document",
  "schedule_photo",
  "flashcards",
  "true_false",
  "cram_sheet",
  "quiz",
  "oral_exam",
  "lesson",
  "board_lesson",
  "sketch_video",
  "written_exam",
  "podcast",
  "video_lesson",
  "live_voice_minute",
];

export type CreditTableRow = { key: FeatureKey | "document_upload"; label: string; credits: string };

/**
 * K1: yönetimdeki tarife tablosunun yeni tarife sütunu (bayrak `credit_tariff_v2`). Değişmeyen kalemde aynı yazı.
 */
export function creditCostV2Label(key: FeatureKey | "document_upload"): string {
  if (key === "document_upload") return "Metin katmanlı aynı · taranmış/fotoğraf her başlayan 3 sayfa 1, en az 2";
  if (key === "tutor_speech") return `Her başlayan ${TUTOR_SPEECH_CHARS_PER_CREDIT_V2} karakter 1 Kredi`;
  if (key === "two_option_hint" || key === "twin_question") {
    return `Günde ${HINT_DAILY_FREE_V2.paid} (ücretli) / ${HINT_DAILY_FREE_V2.free} (ücretsiz) ücretsiz, sonra ${HINT_OVERAGE_CREDITS_V2} Kredi`;
  }
  if (key === "live_voice_minute") return `${CREDIT_COSTS_V2[key]} Kredi / dk`;
  return creditLabel(CREDIT_COSTS_V2[key]);
}

/** Arayüz ve pazarlama tablosu: tek kaynaktan, belge kademeleri dahil. */
export function creditCostTable(tariff: CreditTariff = "v1"): CreditTableRow[] {
  const rows: CreditTableRow[] = CREDIT_TABLE_ORDER.map((key) => ({
    key,
    label: FEATURE_LABELS[key],
    credits: key === "live_voice_minute" ? `${CREDIT_COSTS[key]} Kredi / dk` : creditLabel(CREDIT_COSTS[key]),
  }));
  const tiers = DOCUMENT_UPLOAD_TIERS.map((tier, index) => {
    const from = index === 0 ? 1 : DOCUMENT_UPLOAD_TIERS[index - 1]!.maxPages + 1;
    return `${from}–${tier.maxPages} sayfa ${tier.credits}`;
  }).join(" · ");
  rows.splice(2, 0, { key: "document_upload", label: "Yeni belge yükleme (ders yolu dahil)", credits: `${tiers} Kredi` });
  if (tariff === "v2") {
    for (const row of rows) {
      if (row.key === "document_upload") {
        row.credits += " · Taranmış sayfa ve fotoğrafta her 3 sayfalık grup için 1 Kredi, en az 2 Kredi";
      } else row.credits = creditCostV2Label(row.key);
    }
    for (const key of ["tutor_speech", "two_option_hint", "twin_question"] as const) {
      rows.push({ key, label: FEATURE_LABELS[key], credits: creditCostV2Label(key) });
    }
  }
  return rows;
}

/** Tablonun altındaki not satırı. */
export const ZERO_CREDIT_NOTE = "Açılmış içerikler, kayıtlı belgeler ve Sınav Radyosu 0 Kredi";

/** "5 Kredi", "2.200 Kredi" */
export function creditLabel(credits: number): string {
  return `${Math.max(0, Math.trunc(credits)).toLocaleString("tr-TR")} Kredi`;
}

/** Karşılama çağrısı (öğrenciye dönük metin). */
export const WELCOME_CTA = `${WELCOME_CREDITS} Kredi Hediye · Hemen Başla`;
