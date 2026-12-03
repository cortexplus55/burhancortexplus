import type { Icon3DName } from "@/components/ui/icon-3d";
import { CREDIT_COSTS, PLAN_CREDIT_GRANTS, type FeatureKey } from "@/lib/credits/config";

/**
 * Bir paketin kredisiyle neler yapılır (20 Ekim 2026'da "Plus'ın bir ayı" olarak başladı; Merkezi Kredi, 3 Aralık
 * 2026, Burhan'ın kararı ile yeniden yazıldı).
 *
 * Tek kural: her işin kredisi `config.ts`'teki tarifeden (`CREDIT_COSTS`) okunur, elle yazılmaz. Paket metni adet
 * vaadi taşımaz ("ayda ~N ders" yazılmaz): öğrenci her işin kaç kredi tuttuğunu ve kendi temposunun ayda kaç kredi
 * ettiğini görür. Paket bazlı özellik kilidi yok; bu yüzden "ücretsizde kapalı" alanı da yok.
 */

export type PlanWorkId = "lesson" | "quiz" | "cards" | "podcast" | "oral" | "written" | "photo" | "video" | "chat";

export type PlanWork = {
  id: PlanWorkId;
  /** Sayıyla birlikte okunan ad: "5 Kredi / ders". */
  noun: string;
  title: string;
  blurb: string;
  icon: Icon3DName;
  /** Tarifedeki özellik. */
  feature: FeatureKey;
  /** İş başına kredi (`CREDIT_COSTS`). */
  credits: number;
};

/** Plus paketinin Paket Kredisi (tempo hesabının varsayılan paydası). */
export const PLUS_MONTH_CREDITS = PLAN_CREDIT_GRANTS.find((plan) => plan.slug === "plus-aylik")!.credits;

/** Podcast sesiyle dinlenir; tarifesi ses dahil tek fiyat. */
export const PODCAST_MINUTES = 5;
export const PODCAST_WITH_AUDIO_CREDITS = CREDIT_COSTS.podcast;

function work(id: PlanWorkId, feature: FeatureKey, rest: Omit<PlanWork, "id" | "feature" | "credits">): PlanWork {
  return { id, feature, credits: CREDIT_COSTS[feature], ...rest };
}

export const PLAN_WORK: readonly PlanWork[] = [
  work("lesson", "lesson", {
    noun: "ders",
    title: "Ders",
    blurb: "Notundan ekran ekran; önce dene soruları, tablolar, sınav vurguları.",
    icon: "ders",
  }),
  work("quiz", "quiz", {
    noun: "konu testi",
    title: "Konu testi",
    blurb: "Her şıkkın neden doğru ya da yanlış olduğu ayrı ayrı.",
    icon: "konu-testi",
  }),
  work("cards", "flashcards", {
    noun: "kart seti",
    title: "Kartlar",
    blurb: "Zorlandığın kart önce gelir; aralıklı tekrarla unutmazsın.",
    icon: "kartlar",
  }),
  work("podcast", "podcast", {
    noun: "podcast",
    title: "Podcast",
    blurb: `${PODCAST_MINUTES} dakikalık, iki sesli; yolda, serviste dinle. Sesi dahil.`,
    icon: "podcast",
  }),
  work("oral", "oral_exam", {
    noun: "sözlü sınav",
    title: "Sözlü Sınav",
    blurb: "Sesli ya da yazılı cevapla; eksik bıraktığın yeri öğretmen sorar, not verir.",
    icon: "sozlu",
  }),
  work("written", "written_exam", {
    noun: "yazılı deneme",
    title: "Yazılı Deneme",
    blurb: "Çoktan seçmeli ve açık uçlu; istersen kâğıda çöz, fotoğrafını çek.",
    icon: "yazili",
  }),
  work("photo", "question_solve", {
    noun: "soru çözümü",
    title: "Soru Çözümü",
    blurb: "Takıldığın sorunun fotoğrafını çek ya da yaz; adım adım çözüm.",
    icon: "denklem",
  }),
  work("video", "sketch_video", {
    noun: "çizimli video",
    title: "1 Dk Çizimli Video",
    blurb: "Bir dakikalık anlatım; sınavda sorulan bilgi ekranda büyük.",
    icon: "video",
  }),
  work("chat", "chat_message", {
    noun: "mesaj",
    title: "Öğretmene Sor",
    blurb: "Takıldığın yeri sor; cevap kendi notuna dayanır.",
    icon: "ogretmen",
  }),
];

