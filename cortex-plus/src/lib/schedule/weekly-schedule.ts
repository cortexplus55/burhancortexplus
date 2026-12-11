import { foldForSearch } from "@/lib/text/search-fold";

/*
  Haftalık ders programı (11 Aralık 2026, L-5): saf kurallar. Sunucu ve tarayıcı aynı dosyayı okur.

  - Bir giriş: gün (1 Pazartesi … 7 Pazar), başlangıç ve bitiş saati, ders adı. Öğretmen adı, sınıf/şube kodu, derslik
    gibi kişisel ayrıntı saklanmaz: ders adı temizlenir (`cleanSubjectName`).
  - En çok `WEEKLY_SCHEDULE_MAX` giriş. Saklama göçsüz: hesabın oturum bilgisinde
    `user_metadata.learning_preferences.weeklySchedule` (hesap düzeyinde `learning_preferences` yok; hazırlığınki
    hazırlığa ait). Oturum belirtecine girdiği için sıkıştırılmış biçimde: ders adları bir kez, girişler kısa dizgeler.
  - Ders adı bir hazırlıkla eşleşiyorsa ders gününden önceki akşam yerel hatırlatma (`local-reminders.ts`); eşleşme
    yoksa hatırlatma yok.
*/

export const WEEKLY_SCHEDULE_MAX = 60;
export const SUBJECT_NAME_MAX = 32;
/** Ders programının oturum bilgisindeki yeri: `user_metadata[LEARNING_PREFERENCES_KEY].weeklySchedule`. */
export const LEARNING_PREFERENCES_KEY = "learning_preferences";
export const WEEKLY_SCHEDULE_FIELD = "weeklySchedule";
/** En erken ve en geç ders saati (dakika); gece yarısını geçen giriş kabul edilmez. */
const DAY_START = 6 * 60;
const DAY_END = 23 * 60 + 59;

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type ScheduleEntry = {
  day: Weekday;
  /** "HH:MM" */
  start: string;
  /** "HH:MM" */
  end: string;
  subject: string;
};

export const WEEKDAYS: readonly { day: Weekday; label: string; short: string }[] = [
  { day: 1, label: "Pazartesi", short: "Pzt" },
  { day: 2, label: "Salı", short: "Sal" },
  { day: 3, label: "Çarşamba", short: "Çar" },
  { day: 4, label: "Perşembe", short: "Per" },
  { day: 5, label: "Cuma", short: "Cum" },
  { day: 6, label: "Cumartesi", short: "Cmt" },
  { day: 7, label: "Pazar", short: "Paz" },
];

export function isWeekday(value: unknown): value is Weekday {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 7;
}

