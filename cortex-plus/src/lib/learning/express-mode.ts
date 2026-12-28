/**
 * K5 Ekspres mod (18 Aralık 2026). Son 24 saatte hazırlık sayfasında "Ekspres modu aç" kartı:
 * henüz hazır olmadığın her konu için yaklaşık 5 dakikalık kısa ders ve soru seti (A6 puanı varsa en zayıftan), en sonda
 * Sınav Sabahı Kağıdı. Sırayı A7 `decideNext` belirler (bu modül yalnız sonucunu okur). Kredi normal tarifeyle, adım
 * açılınca.
 *
 * Saf ve belirlenimci: sorgu yok, saat dışarıdan. Bayrak `express_mode` (varsayılan kapalı); bayrak kapalıyken hiçbir
 * istem ve davranış değişmez (`expressLessonLine(undefined) === ""`). Tercih göçsüz: `learning_preferences.expressMode`.
 * Ekleme yeri (yolun bölümlerine bağlı) ayrı modülde: `express-path.ts`.
 */
import { istanbulDay } from "@/lib/istanbul-day";
import { examTimeFromPreferences } from "./exam-time";
import { activePathNode, isPassedStatus } from "@/lib/learning/path-step-access";
import type { Decision } from "@/lib/learning/decide-next";

export const EXPRESS_MODE_FLAG = "express_mode";
export const EXPRESS_HOURS = 24;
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
 * K034 · Saat belirtilmişse İstanbul'da sınav başlamadan önceki son 24 saat.
 * Saat girilmemişse sınav saati uydurmadan yalnız bugün ve yarın kartını kullan.
 * Sayfa ve açılış isteği aynı kurala tabi, istemcinin saati belirleyici değil.
 */
export function expressWindow(examDate: string | null | undefined, now: Date, preferences?: unknown): ExpressWindow | null {
  if (!examDate || !DAY_RE.test(examDate) || !Number.isFinite(now.getTime())) return null;
  const midnight = Date.parse(examDate + "T00:00:00Z");
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== examDate) return null;
  const days = (midnight - Date.parse(istanbulDay(now) + "T00:00:00Z")) / DAY_MS;
  if (days < 0 || days > 1) return null;
  const { time } = examTimeFromPreferences(preferences);
  if (time) {
    const left = Date.parse(examDate + "T" + time + ":00+03:00") - now.getTime();
    if (left <= 0 || left > EXPRESS_HOURS * 3_600_000) return null;
  }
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
    `Ekran ve kavram sayısında bu istemdeki ve sistemdeki aralıklar yerine şu geçerli: en çok ${EXPRESS_CONCEPT_CAP} kavram ` +
    `(tercihen 1), toplam 3-${EXPRESS_SCREEN_CAP} ekran; ilk ekran yine kısa anlatım ve sonunda tek soru, her ekran bir ` +
    "soruyla biter. Her kavramın dört parçası kısa derste de eksiksiz: kısa tanım (text), kural ya da formül (formula, " +
    "procedure ya da table), bir çözümlü örnek (example) ve soru (check). OMURGA, KİLİT BİLGİLER ve SINAVDA SORULUR " +
    "listelerinin hepsini işlemek zorunlu değil: sınavda en sık sorulan tanımı ve kuralı ya da formülü ve en olası sınav " +
    "tuzağını seç. Kısalık doğruluktan taviz değildir: kaynak kuralı ve sayı önceliği aynen geçerli; sayı, eşik, birim ve " +
    "formül kaynaktaki yazımıyla."
  );
}

/**
 * Denetçinin ekspres satırı: kısalık eksik sayılmaz, doğruluk kuralları aynen. Kapalıyken boş.
 * Not: canlı ders hattı 26 Ekim'deki "tek geçiş"ten beri denetçi istemini (`verifyUserPrompt`, `verifyPartUserPrompt`)
 * çağırmıyor; ikinci aşama hafif doğrulayıcıdır (`lesson-sanity`, kapsamı yargılamaz, ekspresten etkilenmez). Bu satır
 * yalnız denetçi istemi yeniden devreye girerse okunur.
 */
export function expressVerifyLine(on?: boolean): string {
  if (!on) return "";
  return (
    `EKSPRES DERS: Bu ders bilerek kısa (yaklaşık ${EXPRESS_LESSON_MINUTES} dakika, en çok ${EXPRESS_SCREEN_CAP} ekran) bir ` +
    "tekrar dersidir. Kaynağın, OMURGA'nın ya da SINAVDA SORULUR listesinin her maddesinin işlenmemesi eksik sayılmaz. " +
    "Yazılan her bilgi yine bütün kurallarla denetlenir: kaynak kuralı, sayı önceliği, cevap anahtarı ve soru kuralları."
  );
}

/**
 * Ekspres düğümün işareti (`session_meta.express`, `expressUnitId`); işaretsiz düğümde `express: false`.
 * `expressUnitId` yalnız ekspres uç yazar: ekspres düğümde ve ekspres tura alınan plan testinde (orada `express` yok,
 * plan testi yolda kendi adıyla ve kendi konusunda kalır).
 */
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

