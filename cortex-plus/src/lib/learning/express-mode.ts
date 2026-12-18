/**
 * K5 Ekspres mod (18 Aralık 2026). Sınava 2 gün ya da daha az kaldığında hazırlık sayfasında "Ekspres modu aç" kartı:
 * her konu için yaklaşık 5 dakikalık kısa ders, A6 konu durumuna göre en zayıf konulardan soru seti, en sonda Sınav
 * Sabahı Kağıdı. Sırayı A7 `decideNext` belirler (bu modül yalnız sonucunu okur). Kredi normal tarifeyle, adım açılınca.
 *
 * Saf ve belirlenimci: sorgu yok, saat dışarıdan. Bayrak `express_mode` (varsayılan kapalı); bayrak kapalıyken hiçbir
 * istem ve davranış değişmez (`expressLessonLine(undefined) === ""`). Tercih göçsüz: `learning_preferences.expressMode`.
 */
import { activePathNode, isPassedStatus } from "@/lib/learning/path-step-access";
import type { Decision } from "@/lib/learning/decide-next";

export const EXPRESS_MODE_FLAG = "express_mode";
/** Kart sınava bu kadar gün ya da daha az kalınca görünür (sınav günü dahil). A7'nin "sınav yakın" eşiği (3) içinde. */
export const EXPRESS_DAYS = 2;
/** Kısa dersin hedef süresi (yolda "~5 dk"). */
export const EXPRESS_LESSON_MINUTES = 5;
/** Kısa dersin ekran ve kavram tavanı (yapı denetimi ve yazar istemi aynı sayıyı okur). */
export const EXPRESS_SCREEN_CAP = 4;
export const EXPRESS_CONCEPT_CAP = 2;
/** Ekspres soru seti türü (konu testi, 4 Kredi; tarife `config.ts`). */
export const EXPRESS_TEST_KIND = "quiz" as const;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export type ExpressWindow = { days: number; examDay: boolean };

/**
 * Ekspres penceresi: sınav tarihi var, geçmemiş ve en çok `EXPRESS_DAYS` gün kaldı. Gün farkı İstanbul günleriyle
 * (`today` dışarıdan, "YYYY-MM-DD"); sınav günü 0. Pencere dışında null.
 */
