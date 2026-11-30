import { istanbulDay } from "@/lib/istanbul-day";
import type { Mood } from "@/lib/learning/session-signals";

/**
 * Günlük ruh hali (30 Kasım 2026, ürün sahibinin kararı): günde YALNIZ BİR KEZ, o günün (İstanbul) ilk girişinde ana
 * ekranda sorulur; ders açılışı ve sohbet artık sormaz. Dört seçenek; seçim öğretmenin bütün yüzeylerinde (öğretmen
 * sohbeti, ders içi "Eğitmene Sor" ve dersin açılış cümlesi, canlı sesli öğretmen) tonu, temposu ve adım büyüklüğünü
 * gerçekten değiştirir. İçerik (önceden yazılan ders, test) ruh haline göre yeniden yazılmaz.
 *
 * Saklama göçsüz: `study_session_moods.mood` bugünkü altı değerden birini kabul eder; dört seçenek bunlardan dördüne
 * yazılır, eski kayıtlar dörde eşlenir. Gün `created_at`'in İstanbul günüdür.
 */
export type DailyMood = "stressed" | "tired" | "normal" | "great";

export const DAILY_MOODS: readonly DailyMood[] = ["stressed", "tired", "normal", "great"];

export const DAILY_MOOD_OPTIONS: { id: DailyMood; emoji: string; title: string; short: string }[] = [
  { id: "stressed", emoji: "😮‍💨", title: "Stresli / Kafam karışık", short: "Stresli" },
  { id: "tired", emoji: "😴", title: "Yorgun / Enerjim düşük", short: "Yorgun" },
  { id: "normal", emoji: "🙂", title: "Normal / Hazırım", short: "Normal" },
  { id: "great", emoji: "🚀", title: "Çok iyi / Motiveyim", short: "Çok iyi" },
];

export const DAILY_MOOD_COPY = {
  title: (name: string | null) => (name ? `Merhaba ${name}, bugün nasıl hissediyorsun?` : "Merhaba, bugün nasıl hissediyorsun?"),
  skip: "Şimdi değil",
  pillLabel: "Bugünkü ruh hali",
  change: "Değiştir",
} as const;

/** Gün içinde ruh hali değişti (profil panelindeki satır): açık sohbet tonunu hemen günceller. `detail`: DailyMood. */
export const DAILY_MOOD_EVENT = "cortex:daily-mood";

/** Seçimden sonra bir saniyelik sıcak onay. */
export function dailyMoodAck(mood: DailyMood): string {
  switch (mood) {
    case "stressed":
      return "Tamam, bugün sakin ve adım adım ilerliyoruz.";
    case "tired":
      return "Anlaşıldı; bugün kısa ve yormayan adımlarla gideriz.";
    case "great":
      return "Harika! Bugün tempoyu biraz yükseltiyoruz.";
    default:
      return "Güzel, her zamanki tempomuzla başlıyoruz.";
  }
}

export function parseDailyMood(value: unknown): DailyMood | null {
  return DAILY_MOODS.includes(value as DailyMood) ? (value as DailyMood) : null;
}

/** Eski altı değerli kayıt → dört seçenek. */
export function dailyMoodFromStored(mood: Mood | string | null | undefined): DailyMood {
  switch (mood) {
    case "stressed":
      return "stressed";
    case "low_energy":
      return "tired";
    case "ready":
    case "curious":
      return "great";
    default:
      return "normal";
  }
}

/** Dört seçenek → kayıt değeri (`study_session_moods_mood_check`). */
export function storedFromDailyMood(mood: DailyMood): Mood {
  switch (mood) {
    case "stressed":
      return "stressed";
    case "tired":
      return "low_energy";
    case "great":
      return "ready";
    default:
      return "neutral";
  }
}

/**
 * Merkezi pedagojik ton yönergesi (sunucu istemleri). Öğretmen sohbeti, ders içi eğitmen ve canlı sesli öğretmen aynı
 * cümleyi okur. "normal" bugünkü standart öğretmen temposudur; çağıranlar istem uzamasın diye yazmayabilir.
 */
export function getDailyMoodPromptDirective(mood: DailyMood): string {
  switch (mood) {
    case "stressed":
      return (
        "GÜNÜN RUH HALİ — STRESLİ / KAFASI KARIŞIK: Kısa ve sakinleştirici bir açılışla başla (ör. 'Acelemiz yok, sakin " +
        "sakin halledeceğiz'; abartısız, tek cümle). Konuyu ekstra küçük adımlara böl, tek seferde yalnız bir basit adım " +
        "ver ve öğrenciden o adımı istemeden sonrakine geçme. Baskısız dil: süre, sınav baskısı, 'yetişemezsin' tonu ve " +
        "uzun liste yok; yanlışta azarlama, yolu göster."
      );
    case "tired":
      return (
        "GÜNÜN RUH HALİ — YORGUN / ENERJİSİ DÜŞÜK: Kısa ve yormayan konuş: tek paragraflık mikro anlatım, kısa cümleler, " +
        "tek seferde tek istek. Uzun liste ve ek ödev yok. Küçük kazanımı gör ve söyle ('bu kadarı bugün için güzel bir " +
        "adım'); devam etmeyi zorlamadan teklif et."
      );
    case "great":
      return (
        "GÜNÜN RUH HALİ — ÇOK İYİ / MOTİVE: Enerjik ve tempolu ol; gereksiz ön açıklamayı kısalt, doğrudan konuya gir. " +
        "Uygun yerde bir tık daha zorlayıcı bir pratik sorusu ya da sınav seviyesinde bir meydan okuma öner; başardığında " +
        "açıkça söyle."
      );
    default:
      return "GÜNÜN RUH HALİ — NORMAL / HAZIR: Dengeli, net, standart özel öğretmen temposu.";
  }
}

/** İstemlere eklenecek satır: normalde boş (standart tempo zaten temel istem). */
export function dailyMoodPromptLine(mood: DailyMood | null | undefined): string {
  return mood && mood !== "normal" ? getDailyMoodPromptDirective(mood) : "";
}

/* ---------- tarayıcı önbelleği (anlık; asıl kayıt sunucuda) ---------- */

export const DAILY_MOOD_CACHE_KEY = "cp:gunluk-ruh-hali";

export type DailyMoodCache = { day: string; mood: DailyMood | "skip" };

export function readDailyMoodCache(storage: Pick<Storage, "getItem"> | null | undefined, now = new Date()): DailyMoodCache | null {
  try {
    const raw = storage?.getItem(DAILY_MOOD_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyMoodCache>;
    if (parsed.day !== istanbulDay(now)) return null;
    if (parsed.mood !== "skip" && !parseDailyMood(parsed.mood)) return null;
    return { day: parsed.day, mood: parsed.mood as DailyMood | "skip" };
  } catch {
    return null;
  }
}

export function writeDailyMoodCache(
  storage: Pick<Storage, "setItem"> | null | undefined,
  mood: DailyMood | "skip",
  now = new Date(),
): void {
  try {
    storage?.setItem(DAILY_MOOD_CACHE_KEY, JSON.stringify({ day: istanbulDay(now), mood }));
  } catch {
    /* gizli sekme: sunucu kaydı yeter */
  }
}

/** Baloncuk gösterilsin mi: sunucu bugün kayıt görmediyse ve bu tarayıcı bugün cevap ya da "Şimdi değil" demediyse. */
export function shouldAskDailyMood(input: { askedToday: boolean; cache: DailyMoodCache | null }): boolean {
  return !input.askedToday && !input.cache;
}