/** Ekspres düğümün yoldaki tür adı ("Ekspres ders", "Ekspres test"); ekspres değilse null. */
export function expressStepLabel(kind: string, meta: unknown): string | null {
  if (!isExpressNodeMeta(meta)) return null;
  if (kind === "lesson") return EXPRESS_COPY.lessonTitle;
  if (kind === EXPRESS_TEST_KIND) return EXPRESS_COPY.quizTitle;
  return null;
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

/**
 * Ekspres turunu bitmiş üniteler: ünitenin ekspres turdaki soru seti geçilmiş (bitti ya da atlandı). Soru seti eklenen
 * ekspres test ya da tura alınan plan testi olabilir (ikisini de yalnız ekspres uç `expressUnitId` ile işaretler).
 * `decideNext`'e verilmez.
 */
export function expressCoveredUnits(nodes: readonly ExpressNodeRef[]): Set<string> {
  const covered = new Set<string>();
  for (const node of nodes) {
    if (node.unitId && node.kind === EXPRESS_TEST_KIND && isPassedStatus(node.status)) covered.add(node.unitId);
  }
  return covered;
}

export type ExpressStep =
  /**
   * `reuseNodeId`: yeni düğüm eklenmez, bu düğüm açılır. `adopt`: düğüm planın kendi konu testi; ekspres tura alınır
   * (`expressUnitId` yazılır), adı ve yeri değişmez.
   */
  | { kind: "lesson" | "quiz"; unitId: string; reuseNodeId: string | null; adopt?: true }
  | { kind: "cram" };

/**
 * Sıradaki ekspres adım. Ünite `decideNext`'ten gelir (kural (a): sınav yakın, hazır olmayan en düşük puanlı ünite);
 * kural başka bir şey dediyse ya da ünite yoksa ekspres tur bitti: Sınav Sabahı Kağıdı. Ünitenin ekspres dersi
 * geçilmediyse kısa ders, geçildiyse soru seti; ünitenin açık ekspres düğümü varsa yenisi eklenmez (`reuseNodeId`).
 * Soru setinde: `decideNext`'in önerdiği ünite testi (`decision.nodeId`) yolun etkin adımıysa yenisi eklenmez, o
 * kullanılır (aynı ünitenin iki konu testi art arda gelmesin, iki kez kredi ödenmesin).
 */
export function expressNextStep(input: {
  decision: Pick<Decision, "rule" | "topicId"> & { nodeId?: string | null };
  nodes: readonly ExpressNodeRef[];
}): ExpressStep {
  const { decision } = input;
  if (decision.rule !== "exam_close" || !decision.topicId) return { kind: "cram" };
  const unitId = decision.topicId;
  const mine = [...input.nodes]
    .filter((node) => node.unitId === unitId && !hidden(node))
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const openOf = (kind: string) => mine.find((node) => node.kind === kind && !isPassedStatus(node.status))?.id ?? null;
  const lessonPassed = mine.some((node) => node.express && node.kind === "lesson" && isPassedStatus(node.status));
  if (!lessonPassed) return { kind: "lesson", unitId, reuseNodeId: openOf("lesson") };
  const open = openOf(EXPRESS_TEST_KIND);
  if (open) return { kind: "quiz", unitId, reuseNodeId: open };
  const planned = decision.nodeId ? input.nodes.find((node) => node.id === decision.nodeId) : undefined;
  if (
    planned &&
    planned.kind === EXPRESS_TEST_KIND &&
    !hidden(planned) &&
    !isPassedStatus(planned.status) &&
    activePathNode(input.nodes)?.id === planned.id
  ) {
    return { kind: "quiz", unitId, reuseNodeId: planned.id, adopt: true };
  }
  return { kind: "quiz", unitId, reuseNodeId: null };
}

/**
 * Kart ve uç metinleri tek yerde. Kısa, sade; tutulamayan söz yok. Not, A6 puanı olsa da olmasa da doğru kalır: hazır
 * olan ünite (A6 "ready") tura girmez; puan yoksa her ünite henüz hazır sayılmaz ve yol sırasıyla gelir. "En zayıf" ve
 * "son durum" bu yüzden yazılmaz (puan yoksa sırayı plan belirler).
 */
export const EXPRESS_COPY = {
  label: "Ekspres mod",
  open: "Ekspres modu aç",
  next: "Sıradaki adıma geç",
  busy: "Hazırlanıyor…",
  note:
    `Henüz hazır olmadığın konular için yaklaşık ${EXPRESS_LESSON_MINUTES} dakikalık kısa ders ve soru seti, en sonda ` +
    "Sınav Sabahı Kağıdı. Her adım normal kredisiyle açılır.",
  activeNote: "Ekspres mod açık. Sıradaki adım, henüz hazır olmadığın konulardan seçilir.",
  failed: "Ekspres adım şu an hazırlanamadı. Biraz sonra yeniden dene.",
  closed: `Ekspres mod sınavdan önceki son ${EXPRESS_HOURS} saatte açılır. Saat girilmediyse sınavın bugün veya yarın olması gerekir.`,
  lessonTitle: "Ekspres ders",
  quizTitle: "Ekspres test",
} as const;

/** Tam gün kaldığını iddia etmeden sınavın takvim gününü göster. */
export function expressBadge(window: ExpressWindow): string {
  return window.examDay ? "Sınav bugün" : "Sınav yarın";
}

/** Eklenen ekspres düğümün adı: "Ekspres ders · Hücre Zarı". */
export function expressNodeTitle(kind: "lesson" | "quiz", topicTitle: string): string {
  return `${kind === "lesson" ? EXPRESS_COPY.lessonTitle : EXPRESS_COPY.quizTitle} · ${topicTitle.trim()}`.slice(0, 200);
}