export function expressWindow(examDate: string | null | undefined, today: string): ExpressWindow | null {
  if (typeof examDate !== "string") return null;
  const exam = examDate.slice(0, 10);
  const day = today.slice(0, 10);
  if (!DAY_RE.test(exam) || !DAY_RE.test(day)) return null;
  const days = Math.round((Date.parse(`${exam}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY_MS);
  if (!Number.isFinite(days) || days < 0 || days > EXPRESS_DAYS) return null;
  return { days, examDay: days === 0 };
}

export type ExpressPreference = { on: true; at: string };

/** Göçsüz tercih (`learning_preferences.expressMode`); tanınmayan biçim yok sayılır. */
export function parseExpressPreference(raw: unknown): ExpressPreference | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as { on?: unknown; at?: unknown };
  if (row.on !== true) return null;
  const at = typeof row.at === "string" && Number.isFinite(Date.parse(row.at)) ? row.at.slice(0, 40) : "";
  return at ? { on: true, at } : null;
}

/**
 * Yazarın ekspres satırı (teacherUserPrompt ve ondan türeyen istemler). Kapalıyken boş: istem baytı baytına aynı.
 * Sistem istemine (TEACHER_SYSTEM) dokunmaz; kaynak kuralı ve sayı önceliği (SOURCE_NUMBER_PRIORITY) aynen geçerli.
 */
export function expressLessonLine(on?: boolean): string {
  if (!on) return "";
  return (
    `EKSPRES DERS (sınava çok az kaldı): Bu, konunun yaklaşık ${EXPRESS_LESSON_MINUTES} dakikalık kısa tekrar dersidir. ` +
    `Ekran ve kavram sayısında bu istemdeki ve sistemdeki aralıklar yerine şu geçerli: en çok ${EXPRESS_CONCEPT_CAP} kavram, toplam 3-${EXPRESS_SCREEN_CAP} ` +
    "ekran; ilk ekran yine kısa anlatım ve sonunda tek soru, her ekran bir soruyla biter. OMURGA, KİLİT BİLGİLER ve " +
    "SINAVDA SORULUR listelerinin hepsini işlemek zorunlu değil: sınavda en sık sorulan tanımı ve kuralı ya da formülü, en " +
    "olası sınav tuzağını ve bir çözümlü örneği seç. Kısalık doğruluktan taviz değildir: kaynak kuralı ve sayı önceliği " +
    "aynen geçerli; sayı, eşik, birim ve formül kaynaktaki yazımıyla."
  );
}

/** Denetçinin ekspres satırı: kısalık eksik sayılmaz, doğruluk kuralları aynen. Kapalıyken boş. */
export function expressVerifyLine(on?: boolean): string {
  if (!on) return "";
  return (
    `EKSPRES DERS: Bu ders bilerek kısa (yaklaşık ${EXPRESS_LESSON_MINUTES} dakika, en çok ${EXPRESS_SCREEN_CAP} ekran) bir ` +
    "tekrar dersidir. Kaynağın, OMURGA'nın ya da SINAVDA SORULUR listesinin her maddesinin işlenmemesi eksik sayılmaz. " +
    "Yazılan her bilgi yine bütün kurallarla denetlenir: kaynak kuralı, sayı önceliği, cevap anahtarı ve soru kuralları."
  );
}

/** Ekspres düğümün işareti (`session_meta.express`, `expressUnitId`); işaretsiz düğümde `express: false`. */
export function readExpressMeta(raw: unknown): { express: boolean; unitId: string | null } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { express: false, unitId: null };
  const meta = raw as { express?: unknown; expressUnitId?: unknown };
  return {
    express: meta.express === true,
    unitId: typeof meta.expressUnitId === "string" && meta.expressUnitId.trim() ? meta.expressUnitId.trim() : null,
  };
}

export function isExpressNodeMeta(raw: unknown): boolean {
  return readExpressMeta(raw).express;
}

export type ExpressNodeRef = {
  id: string;
  kind: string;
  status: string;
  sortOrder: number;
  express: boolean;
  unitId: string | null;
};

const hidden = (node: ExpressNodeRef) => node.status === "hidden";

/** Ekspres turunu bitmiş üniteler: ekspres soru seti geçilmiş (bitti ya da atlandı). `decideNext`'e verilmez. */
export function expressCoveredUnits(nodes: readonly ExpressNodeRef[]): Set<string> {
  const covered = new Set<string>();
  for (const node of nodes) {
    if (node.express && node.unitId && node.kind === EXPRESS_TEST_KIND && isPassedStatus(node.status)) covered.add(node.unitId);
  }
  return covered;
}

export type ExpressStep =
  | { kind: "lesson" | "quiz"; unitId: string; reuseNodeId: string | null }
  | { kind: "cram" };

/**
 * Sıradaki ekspres adım. Ünite `decideNext`'ten gelir (kural (a): sınav yakın, hazır olmayan en düşük puanlı ünite);
 * kural başka bir şey dediyse ya da ünite yoksa ekspres tur bitti: Sınav Sabahı Kağıdı. Ünitenin ekspres dersi
 * geçilmediyse kısa ders, geçildiyse soru seti; ünitenin açık ekspres düğümü varsa yenisi eklenmez (`reuseNodeId`).
 */
export function expressNextStep(input: {
  decision: Pick<Decision, "rule" | "topicId">;
  nodes: readonly ExpressNodeRef[];
}): ExpressStep {
  const { decision } = input;
  if (decision.rule !== "exam_close" || !decision.topicId) return { kind: "cram" };
  const unitId = decision.topicId;
  const mine = [...input.nodes]
    .filter((node) => node.express && node.unitId === unitId && !hidden(node))
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const openOf = (kind: string) => mine.find((node) => node.kind === kind && !isPassedStatus(node.status))?.id ?? null;
  const lessonPassed = mine.some((node) => node.kind === "lesson" && isPassedStatus(node.status));
  if (!lessonPassed) return { kind: "lesson", unitId, reuseNodeId: openOf("lesson") };
  return { kind: "quiz", unitId, reuseNodeId: openOf(EXPRESS_TEST_KIND) };
}

/**
 * Eklenecek ekspres düğümün yeri: yolun etkin adımının hemen önü (`exam_path_insert_after` p_after_sort + 1'e koyar),
 * böylece yeni düğüm sıralı yolda etkin adım olur ve kilitsiz açılır. Etkin adım yoksa (yol bitti) yolun sonu.
 */
export function expressInsertPlace<T extends { id: string; status: string; sortOrder: number; dayIndex: number }>(
  nodes: readonly T[],
): { afterSort: number; dayIndex: number | null } {
  const active = activePathNode(nodes);
  if (active) return { afterSort: active.sortOrder - 1, dayIndex: active.dayIndex };
  const last = [...nodes].sort((a, b) => b.sortOrder - a.sortOrder)[0] ?? null;
  return { afterSort: last?.sortOrder ?? 0, dayIndex: last?.dayIndex ?? null };
}

/** Kart ve uç metinleri tek yerde. Kısa, sade; tutulamayan söz yok. */
export const EXPRESS_COPY = {
  label: "Ekspres mod",
  open: "Ekspres modu aç",
  next: "Sıradaki adıma geç",
  busy: "Hazırlanıyor…",
  note:
    `Her konu için yaklaşık ${EXPRESS_LESSON_MINUTES} dakikalık kısa ders, en zayıf konularından soru seti, en sonda ` +
    "Sınav Sabahı Kağıdı. Sırayı konularındaki son durum belirler; her adım normal kredisiyle açılır.",
  activeNote: "Ekspres mod açık. Sıradaki adım konularındaki son duruma göre seçilir.",
  failed: "Ekspres adım şu an hazırlanamadı. Biraz sonra yeniden dene.",
  closed: `Ekspres mod yalnız sınava ${EXPRESS_DAYS} gün ya da daha az kalınca açılır.`,
  lessonTitle: "Ekspres ders",
  quizTitle: "Ekspres test",
} as const;

/** Kartın rozeti: "Sınava 2 gün", "Sınava 1 gün", "Sınav bugün". */
export function expressBadge(window: ExpressWindow): string {
  return window.examDay ? "Sınav bugün" : `Sınava ${window.days} gün`;
}

/** Eklenen ekspres düğümün adı: "Ekspres ders · Hücre Zarı". */
export function expressNodeTitle(kind: "lesson" | "quiz", topicTitle: string): string {
  return `${kind === "lesson" ? EXPRESS_COPY.lessonTitle : EXPRESS_COPY.quizTitle} · ${topicTitle.trim()}`.slice(0, 200);
}