export const PLAN_WORK_BY_ID = Object.fromEntries(PLAN_WORK.map((item) => [item.id, item])) as Record<PlanWorkId, PlanWork>;

/** Kredinin tamamı bu işe verilirse kaç tane (yalnız hesap; paket metninde adet vaadi olarak yazılmaz). */
export function workCount(allowance: number, item: PlanWork): number {
  return Math.floor(allowance / item.credits);
}

export type WorkMix = Partial<Record<PlanWorkId, number>>;

export function mixCredits(mix: WorkMix): number {
  return PLAN_WORK.reduce((sum, item) => sum + (mix[item.id] ?? 0) * item.credits, 0);
}

/** Karışımın paket kredisinin ne kadarını kullandığı (0–1+, yüzde olarak gösterilir). */
export function mixShare(mix: WorkMix, allowance: number = PLUS_MONTH_CREDITS): number {
  return allowance > 0 ? mixCredits(mix) / allowance : 0;
}

/**
 * Aylık kredisi bu karışımı karşılayan en küçük aylık paket (Plus, sonra Sigma). İkisi de yetmiyorsa Sigma ve ek
 * olarak gereken Ek Kredi.
 */
export function packageForMix(mix: WorkMix): { slug: string; name: string; credits: number; extra: number } {
  const need = mixCredits(mix);
  const monthly = PLAN_CREDIT_GRANTS.filter((plan) => plan.days >= 28).sort((a, b) => a.credits - b.credits);
  const fit = monthly.find((plan) => plan.credits >= need) ?? monthly[monthly.length - 1]!;
  return { slug: fit.slug, name: fit.name, credits: fit.credits, extra: Math.max(0, need - fit.credits) };
}

/**
 * Ayını kur: öğrenci temposunu günlük/haftalık seçer; ay 30 gün, 30/7 hafta. Sayılar tam sayıya
 * yuvarlanır ki "ayda 128,6 test" yazılmasın.
 */
export type Tempo = {
  lessonsPerDay: number;
  quizzesPerDay: number;
  questionsPerDay: number;
  podcastsPerWeek: number;
  writtenPerWeek: number;
  videosPerMonth: number;
};

export function tempoMix(tempo: Tempo): WorkMix {
  const weeks = 30 / 7;
  return {
    lesson: Math.round(tempo.lessonsPerDay * 30),
    quiz: Math.round(tempo.quizzesPerDay * 30),
    chat: Math.round(tempo.questionsPerDay * 30),
    podcast: Math.round(tempo.podcastsPerWeek * weeks),
    written: Math.round(tempo.writtenPerWeek * weeks),
    video: Math.round(tempo.videosPerMonth),
  };
}

/**
 * Hazır tempolar gittikçe yoğunlaşır (bekçi test): düzenli çalışma Plus'ın kredisine sığar, sınav ayı ve son sprint
 * Sigma'yı gösterir. Merkezi Kredi (3 Aralık 2026) tarifesine göre ayarlandı.
 */
export const TEMPO_PRESETS: readonly { id: string; label: string; tempo: Tempo }[] = [
  {
    id: "duzenli",
    label: "Düzenli çalışma",
    tempo: { lessonsPerDay: 1, quizzesPerDay: 1, questionsPerDay: 3, podcastsPerWeek: 1, writtenPerWeek: 1, videosPerMonth: 1 },
  },
  {
    id: "sinav-ayi",
    label: "Sınav ayı",
    tempo: { lessonsPerDay: 2, quizzesPerDay: 2, questionsPerDay: 5, podcastsPerWeek: 2, writtenPerWeek: 2, videosPerMonth: 2 },
  },
  {
    id: "son-sprint",
    label: "Son sprint",
    tempo: { lessonsPerDay: 3, quizzesPerDay: 3, questionsPerDay: 8, podcastsPerWeek: 3, writtenPerWeek: 3, videosPerMonth: 2 },
  },
];

/** Aylık fiyatın günlük karşılığı (kuruş, yukarı yuvarlanır). */
export function perDayKurus(monthlyKurus: number): number {
  return Math.ceil(monthlyKurus / 30);
}
