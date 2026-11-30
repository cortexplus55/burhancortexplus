/**
 * Ders başına toplanan iki sinyal: konuya aşinalık ve o anki ruh hali.
 *
 * `tutor-style.ts` ile aynı desen — seçenek listesi, parse, prompt cümlesi.
 * Aşinalık zorluğu, ruh hali tonu belirler; ikisi de sistem mesajına eklenir.
 */
import { dailyMoodFromStored, getDailyMoodPromptDirective } from "@/lib/companion/daily-mood";

export type Familiarity = "new" | "heard" | "basics" | "good" | "confident";
export type Mood =
  | "ready"
  | "curious"
  | "calm"
  | "neutral"
  | "low_energy"
  | "stressed";

/** Bitki büyüme metaforu — soyut bir 1-5 ölçeğinden daha okunur. */
export const FAMILIARITY_OPTIONS: {
  id: Familiarity;
  emoji: string;
  title: string;
}[] = [
  { id: "new", emoji: "🌱", title: "Bu benim için yeni" },
  { id: "heard", emoji: "🌿", title: "Duymuştum" },
  { id: "basics", emoji: "🪴", title: "Temel bilgileri biliyorum" },
  { id: "good", emoji: "🌲", title: "İyi anlıyorum" },
  { id: "confident", emoji: "🍎", title: "Bu konuda kendime güveniyorum" },
];

export const MOOD_OPTIONS: { id: Mood; emoji: string; title: string }[] = [
  { id: "ready", emoji: "💪", title: "Hazırım" },
  { id: "curious", emoji: "🤔", title: "Meraklı" },
  { id: "calm", emoji: "😌", title: "Sakin" },
  { id: "neutral", emoji: "😐", title: "Nötr" },
  { id: "low_energy", emoji: "😪", title: "Düşük enerji" },
  { id: "stressed", emoji: "😬", title: "Stresli" },
];

export const DEFAULT_FAMILIARITY: Familiarity = "basics";
export const DEFAULT_MOOD: Mood = "neutral";

export function parseFamiliarity(value: unknown): Familiarity {
  return FAMILIARITY_OPTIONS.some((o) => o.id === value)
    ? (value as Familiarity)
    : DEFAULT_FAMILIARITY;
}

export function parseMood(value: unknown): Mood {
  return MOOD_OPTIONS.some((o) => o.id === value) ? (value as Mood) : DEFAULT_MOOD;
}

/** Aşinalık → içeriğin nereden başlayacağı ve ne kadar hızlı ilerleyeceği. */
export function familiarityPrompt(level: Familiarity): string {
  switch (level) {
    case "new":
      return "Öğrenci bu konuyu ilk kez görüyor: sıfırdan başla, terimleri tanımlamadan kullanma, gündelik benzetmelerle ilerle.";
    case "heard":
      return "Öğrenci konunun adını duymuş ama içeriğini bilmiyor: temelden başla ama fazla oyalanma, hızlıca örneğe geç.";
    case "good":
      return "Öğrenci konuyu iyi anlıyor: tanımlarda vakit kaybetme, ince ayrıntılara ve sık yapılan hatalara odaklan.";
    case "confident":
      return "Öğrenci kendine güveniyor: doğrudan sınav seviyesinde zorlu örneklerle ilerle, temel tekrarını atla.";
    default:
      return "Öğrenci temel bilgilere sahip: tanımları kısa geç, ağırlığı uygulamaya ve problem çözümüne ver.";
  }
}

/**
 * Ruh hali → anlatımın tonu, temposu ve parça büyüklüğü. 30 Kasım 2026'dan beri günlük ruh halinin dört seçeneğine
 * eşlenir ve merkezi yönergeyi okur (`getDailyMoodPromptDirective`): sohbet, sözlü ve ders içi aynı cümle. Nötr ve
 * sakin standart tempodur.
 */
export function moodPrompt(mood: Mood): string {
  if (mood === "neutral" || mood === "calm") return "Öğrenci nötr: dengeli, sıcak ve net bir tonla anlat.";
  return getDailyMoodPromptDirective(dailyMoodFromStored(mood));
}


/**
 * Sınav sorusunun zorluğu odak konusu ve tanı seviyesine göre kayar.
 * İstek ("kolay/orta/ileri") tek başına kalmaz.
 */
export function contentDifficultyLine(input: {
  requested: string;
  familiarity: Familiarity;
  focusTopic: boolean;
  measuredLevel?: string | null;
}): string {
  const level = (input.measuredLevel ?? "").trim().toLowerCase();
  const weak =
    input.focusTopic ||
    input.familiarity === "new" ||
    input.familiarity === "heard" ||
    level === "weak" ||
    level === "emerging";
  const strong =
    input.familiarity === "confident" || level === "solid";
  if (weak) {
    return "Zorluk: odak konusu veya düşük tanı. Tanım ve tek adımlı soru ile başla, sonra bir sınav tuzağı koy.";
  }
  if (strong || input.requested === "ileri") {
    return "Zorluk: tanı yüksek. Doğrudan sınav seviyesinde çeldirici kullan.";
  }
  return `Zorluk isteği: ${input.requested}. Temeli kısa geç, uygulamada kal.`;
}

/** İki sinyali tek bir prompt ekine çevirir. */
export function sessionSignalsPrompt(
  familiarity: Familiarity,
  mood: Mood,
): string {
  return `${familiarityPrompt(familiarity)} ${moodPrompt(mood)}`;
}
