import { studyReminderAllowed } from "@/lib/learning/study-availability";
import { STUDY_SLOTS, daysBetween, istanbulClock, type StudyHour } from "@/lib/notifications/schedule";
import { weekdayOf, type Weekday } from "@/lib/schedule/weekly-schedule";

/*
  Yerel çalışma hatırlatması (26 Kasım 2026, mobil 1. adım). Uygulama, öğrencinin seçtiği çalışma saatinde (18:30 /
  19:00 / 20:00 / 21:00) önümüzdeki günler için telefonda hatırlatma kurar; bildirim telefonun kendisinden çıkar, internet
  ya da anlık bildirim anahtarı gerekmez. Planı sunucu çıkarır (bu dosya, saf), uygulama her açılışta ve öne gelişte
  planı yeniden kurar (`src/lib/platform/native-reminders.ts`).

  Kurallar:
  - "Uygulama içi bildirimler" kapalıysa ya da hazırlık, ders akşamı ve bekleyen tekrar yoksa hatırlatma yok.
  - Bugün çalışmışsa ya da bugünün saati geçtiyse ilk hatırlatma yarın.
  - Sınav günü ve sonrası hatırlatma yok; sınavdan önceki son 30 gün sınava kalan gün sayısıyla.
  - Saatler Türkiye saatiyle (UTC+3, yaz saati yok).
  - Aynı akşam sunucunun anlık bildirimiyle çift gelmesin: son `LOCAL_REMINDER_WINDOW_DAYS` günde uygulamayı açmış
    cihaza sunucu çalışma hatırlatmasını anlık bildirimle göndermez (`push.ts`); o cihazı bu plan karşılar.
*/

export const LOCAL_REMINDER_DAYS = 14;
export const LOCAL_REMINDER_WINDOW_DAYS = LOCAL_REMINDER_DAYS;
/** Yerel bildirim kimlikleri bu aralıkta: yeniden kurarken önce hepsi silinir. */
export const LOCAL_REMINDER_ID_BASE = 61_000;
export const LOCAL_REMINDER_ID_SPAN = 100;
const COUNTDOWN_DAYS = 30;
const MIN_LEAD_MS = 5 * 60 * 1000;

export type LocalReminderItem = { id: number; at: string; title: string; body: string; path: string };
export type LocalReminderPlan = { enabled: boolean; items: LocalReminderItem[] };

/**
 * Ders programındaki, bir hazırlıkla eşleşen ders (L-5, 11 Aralık 2026). Ders gününden önceki akşam o akşamın çalışma
 * hatırlatmasının yerine "Yarın {ders} dersin var" kurulur ve hazırlığın sıradaki adımına gider. Eşleşme yoksa yok.
 */
export type ClassEve = {
  day: Weekday;
  start: string;
  subject: string;
  prepId: string;
  prepTitle: string | null;
  examDate: string | null;
  /** Hazırlığın sıradaki adımı (yoksa hazırlık sayfası). */
  path: string;
};

export type LocalReminderInput = {
  now: Date;
  inAppNotifications: boolean;
  studyHour: StudyHour;
  prep: { id: string; title: string | null; examDate: string | null; days?: number[] | null; availability?: unknown } | null;
  studiedToday: boolean;
  classEves?: readonly ClassEve[];
  reviewDueOn?: string | null;
};