/** "8:30", "08.30", "0830" → "08:30"; geçersizse null. */
export function normalizeClock(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  const match = /^(\d{1,2})[:.]?(\d{2})$/.exec(text);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function clockMinutes(clock: string): number {
  const [hour, minute] = clock.split(":").map(Number);
  return (hour ?? 0) * 60 + (minute ?? 0);
}

/*
  Kişisel ayrıntı süzgeci. Eşleşme Türkçe küçük harfe çevrilmiş metinde yapılır (`\b` Türkçe harfleri sözcük saymaz;
  sınır Unicode harf/rakam bakışıyla). Ada SONRA gelen unvanlar ("Ayşe Hoca", "Ahmet Bey") önündeki adı da düşürür;
  ÖNCE gelenler ("Dr. Ali") kendisinden sonrasını.
*/
const EDGE_BEFORE = "(?<![\\p{L}\\p{N}])";
const EDGE_AFTER = "(?![\\p{L}\\p{N}])";
const SUFFIX_TITLES = new RegExp(`${EDGE_BEFORE}(hoca\\p{L}*|öğretmen\\p{L}*|öğr\\.|hn\\.?|hanım|hanim|bey)${EDGE_AFTER}`, "u");
const PREFIX_TITLES = new RegExp(`${EDGE_BEFORE}(prof\\.?|doç\\.?|dr\\.?|sn\\.?|mr\\.?|mrs\\.?|ms\\.?)(?=\\s|$)`, "u");
/** Sınıf/şube ("9-A", "10/B", "11 C"), derslik, salon ve laboratuvar numarası. */
const ROOM_CODES = new RegExp(
  `${EDGE_BEFORE}(\\d{1,2}\\s?[-/]\\s?\\p{L}${EDGE_AFTER}|\\d{1,2}\\s\\p{L}(?=\\s|$)|derslik\\p{L}*|salon\\p{L}*|lab\\s?\\d+|oda\\s?\\d+|blok\\s?\\p{L}*)`,
  "u",
);

function lowerTr(text: string): string {
  return text.toLocaleLowerCase("tr-TR");
}

function hasPersonal(text: string): boolean {
  const lower = lowerTr(text);
  return SUFFIX_TITLES.test(lower) || PREFIX_TITLES.test(lower) || ROOM_CODES.test(lower);
}

/** Metni ilk kişisel ayrıntıdan keser (Türkçe küçük harf uzunluğu korur: İ→i, I→ı). */
function cutPersonal(text: string): string {
  let out = text;
  const suffix = SUFFIX_TITLES.exec(lowerTr(out));
  if (suffix) {
    const words = out.slice(0, suffix.index).trim().split(/\s+/).filter(Boolean);
    // Unvandan önceki sözcük ad: dersin en az bir sözcüğü kalacaksa o da düşer ("Matematik Ahmet Bey" → "Matematik").
    out = (words.length >= 2 ? words.slice(0, -1) : words).join(" ");
  }
  const prefix = PREFIX_TITLES.exec(lowerTr(out));
  if (prefix) out = out.slice(0, prefix.index);
  const room = ROOM_CODES.exec(lowerTr(out));
  if (room) out = out.slice(0, room.index);
  return out;
}

/**
 * Ders adı: yalnız dersin kendisi. Parantez ve köşeli parantez içi atılır; " - ", " – ", "/" ya da "," ile ayrılan
 * kısımlardan öğretmen ya da sınıf bilgisi taşıyan atılır; kalan metinde unvan ve sınıf kodundan sonrası düşer. En çok
 * 32 harf. Hiçbir şey kalmazsa boş (giriş atılır).
 */
export function cleanSubjectName(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\([^)]*\)|\[[^\]]*\]/g, " ");
  const parts = text
    .split(/\s[-–—]\s|\/|,|;|\|/)
    .map((part) => part.trim())
    .filter(Boolean);
  const kept = parts.filter((part, index) => index === 0 || !hasPersonal(part));
  let out = cutPersonal(kept.join(" "));
  out = out.replace(/\s+/g, " ").replace(/[\s.,:;–—-]+$/u, "").trim();
  if (out.length > SUBJECT_NAME_MAX) out = out.slice(0, SUBJECT_NAME_MAX).trimEnd();
  return out;
}

/** Tek giriş: geçersizse null (gün dışı, saat bozuk, bitiş başlangıçtan önce, ders adı boş). */
export function normalizeEntry(raw: unknown): ScheduleEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const day = typeof row.day === "string" ? Number(row.day) : row.day;
  if (!isWeekday(day)) return null;
  const start = normalizeClock(row.start);
  const end = normalizeClock(row.end);
  if (!start || !end) return null;
  const from = clockMinutes(start);
  const to = clockMinutes(end);
  if (from < DAY_START || to > DAY_END || to <= from) return null;
  const subject = cleanSubjectName(row.subject);
  if (!subject) return null;
  return { day, start, end, subject };
}

