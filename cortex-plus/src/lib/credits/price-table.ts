import type { ActionCode } from "@/lib/env";
import {
  ACTION_FEATURE,
  CREDIT_COSTS,
  DOCUMENT_UPLOAD_TIERS,
  PLAN_CREDIT_GRANTS,
  TOPUP_PACKS,
  actionCreditCost,
  documentUploadCost,
  featureForAction,
} from "@/lib/credits/config";

/**
 * Eski fiyat tablosunun uyumluluk katmanı (3 Aralık 2026). Fiyatın TEK kaynağı artık `config.ts` (`CREDIT_COSTS`);
 * bu dosya o kaynaktan türetilir ki eski içe aktarımlar derlenmeye devam etsin. Yeni kod doğrudan `config.ts`'i okur.
 * `credit_rules` tablosu yalnız yönetim görünümü için aynadır (göç 20261203120000); kod onu okumaz.
 */
export type CreditPrice = {
  credits: number;
  per: string;
};

const PER: Partial<Record<ActionCode, string>> = {
  AI_CHAT_STANDARD: "mesaj",
  AI_CHAT_ADVANCED: "mesaj",
  VOICE_TURN: "sesli tur",
  AUDIO_SYNTHESIZE: "sesli okuma",
  IMAGE_SOLUTION: "soru",
  DOCUMENT_UPLOAD: "belge (kademeli)",
  DOCUMENT_PAGE_PROCESS: "belge (kademeli)",
  DOCUMENT_SCAN_PAGE: "kademeye dahil",
  ROADMAP_CREATE: "belgesiz ders yolu",
  QUIZ_GENERATE: "test",
  DUEL_GENERATE: "düello",
  FLASHCARD_GENERATE: "kart seti",
  PRACTICE_EXAM_GENERATE: "yazılı deneme",
  PRACTICE_EXAM_GRADE: "değerlendirme",
  STUDY_PLAN_GENERATE: "ders",
  PODCAST_GENERATE: "podcast",
  ORAL_EXAM_GENERATE: "sözlü sınav",
  VIDEO_GENERATE: "video ders",
  SKETCH_VIDEO_GENERATE: "çizimli video",
  TRUE_FALSE_GENERATE: "doğru/yanlış",
  STEP_REEXPLAIN: "farklı anlatım",
  REALTIME_VOICE_MINUTE: "dakika",
  CRAM_SHEET_GENERATE: "sınav sabahı kâğıdı",
  SPACED_REVIEW_GENERATE: "kartlarla tekrar",
  PRACTICE_SET_GENERATE: "pratik seti",
};

/** Eylem başına kredi (belge kodlarında en düşük kademe; gerçek tutar `documentUploadCost`'tan). */
export const CREDIT_PRICE_TABLE: Record<ActionCode, CreditPrice> = Object.fromEntries(
  (Object.keys(ACTION_FEATURE) as ActionCode[]).map((code) => [
    code,
    {
      credits: featureForAction(code) === "document_upload" ? DOCUMENT_UPLOAD_TIERS[0].credits : (actionCreditCost(code) ?? 0),
      per: PER[code] ?? "iş",
    },
  ]),
) as Record<ActionCode, CreditPrice>;

/** Çalışma zamanındaki tek eylem kodu listesi. */
export const ACTION_CODES = Object.keys(ACTION_FEATURE) as readonly ActionCode[];

/** Belge yükleme bedeli (kademeli): sayfa sayısının toplamı (metin + fotoğraf). 150'yi aşan belge için `null`. */
export function documentUploadCredits(input: { textPages: number; photoPages: number }): number | null {
  const pages = Math.max(0, Math.floor(input.textPages || 0)) + Math.max(0, Math.floor(input.photoPages || 0));
  const cost = documentUploadCost(pages);
  return cost.ok ? cost.credits : null;
}

/** Yönetim tablosunun aynası için tohum satırı (kod artık `credit_rules` okumuyor). */
export const CODE_SEEDED_RULE_NOTE = "Koddan eklendi (fiyat tablosu): ilgili göç canlıda yoktu";

export function creditRuleSeed(code: ActionCode): {
  action_code: ActionCode;
  credit_cost: number;
  model_tier: "standard";
  description: string;
  active: true;
} {
  return {
    action_code: code,
    credit_cost: CREDIT_PRICE_TABLE[code].credits,
    model_tier: "standard",
    description: CODE_SEEDED_RULE_NOTE,
    active: true,
  };
}

