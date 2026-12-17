import { addDays, isoWeekday } from "@/lib/istanbul-day";
import { trPercent } from "@/lib/format/percent";

/**
 * Uygulamadaki Sınavlar listesi (10 Aralık 2026, mobil kalite paketi PR-5): solda tarih sütunu, sağda kart; yaklaşan
 * hazırlıklar haftaya göre gruplanır. Günler İstanbul günüyle ("YYYY-MM-DD"), hafta pazartesi başlar
 * (`profile-dashboard.ts` ile aynı). Saf: tarih dışarıdan gelir, sunucu ve tarayıcı aynı sonucu verir.
 */

export type ExamGroupKey = "this-week" | "next-week" | "later" | "undated";

export const EXAM_GROUP_LABEL: Record<ExamGroupKey, string> = {
  "this-week": "Bu hafta",
  "next-week": "Gelecek hafta",
  later: "Daha sonra",
  undated: "Tarih belli değil",
};

const GROUP_ORDER: ExamGroupKey[] = ["this-week", "next-week", "later", "undated"];

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" ya da ISO zaman damgasının gün kısmı; geçersizse null. */
export function examDay(value: string | null | undefined): string | null {
  const day = (value ?? "").slice(0, 10);
  return DAY_RE.test(day) ? day : null;
}

/** İki gün arasındaki gün farkı (`date - today`). */
export function dayDiff(today: string, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Sınava göreli söz: "Bugün", "Yarın", "N gün sonra"; geçmişte "Dün", "N gün önce". */
export function relativeDayLabel(today: string, date: string): string {
  const diff = dayDiff(today, date);
  if (diff === 0) return "Bugün";
  if (diff === 1) return "Yarın";
  if (diff > 1) return `${diff} gün sonra`;
  if (diff === -1) return "Dün";
  return `${-diff} gün önce`;
}

export type ExamDateColumn = { day: string; month: string; relative: string };

/** Tarih sütunu: gün numarası, ay kısaltması, altında göreli söz. Tarih yoksa null. */
export function examDateColumn(date: string | null | undefined, today: string): ExamDateColumn | null {
  const day = examDay(date);
  if (!day) return null;
  const [, month, dayOfMonth] = day.split("-");
  return {
    day: String(Number(dayOfMonth)),
    month: MONTHS[Number(month) - 1] ?? "",
    relative: relativeDayLabel(today, day),
  };
}

/** Hangi grup: bu hafta (pazartesi–pazar), gelecek hafta, daha sonra; tarihsiz ayrı. */
export function examGroupOf(date: string | null | undefined, today: string): ExamGroupKey {
  const day = examDay(date);
  if (!day) return "undated";
  const monday = addDays(today, -(isoWeekday(today) - 1));
  if (day <= addDays(monday, 6)) return "this-week";
  if (day <= addDays(monday, 13)) return "next-week";
  return "later";
}

type Dated = { examDate?: string | null };

/**
 * Yaklaşanlar: tarihliler en yakın önce, gruplara ayrılır; tarihsizler sonda ve gelen sırayla (en yeni önce).
 * Boş grup döndürülmez.
 */
export function groupUpcoming<T extends Dated>(cards: readonly T[], today: string): { key: ExamGroupKey; label: string; cards: T[] }[] {
  const dated = cards
    .map((card, index) => ({ card, index, day: examDay(card.examDate) }))
    .sort((a, b) => {
      if (a.day && b.day) return a.day < b.day ? -1 : a.day > b.day ? 1 : a.index - b.index;
      if (a.day) return -1;
      if (b.day) return 1;
      return a.index - b.index;
    });
  const groups = new Map<ExamGroupKey, T[]>();
  for (const { card } of dated) {
    const key = examGroupOf(card.examDate, today);
    groups.set(key, [...(groups.get(key) ?? []), card]);
  }
  return GROUP_ORDER.filter((key) => groups.has(key)).map((key) => ({ key, label: EXAM_GROUP_LABEL[key], cards: groups.get(key)! }));
}

/** Geçmiş: en yakın geçmiş önce. */
export function sortPast<T extends Dated>(cards: readonly T[]): T[] {
  return [...cards].sort((a, b) => (examDay(b.examDate) ?? "").localeCompare(examDay(a.examDate) ?? ""));
}

export type ExamListTab = "upcoming" | "drafts" | "past";

export const EXAM_TAB_LABEL: Record<ExamListTab, string> = {
  upcoming: "Yaklaşanlar",
  drafts: "Taslaklar",
  past: "Geçmiş",
};

/** Sekme adı sayısıyla: "Yaklaşanlar 3". */
export function examTabLabel(tab: ExamListTab, count: number): string {
  return `${EXAM_TAB_LABEL[tab]} ${count}`;
}

/** Kartın altındaki tamamlama ve hedef satırı. Hedef 1–100 değilse yazılmaz. */
export function examCardProgressLine(progressPct: number, targetScore: number | null): string {
  const pct = trPercent(progressPct);
  const target = targetScore != null && targetScore > 0 && targetScore <= 100 ? ` · Hedef %${Math.round(targetScore)}` : "";
  return `${pct} tamamlandı${target}`;
}

/** Listenin altındaki "Yeni hazırlık başlat" seçenekleri (bugünkü yollar). */
export const NEW_PREP_OPTIONS: { id: string; label: string; detail: string; href: string }[] = [
  { id: "not", label: "Notunu yükle", detail: "PDF, slayt, Word ya da fotoğraf", href: "/deneme-sinavlari/olustur" },
  { id: "mufredat", label: "Hazır müfredat", detail: "Sınıfını ve dersini seç", href: "/deneme-sinavlari/mufredat" },
  { id: "resmi", label: "Resmî sınav", detail: "LGS, YKS, KPSS ve daha fazlası", href: "/deneme-sinavlari/resmi" },
];