/** Liste: geçersizler atılır, aynı gün ve saatte tekrarlayan tek kalır, gün ve saate göre sıralanır, en çok 60. */
export function normalizeSchedule(raw: unknown): ScheduleEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ScheduleEntry[] = [];
  for (const item of raw) {
    const entry = normalizeEntry(item);
    if (!entry) continue;
    const key = `${entry.day}|${entry.start}|${foldForSearch(entry.subject)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out
    .sort((a, b) => a.day - b.day || clockMinutes(a.start) - clockMinutes(b.start) || a.subject.localeCompare(b.subject, "tr"))
    .slice(0, WEEKLY_SCHEDULE_MAX);
}

/** Saklanan biçim: ders adları bir kez (`n`), girişler "gün|HHMM|HHMM|adSırası" dizgeleri (`e`). */
export type StoredWeeklySchedule = { v: 1; n: string[]; e: string[] };

export function encodeSchedule(entries: readonly ScheduleEntry[]): StoredWeeklySchedule {
  const clean = normalizeSchedule(entries);
  const names: string[] = [];
  const index = new Map<string, number>();
  const rows = clean.map((entry) => {
    let at = index.get(entry.subject);
    if (at === undefined) {
      at = names.length;
      names.push(entry.subject);
      index.set(entry.subject, at);
    }
    return `${entry.day}|${entry.start.replace(":", "")}|${entry.end.replace(":", "")}|${at}`;
  });
  return { v: 1, n: names, e: rows };
}

export function decodeSchedule(stored: unknown): ScheduleEntry[] {
  if (!stored || typeof stored !== "object") return [];
  const value = stored as Partial<StoredWeeklySchedule>;
  if (!Array.isArray(value.n) || !Array.isArray(value.e)) return [];
  const names = value.n.map((name) => (typeof name === "string" ? name : ""));
  const rows = value.e.slice(0, WEEKLY_SCHEDULE_MAX * 2).map((row) => {
    const [day, start, end, at] = String(row).split("|");
    return { day: Number(day), start: start ?? "", end: end ?? "", subject: names[Number(at)] ?? "" };
  });
  return normalizeSchedule(rows);
}

/** Oturum bilgisinden ders programı (kullanıcı bilgisi tarayıcıdan da yazılabildiği için her okumada doğrulanır). */
export function scheduleFromMetadata(metadata: unknown): ScheduleEntry[] {
  if (!metadata || typeof metadata !== "object") return [];
  const prefs = (metadata as Record<string, unknown>)[LEARNING_PREFERENCES_KEY];
  if (!prefs || typeof prefs !== "object") return [];
  return decodeSchedule((prefs as Record<string, unknown>)[WEEKLY_SCHEDULE_FIELD]);
}

/** Oturum bilgisine yazılacak `learning_preferences` (öteki anahtarlar korunur). */
export function learningPreferencesWithSchedule(metadata: unknown, entries: readonly ScheduleEntry[]): Record<string, unknown> {
  const current =
    metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>)[LEARNING_PREFERENCES_KEY] : null;
  const base = current && typeof current === "object" && !Array.isArray(current) ? { ...(current as Record<string, unknown>) } : {};
  const clean = normalizeSchedule(entries);
  if (clean.length) base[WEEKLY_SCHEDULE_FIELD] = encodeSchedule(clean);
  else delete base[WEEKLY_SCHEDULE_FIELD];
  return base;
}

/** Günlere göre gruplanmış görünüm (yalnız girişi olan günler). */
export function scheduleByDay(entries: readonly ScheduleEntry[]): { day: Weekday; label: string; entries: ScheduleEntry[] }[] {
  return WEEKDAYS.map((weekday) => ({
    day: weekday.day,
    label: weekday.label,
    entries: entries.filter((entry) => entry.day === weekday.day),
  })).filter((group) => group.entries.length > 0);
}

/** "YYYY-MM-DD" (İstanbul günü) → 1 Pazartesi … 7 Pazar. */
export function weekdayOf(day: string): Weekday {
  const date = new Date(`${day}T12:00:00Z`);
  return ((date.getUTCDay() + 6) % 7) + 1 as Weekday;
}

export type SchedulePrep = { id: string; title: string | null; exam_date: string | null; exam_type?: string | null; created_at?: string | null };

function significantWords(text: string): string[] {
  return foldForSearch(text)
    .split(" ")
    .filter((word) => word.length >= 4 && !/^\d+$/.test(word));
}

/**
 * Ders adına uyan hazırlık: ders adının 4+ harfli bir sözcüğü hazırlık adında ilk beş harfiyle geçiyor ("Matematik" ↔
 * "TYT Matematik Hazırlığı"). Deneme ve hedef kayıtları sayılmaz. Birden çok uyarsa sınavı en yakın olan, tarihsizler
 * arasında en yeni kurulan. Uyan yoksa null: akşam hatırlatması yok.
 */
export function matchSchedulePrep<T extends SchedulePrep>(subject: string, preps: readonly T[]): T | null {
  const words = significantWords(subject);
  if (!words.length) return null;
  const stems = new Set(words.map((word) => word.slice(0, 5)));
  const hits = preps.filter((prep) => {
    if (prep.exam_type === "deneme" || prep.exam_type === "hedef") return false;
    const title = significantWords(prep.title ?? "");
    return title.some((word) => stems.has(word.slice(0, 5)));
  });
  if (!hits.length) return null;
  const dated = hits.filter((prep) => prep.exam_date).sort((a, b) => String(a.exam_date).localeCompare(String(b.exam_date)));
  if (dated.length) return dated[0]!;
  return [...hits].sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))[0] ?? null;
}

/** Model çıktısını girişlere çevirir (yalnız gün, saat aralığı ve ders adı okunur). */
export function parseScheduleReading(raw: unknown): ScheduleEntry[] {
  if (!raw || typeof raw !== "object") return [];
  const entries = (raw as { entries?: unknown }).entries;
  return normalizeSchedule(entries);
}