const GENERAL_LINES: readonly { title: string; body: (prep: string) => string }[] = [
  { title: "Kaldığın yer seni bekliyor", body: (prep) => `${prep}: kaldığın yerden tek bir adımla devam et.` },
  { title: "Bugün 5 dakikan var mı?", body: (prep) => `${prep}: kısa bir adım bile bugünü kazandırır.` },
  { title: "Bugünkü adımın hazır", body: (prep) => `${prep}: sıradaki adım seni bekliyor.` },
];

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function prepLabel(title: string | null): string {
  const clean = String(title ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "Sınav hazırlığın";
  return clean.length > 60 ? `${clean.slice(0, 59).trimEnd()}…` : clean;
}

/** O günün hatırlatma metni. Sınav günü ve sonrası için null. */
export function localReminderMessage(day: string, examDate: string | null, prepTitle: string | null, dayIndex: number) {
  const prep = prepLabel(prepTitle);
  if (examDate) {
    const left = daysBetween(day, examDate);
    if (left <= 0) return null;
    if (left === 1) return { title: "Yarın sınavın var", body: `${prep}: bu akşam kısa bir tekrar en çok işe yarar.` };
    if (left <= COUNTDOWN_DAYS) return { title: `Sınavına ${left} gün kaldı`, body: `${prep}: bugünkü adımın hazır.` };
  }
  const line = GENERAL_LINES[dayIndex % GENERAL_LINES.length];
  return { title: line.title, body: line.body(prep) };
}

export type ReminderPrepCandidate = {
  id: string;
  title: string | null;
  exam_date: string | null;
  exam_type?: string | null;
  study_days?: number[] | null;
  availability?: unknown;
  created_at: string | null;
};

/**
 * Hatırlatmanın anacağı hazırlık: bitmemiş yolu olan, Çalışma Stüdyosu'nun geçici deneme kaydı olmayan, tarihsizse
 * son 21 günde kurulmuş ya da çalışılmış hazırlıklardan sınavı en yakın olan; tarihli yoksa en yeni kurulan.
 */
export function pickReminderPrep(
  preps: readonly ReminderPrepCandidate[],
  unfinished: ReadonlySet<string>,
  isLive: (prep: ReminderPrepCandidate) => boolean,
): ReminderPrepCandidate | null {
  const live = preps.filter((prep) => prep.exam_type !== "deneme" && unfinished.has(prep.id) && isLive(prep));
  const dated = live.filter((prep) => prep.exam_date).sort((a, b) => String(a.exam_date).localeCompare(String(b.exam_date)));
  if (dated.length) return dated[0];
  const undated = [...live].sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  return undated[0] ?? null;
}

/** Akşamın ders hatırlatması: yarın eşleşen ders varsa (sınavı geçmemiş hazırlıktan), yoksa null. */
export function classEveMessage(day: string, classEves: readonly ClassEve[]): { title: string; body: string; path: string } | null {
  const tomorrow = addDays(day, 1);
  const weekday = weekdayOf(tomorrow);
  const due = classEves
    .filter((item) => item.day === weekday && (!item.examDate || tomorrow <= item.examDate))
    .sort((a, b) => a.start.localeCompare(b.start));
  if (!due.length) return null;
  const subjects = [...new Set(due.map((item) => item.subject))];
  const named = subjects.length > 2 ? `${subjects[0]}, ${subjects[1]} ve ${subjects.length - 2} ders daha` : subjects.join(" ve ");
  const first = due[0]!;
  return {
    title: `Yarın ${named} dersin var`,
    body: `${prepLabel(first.prepTitle)}: sıradaki adımı bu akşam aç, derse hazır gir.`,
    path: first.path,
  };
}

export function buildLocalReminderPlan(input: LocalReminderInput): LocalReminderPlan {
  const classEves = input.classEves ?? [];
  if (!input.inAppNotifications || (!input.prep && !classEves.length && !input.reviewDueOn)) return { enabled: false, items: [] };
  const slot = STUDY_SLOTS.find((item) => item.hour === input.studyHour) ?? STUDY_SLOTS[1];
  const today = istanbulClock(input.now).day;
  const hh = String(slot.hour).padStart(2, "0");
  const mm = String(slot.minute).padStart(2, "0");
  const items: LocalReminderItem[] = [];
  for (let index = 0; index < LOCAL_REMINDER_DAYS; index += 1) {
    const day = addDays(today, index);
    const at = new Date(`${day}T${hh}:${mm}:00+03:00`);
    if (index === 0 && at.getTime() - input.now.getTime() < MIN_LEAD_MS) continue;
    // Ders akşamı (L-5): bugün çalışmış olsa da kurulur (yarınki ders için); o akşamın çalışma hatırlatmasının yerine.
    const eve = classEves.length ? classEveMessage(day, classEves) : null;
    if (eve) {
      items.push({ id: LOCAL_REMINDER_ID_BASE + index, at: at.toISOString(), title: eve.title, body: eve.body, path: eve.path });
      continue;
    }
    if (index === 0 && input.studiedToday) continue;
    if (!input.prep) {
      // Sınavsız öğrenciye gerçek bir tekrarı geldiğinde tek hatırlatma. Ders akşamıyla çakışmaz.
      if (input.reviewDueOn && day >= input.reviewDueOn && !items.some((item) => item.path === "/tekrar")) {
        items.push({
          id: LOCAL_REMINDER_ID_BASE + index, at: at.toISOString(),
          title: "Tekrar zamanı", body: "Kartların hazır. Kısa bir tekrar yapalım mı?", path: "/tekrar",
        });
      }
      continue;
    }
    if (!studyReminderAllowed(day, `${hh}:${mm}`, input.prep.days, input.prep.availability)) continue;
    const message = localReminderMessage(day, input.prep.examDate, input.prep.title, index);
    // Sınav günü ve sonrası çalışma hatırlatması yok (ders akşamları kendi hazırlığının tarihine bakar).
    if (!message) continue;
    items.push({
      id: LOCAL_REMINDER_ID_BASE + index,
      at: at.toISOString(),
      title: message.title,
      body: message.body,
      path: `/deneme-sinavlari/${input.prep.id}`,
    });
  }
  return { enabled: items.length > 0, items };
}
