/**
 * Ana ekran widget'ı (L-6, 11 Aralık 2026). Saf: sunucunun widget'a verdiği veri, hazırlık seçimi ve widget'ın
 * ekranda neyi çizeceği. Widget ağa çıkmaz; uygulama veriyi `GET /api/app/widget`'tan alır ve yerel tarafa yazar
 * (`CortexDevice.setWidgetData`). Kalan gün, "bugün çalıştın mı" ve seri widget'ta, telefonun gününe göre yeniden
 * hesaplanır: uygulama günlerce açılmasa da widget bayat bir "bugün"ü göstermez.
 *
 * `widgetView` yerel kodun (Android `CortexWidgetView.java`, iOS `CortexWidget.swift`) aynı kararının TypeScript
 * karşılığıdır; metinler `WIDGET_COPY`'de ve yerel dosyalarda birebir aynıdır (bekçi test tutar).
 */

import { addDays, isoWeekday } from "@/lib/istanbul-day";

export const WIDGET_PAYLOAD_VERSION = 1;

/** Uygulamanın widget'a yazdığı veri. Alan adları yerel kodla aynı (Android SharedPreferences, iOS App Group). */
export type WidgetPayload = {
  v: typeof WIDGET_PAYLOAD_VERSION;
  reviewDueOn?: string;
  prepId: string | null;
  prepTitle: string | null;
  /** "YYYY-MM-DD"; sınavı geçmiş ya da tarihsiz hazırlıkta null. */
  examDate: string | null;
  /** Verinin yazıldığı gün geçerli seri (dondurma dahil, `liveStreak`). */
  streak: number;
  /** Son çalışma günü "YYYY-MM-DD" (İstanbul); hiç yoksa null. */
  lastActiveDay: string | null;
  nextStepTitle: string | null;
  /** "{tür} · {süre}", örn. "Konu testi · 15 dk". */
  nextStepMeta: string | null;
  /** Haftanın yedi günü, pazartesiden başlar; çalışılan gün true. */
  weekDots: boolean[];
  /** Noktaların ait olduğu haftanın pazartesisi. Hafta değişmişse widget noktaları boş çizer. */
  weekStart: string;
};

/** Widget'ın ve uygulamanın metinleri. Yerel dosyalarda birebir aynı yazılır. */
export const WIDGET_COPY = {
  openApp: "Cortex Plus'ı aç",
  startToday: "Bugün",
  startTodayEm: "başla.",
  streakWaits: "Serin seni bekliyor",
  examLabel: "SINAVA",
  nextLabel: "SIRADAKİ",
  streakLabel: "SERİ",
  days: "gün",
  examToday: "Bugün",
  examTodayUnit: "sınav günü",
  streakSuffix: "günlük seri",
  streakDone: "Bugün tamam",
  noPrepTitle: "Bir hazırlık başlat",
  noPrepMeta: "Notunu yükle, yolun çıksın",
  pathDone: "Yolun tamam",
  pathDoneMeta: "Tekrarla ya da yeni bir hazırlık kur",
  smallLabel: "Sınav sayacı",
  mediumLabel: "Sınav ve sıradaki adım",
  description: "Sınavına kalan gün, serin ve sıradaki adımın",
} as const;

export type WidgetPrepCandidate = {
  id: string;
  title: string | null;
  exam_type: string | null;
  exam_date: string | null;
  created_at: string | null;
};

/**
 * Widget'ın hazırlığı: son çalışılan (sınavı geçmediyse), yoksa sınavı en yakın olan, yoksa en yeni. Hedef kaydı ve
 * stüdyonun geçici denemesi gelen listede yoktur (sorgu süzer).
 */
export function pickWidgetPrep(
  preps: readonly WidgetPrepCandidate[],
  lastStudiedId: string | null,
  today: string,
): WidgetPrepCandidate | null {
  const live = preps.filter((prep) => !prep.exam_date || prep.exam_date.slice(0, 10) >= today);
  if (!live.length) return null;
  const last = lastStudiedId ? live.find((prep) => prep.id === lastStudiedId) : undefined;
  if (last) return last;
  const dated = live
    .filter((prep) => prep.exam_date)
    .sort((a, b) => String(a.exam_date).localeCompare(String(b.exam_date)));
  if (dated.length) return dated[0]!;
  return [...live].sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))[0]!;
}

/** Haftanın pazartesisi. */
export function weekStartOf(day: string): string {
  return addDays(day, 1 - isoWeekday(day));
}