/** Paket Kredisi (kredi). Kaynak `config.ts` `PLAN_CREDIT_GRANTS`. */
export const PLAN_ALLOWANCES = {
  free: 0,
  plusWeekly: PLAN_CREDIT_GRANTS.find((plan) => plan.slug === "plus-haftalik")!.credits,
  plusMonthly: PLAN_CREDIT_GRANTS.find((plan) => plan.slug === "plus-aylik")!.credits,
  plusYearly: PLAN_CREDIT_GRANTS.find((plan) => plan.slug === "plus-aylik")!.credits,
  sigmaMonthly: PLAN_CREDIT_GRANTS.find((plan) => plan.slug === "sigma-aylik")!.credits,
  sigmaYearly: PLAN_CREDIT_GRANTS.find((plan) => plan.slug === "sigma-aylik")!.credits,
} as const;

/** Ek Kredi paketleri (süresiz). Kaynak `config.ts` `TOPUP_PACKS`. */
export const ADDON_PACKS = TOPUP_PACKS.map((pack) => ({ slug: pack.slug, credits: pack.credits, priceTry: pack.priceTry }));

/** Ders kredisi (sohbet ve test için de aynı tek kaynak). */
export const LESSON_CREDITS = CREDIT_COSTS.lesson;

/** Yeniden açılan içerik 0 Kredi (bant metni). */
export const FREE_RESTUDY_BAND = "Ürettiğin yolu 5 kere de 50 kere de baştan çözsen 0 Kredi (açılmış içerik ücretsiz)";

// --- Geçiş dönemi uyumluluğu (3 Aralık 2026) -------------------------------------------------------------------------
// Aşağıdakiler eski sayfa başı belge birimi ve "ayda N ders" karşılıklarıdır. Merkezi kredide belge kademeli ücretlenir
// ve paket metinleri adet vaadi taşımaz; bu yardımcıların çağıranları kaldırılınca bunlar da silinir.

/** @deprecated Eski belge birimi (5 metin sayfası); merkezi kredide `documentUploadCost`. */
export const TEXT_PAGES_PER_CREDIT = 5;

/** @deprecated `documentUploadCost`. */
export function textPageUnits(textPages: number): number {
  return Math.ceil(Math.max(0, Math.floor(textPages || 0)) / TEXT_PAGES_PER_CREDIT);
}

/** @deprecated `documentUploadCost`. */
export function textPageCredits(textPages: number): number {
  return documentUploadCredits({ textPages, photoPages: 0 }) ?? 0;
}

/** @deprecated Seslendirme artık karakterle değil yanıt başına (`tutor_speech`). */
export const AUDIO_CHARS_PER_CREDIT_PRICE = 900;

/** @deprecated Sohbet mesajı her pakette 1 Kredi (`CREDIT_COSTS.chat_message`). */
export const PLUS_CHAT_IS_FREE = false;

/** @deprecated Paket metinleri adet vaadi taşımaz. */
export function allowanceInWork(allowance: number): { messages: number; lessons: number } {
  return {
    messages: Math.floor(allowance / CREDIT_COSTS.chat_message),
    lessons: Math.floor(allowance / CREDIT_COSTS.lesson),
  };
}

/** @deprecated Paket metinleri adet vaadi taşımaz. */
export function remainingCapacity(remaining: number): { lessons: number; tests: number; chats: number } {
  const left = Math.max(0, Math.floor(Number.isFinite(remaining) ? remaining : 0));
  return {
    lessons: Math.floor(left / CREDIT_COSTS.lesson),
    tests: Math.floor(left / CREDIT_COSTS.quiz),
    chats: Math.floor(left / CREDIT_COSTS.chat_message),
  };
}

/** @deprecated Paket metinleri adet vaadi taşımaz. */
export function planWorkEquivalent(allowance: number): { lessons: number; tests: number; chats: number } {
  return remainingCapacity(allowance);
}

/** @deprecated Paket metinleri adet vaadi taşımaz. */
export function planWorkLine(allowance: number): string {
  const work = planWorkEquivalent(allowance);
  const tr = (value: number) => value.toLocaleString("tr-TR");
  return `~${tr(work.lessons)} ders / ${tr(work.tests)} test / ${tr(work.chats)} sohbet`;
}