/** Pazartesiden pazara yedi nokta: çalışılan günler. */
export function weekDotsFor(activeDays: Iterable<string>, today: string): boolean[] {
  const monday = weekStartOf(today);
  const active = new Set([...activeDays].map((day) => String(day).slice(0, 10)));
  return Array.from({ length: 7 }, (_, index) => active.has(addDays(monday, index)));
}

/** Uygulamanın gönderdiği veri yerel tarafa gitmeden önce şekle sokulur; bozuk alan boş sayılır. */
export function normalizeWidgetPayload(input: unknown): WidgetPayload | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const day = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.trim() ? value.trim().replace(/\s+/g, " ").slice(0, max) : null;
  const weekStart = day(raw.weekStart);
  if (!weekStart) return null;
  const dots = Array.isArray(raw.weekDots) ? raw.weekDots.slice(0, 7).map((dot) => dot === true) : [];
  while (dots.length < 7) dots.push(false);
  const streak = Number(raw.streak);
  return {
    v: WIDGET_PAYLOAD_VERSION,
    prepId: typeof raw.prepId === "string" && /^[0-9a-f-]{8,64}$/i.test(raw.prepId) ? raw.prepId : null,
    prepTitle: text(raw.prepTitle, 80),
    examDate: day(raw.examDate),
    ...(day(raw.reviewDueOn) ? { reviewDueOn: day(raw.reviewDueOn)! } : {}),
    streak: Number.isFinite(streak) && streak > 0 ? Math.min(9999, Math.floor(streak)) : 0,
    lastActiveDay: day(raw.lastActiveDay),
    nextStepTitle: text(raw.nextStepTitle, 90),
    nextStepMeta: text(raw.nextStepMeta, 60),
    weekDots: dots,
    weekStart,
  };
}

/** İki gün arası (b − a), gün olarak. */
export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export type WidgetView =
  | { kind: "signedOut" }
  | {
      kind: "ready";
      reviewReady?: boolean;
      prepId: string | null;
      prepTitle: string | null;
      /** Sınava kalan gün; sınav yoksa (ya da geçtiyse) null. 0 = bugün. */
      daysLeft: number | null;
      studiedToday: boolean;
      /** Bugün ya da dün çalışıldıysa yazılan seri; aksi hâlde 0 (seri koptu ya da bugün başlamadı). */
      streak: number;
      nextStepTitle: string | null;
      nextStepMeta: string | null;
      weekDots: boolean[];
      /** Bugünün noktası (0 = pazartesi). */
      todayIndex: number;
    };

/** Widget bugün ne çizer? Yerel kodun karar tablosu; `today` telefonun İstanbul günü. */
export function widgetView(payload: WidgetPayload | null, today: string): WidgetView {
  if (!payload) return { kind: "signedOut" };
  const review = !payload.prepId && !!payload.reviewDueOn && payload.reviewDueOn <= today;
  const yesterday = addDays(today, -1);
  const studiedToday = payload.lastActiveDay === today;
  const streak = payload.lastActiveDay === today || payload.lastActiveDay === yesterday ? payload.streak : 0;
  const left = payload.examDate ? dayDiff(today, payload.examDate) : null;
  const sameWeek = payload.weekStart === weekStartOf(today);
  const todayIndex = isoWeekday(today) - 1;
  const weekDots = sameWeek ? [...payload.weekDots] : Array.from({ length: 7 }, () => false);
  if (studiedToday) weekDots[todayIndex] = true;
  return {
    kind: "ready",
    prepId: payload.prepId,
    prepTitle: payload.prepTitle,
    daysLeft: left != null && left >= 0 ? left : null,
    studiedToday,
    streak,
    ...(review ? { reviewReady: true } : {}),
    nextStepTitle: review ? "Tekrar zamanı" : payload.nextStepTitle,
    nextStepMeta: review ? "Kartlarını aç" : payload.nextStepMeta,
    weekDots,
    todayIndex,
  };
}

/** Widget'a dokununca açılan uygulama yolu: hazırlık varsa onun sayfası, yoksa ana ekran. */
export function widgetPath(view: WidgetView): string {
  if (view.kind === "ready" && view.reviewReady) return "/tekrar";
  return view.kind === "ready" && view.prepId ? `/deneme-sinavlari/${view.prepId}` : "/ogretmen";
}

/** Seri satırı: "{N} günlük seri"; seri yoksa "Serin seni bekliyor". */
export function streakLine(streak: number): string {
  return streak > 0 ? `${streak} ${WIDGET_COPY.streakSuffix}` : WIDGET_COPY.streakWaits;
}
