export type PlanNodeKind =
  | "lesson"
  | "podcast"
  | "qa"
  | "quiz"
  | "true_false"
  | "oral"
  | "spaced"
  | "gaps"
  | "focused"
  | "flashcards"
  | "written_exam"
  | "final_check"
  | "readiness";

/** "skipped" (3 Aralık 2026): 0 Kredi ile atlandı; geçilmiş sayılır, tamamlanmış sayılmaz. */
export type NodeStatus = "locked" | "ready" | "done" | "skipped";

/**
 * exam_prep_nodes.session_meta. Takvim kurucusunun yazdığı alanlar;
 * yeni bir anahtar eklenmez.
 */
export type PlanNodeSessionMeta = {
  topicId?: string;
  topicTitle?: string;
  objective?: string;
  sourcePages?: number[];
  durationMinutes?: number;
  role?: "learn" | "practice" | "review" | "mock";
  calendarDate?: string;
  /** Konunun kaçıncı testi (0 konu testi, 1 ikinci, 2 üçüncü); test motoru başka dilim sorar (25 Ekim 2026). */
  practiceVariant?: number;
  /**
   * Ara sınavdan bir gün önceki "Ara Deneme / Kontrol" adımı (28 Ekim 2026): sınavın adı. Bu adım yolun
   * ortasında durur; Sınav Finali'ne taşınmaz ve şablonun hazırlık geneli adımlarının yerini tutmaz.
   */
  checkpoint?: string;
  /**
   * Uzun planın tarihe bağlı "Kartlarla tekrar"ı (30 Ekim 2026): 1.. uzun aralık sırası (21, 45, 90, 150
   * gün), 0 boş haftanın bakım tekrarı. Yolda tarihiyle yer alır, "Aralıklı Tekrar ve Kontrol" bölümünde.
   */
  longReview?: number;
  /** Ana ünite dersinin alt başlıkları (Faz 10); yalnız ünite modelli hazırlığın ders düğümünde. */
  lessonSubtopics?: string[];
  /** Ana ünite oturumunun belge başına sayfaları (Faz 10). */
  unitSources?: { documentId: string; pages: number[] }[];
};

/** Ara sınav öncesi kontrol adımı mı (yolun ortasında, finale ait değil). */
export function isCheckpointMeta(meta: unknown): boolean {
  return Boolean(meta && typeof meta === "object" && typeof (meta as { checkpoint?: unknown }).checkpoint === "string");
}

/** Konu bloğunun dışında, tarihiyle duran adım mı (uzun aralıklı tekrar ya da ara kontrol). */
export function isInterludeMeta(meta: unknown): boolean {
  if (!meta || typeof meta !== "object") return false;
  return typeof (meta as { longReview?: unknown }).longReview === "number" || isCheckpointMeta(meta);
}

export type PlanNodeDraft = {
  kind: PlanNodeKind;
  title: string;
  dayIndex: number;
  sortOrder: number;
  meta?: PlanNodeSessionMeta;
};

/** Kayıtlı adımlarda kalmış eski tür adları; ekranda bugünkü adla okunur (`nodeHeading`). */
export const LEGACY_NODE_TITLES: Partial<Record<PlanNodeKind, readonly string[]>> = {
  qa: ["AI öğretmenle Soru-Cevap"],
  // P2 (12 Aralık 2026): adım adı "Sözlü Deneme"; eski kayıtların adı ekranda yeni adla okunur.
  oral: ["AI ile Sözlü Deneme"],
};

export const PLAN_NODE_META: Record<
  PlanNodeKind,
  { title: string; blurb: string; setupLabel: string; voice: boolean }
> = {
  lesson: {
    title: "Giriş Dersi",
    blurb: "Kısa açılış dersi, yaklaşık 5 dk.",
    setupLabel: "Giriş Dersi",
    voice: false,
  },
  podcast: {
    title: "Podcast Dinle",
    blurb: "Konuyu sesli özetle dinle.",
    setupLabel: "Podcast",
    voice: false,
  },
  qa: {
    // 10 Kasım 2026: "AI öğretmenle Soru-Cevap" adı sohbetteki AI öğretmenle karışıyordu; bu adım çoktan seçmeli
    // kısa sorulardan oluşan bir turdur, sohbet değil.
    title: "Soru-Cevap Turu",
    blurb: "Çoktan seçmeli kısa sorularla konuyu yokla.",
    setupLabel: "Soru-Cevap",
    voice: true,
  },
  quiz: {
    // 25 Ekim 2026: "Testler ve Doğru/Yanlış" diyordu ama test çoktan seçmeliydi; D/Y artık ayrı düğüm.
    title: "Konu testi",
    blurb: "Çoktan seçmeli konu testi.",
    setupLabel: "Testler",
    voice: false,
  },
  true_false: {
    title: "Doğru/Yanlış",
    blurb: "Kısa iddialarla hızlan.",
    setupLabel: "Doğru/Yanlış",
    voice: false,
  },
  oral: {
    title: "Sözlü Deneme",
    blurb: "Açık uçlu sözlü sorular.",
    setupLabel: "Sözlü",
    voice: true,
  },
  spaced: {
    // 20 Ekim 2026: bu adım bir kart destesi; günü gelen (1-3-7-14 gün) tekrar ayrı bir özellik.
    // "Aralıklı tekrar" adı onu vaat ediyordu (ürün sahibinin kararı). Tür adı `spaced` aynı kalır.
    title: "Kartlarla tekrar",
    blurb: "Öğrendiklerini tekrar et.",
    setupLabel: "Kartlarla tekrar",
    voice: false,
  },
  gaps: {
    title: "Zayıf nokta",
    blurb: "Zayıf nokta tespiti.",
    setupLabel: "Zayıf nokta",
    voice: false,
  },
  focused: {
    title: "Odaklı pratik",
    blurb: "Yanlışların ve zayıf konuların kayıtlı soruları.",
    setupLabel: "Odaklı pratik",
    voice: false,
  },
  flashcards: {
    title: "Kartlarla son tekrar",
    blurb: "Sınav günü kısa kart turu.",
    setupLabel: "Kartlar",
    voice: false,
  },
  written_exam: {
    title: "Yazılı deneme",
    blurb: "Gerçek sınav simülasyonu, yapay zeka yardımı yok.",
    setupLabel: "Yazılı deneme",
    voice: false,
  },
  final_check: {
    title: "Son kontrol",
    blurb: "Sınav günü kısa kontrol. Yeni konu üretilmez.",
    setupLabel: "Son kontrol",
    voice: false,
  },
  readiness: {
    title: "Hazırsın",
    blurb: "Kayıtlı ilerlemeden hazırlık durumu.",
    setupLabel: "Hazırlık durumu",
    voice: false,
  },
};

/**
 * Çalışma yolu şablonu. PDF uzasa da türler değişmez; konu sayısı
 * belgenin kapsamından gelir, buradan değil.
 *
 * Sıra: açılış dersi → öğrenme ve pratik → tekrar → boşluk → odaklı
 * pratik → yazılı deneme → sınav günü kartları, son kontrol, hazırlık.
 */
export const CORE_ORDER: PlanNodeKind[] = [
  "lesson",
  "podcast",
  "qa",
  "quiz",
  "true_false",
  "oral",
  "spaced",
  "gaps",
  "focused",
  "written_exam",
  "flashcards",
  "final_check",
  "readiness",
];

function examDayDiff(examDate: string, from: Date): number {
  // Use the same Turkish calendar date on the UTC server and in the browser.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(from);
  const part = (type: string) => parts.find((item) => item.type === type)!.value;
  const start = Date.parse(`${part("year")}-${part("month")}-${part("day")}T00:00:00Z`);
  const exam = Date.parse(`${examDate}T00:00:00Z`);
  return Math.ceil((exam - start) / 86_400_000);
}

export function daysUntilExam(examDate: string, from = new Date()): number {
  return Math.max(1, examDayDiff(examDate, from));
}

/**
 * kıyas ürününün hazırlık kartındaki tarih: "21 gün sonra", "bugün", "12 gün önce".
 * daysUntilExam 1'de kesiyor (plan kurmak için); kart geçmişi de söylemeli.
 */
export function examRelativeLabel(examDate: string, from = new Date()): string {
  const diff = examDayDiff(examDate, from);
  if (!Number.isFinite(diff)) return "";
  if (diff === 0) return "bugün";
  if (diff === 1) return "yarın";
  if (diff === -1) return "dün";
  return diff > 0 ? `${diff} gün sonra` : `${-diff} gün önce`;
}

export function buildExamPlan(days: number): PlanNodeDraft[] {
  const span = Math.max(1, Math.min(120, Math.floor(days)));
  // Gün sayısı düğüm türünü çoğaltmaz. Aynı şablon kısa ve uzun
  // hazırlıkta da durur; takvim yalnızca düğümün hangi güne düştüğünü söyler.
  return CORE_ORDER.map((kind, index) => ({
    kind,
    title: PLAN_NODE_META[kind].title,
    dayIndex:
      span >= CORE_ORDER.length
        ? Math.min(span, index + 1)
        : Math.min(span, Math.floor((index * span) / CORE_ORDER.length) + 1),
    sortOrder: index,
  }));
}

/**
 * Yanındaki gerçek düğümün oturum metası. Konu, hedef, sayfa ve
 * calendarDate oradan gelir; sayfa listesi kopyalanır ki iki düğüm
 * aynı diziyi paylaşmasın.
 */
function sessionMetaFromAnchor(
  anchor: PlanNodeDraft | undefined,
  kind?: PlanNodeKind,
): PlanNodeSessionMeta | undefined {
  const meta = anchor?.meta;
  if (!meta) return undefined;
  const copy: PlanNodeSessionMeta = { ...meta };
  if (meta.sourcePages) copy.sourcePages = [...meta.sourcePages];
  // Ana ünite alanları (Faz 10): ders alt başlıkları yalnız ders düğümünün; hazırlık geneli adım bir ünitenin kaynağına
  // bağlanmaz. Konuya bağlı adım ünite işaretini taşır, kaynağını açılışta ünitenin satırından okur.
  delete copy.lessonSubtopics;
  if (kind && PREP_WIDE_KINDS.has(kind)) delete copy.unitSources;
  else if (meta.unitSources) copy.unitSources = meta.unitSources.map((ref) => ({ ...ref, pages: [...ref.pages] }));
  return copy;
}

const TOPIC_TIED_KINDS = new Set<PlanNodeKind>([
  "lesson",
  "podcast",
  "qa",
  "quiz",
  "true_false",
  "oral",
  "spaced",
]);

const PREP_WIDE_KINDS = new Set<PlanNodeKind>([
  "gaps",
  "focused",
  "written_exam",
  "flashcards",
  "final_check",
  "readiness",
]);

/** Şablon düğümünün başlığı konuyu ya da hazırlığın bütününü söyler. */
export function studyPathItemTitle(
  kind: PlanNodeKind,
  meta?: PlanNodeSessionMeta,
): string {
  const base = PLAN_NODE_META[kind].title;
  const topic = meta?.topicTitle?.trim();
  if (topic && TOPIC_TIED_KINDS.has(kind)) return `${topic} · ${base}`;
  if (PREP_WIDE_KINDS.has(kind)) return `${base} · Tüm konular`;
  return base;
}

/**
 * Zayıf nokta ve odaklı pratik, ölçülen konu bilinince o konunun adını taşır. Kurulumda konu henüz
 * ölçülmediği için şablon başlığı "Tüm konular" kalır; ad oturum açılınca yazılır.
 */
export function weakPracticeTitle(kind: "gaps" | "focused", topics: readonly string[]): string {
  const base = PLAN_NODE_META[kind].title;
  const name = topics.map((topic) => topic.trim()).find(Boolean);
  if (!name) return base;
  return `${name} · ${base}`;
}

/**
 * Takvim yerleştirmesi bazı türleri (podcast, sözlü, kart) hiç
 * üretmezse şablondaki eksik türleri birer kez araya koyar.
 * Var olan düğümlerin sırası ve ek alanları durur. Eklenen düğüm,
 * durduğu yerdeki komşunun session_meta şeklini alır; aksi halde
 * oluşturma bu düğümü atlar ve bitince takvim değişimi
 * schedule_metadata_missing verir.
 *
 * `alreadyPresent`: yeniden kurulumda korunmuş (bitmiş) türler.
 * Onlar listede yoktur ama bir kez daha eklenmez.
 */
export function mergeStudyPathTemplate<T extends PlanNodeDraft>(
  nodes: T[],
  options?: { alreadyPresent?: Iterable<PlanNodeKind>; skipKinds?: Iterable<PlanNodeKind> },
): T[] {
  const present = new Set<PlanNodeKind>(options?.alreadyPresent ?? []);
  const skip = new Set<PlanNodeKind>(options?.skipKinds ?? []);
  // Ara sınav kontrolü yolun ortasındaki bir odaklı pratiktir: finaldeki odaklı pratiğin yerini tutmaz,
  // şablon adımlarının yerini de belirlemez (28 Ekim 2026).
  for (const node of nodes) if (!isCheckpointMeta(node.meta)) present.add(node.kind);
  const out = [...nodes];
  for (const kind of CORE_ORDER) {
    if (present.has(kind) || skip.has(kind)) continue;
    // 25 Ekim 2026: test doğru/yanlış içermiyor (çoktan seçmeli); D/Y düğümü atlanmaz.
    const slot = CORE_ORDER.indexOf(kind);
    const at = out.findIndex((node) => !isCheckpointMeta(node.meta) && CORE_ORDER.indexOf(node.kind) > slot);
    const idx = at < 0 ? out.length : at;
    const anchor = out[Math.min(idx, Math.max(0, out.length - 1))];
    const meta = sessionMetaFromAnchor(anchor, kind);
    out.splice(idx, 0, {
      kind,
      title: studyPathItemTitle(kind, meta),
      dayIndex: anchor?.dayIndex ?? 1,
      sortOrder: 0,
      ...(meta ? { meta } : {}),
    } as T);
  }
  return out.map((node, index) => ({ ...node, sortOrder: index }));
}

/**
 * Oluşturma, her taslağın metasını exam_prep_nodes.session_meta olarak
 * yazar. Metası olmayan düğüm atlanır — şablon düğümleri bu yüzden
 * komşunun metasını taşımak zorunda.
 */
export function sessionMetaBySortOrder(
  drafts: PlanNodeDraft[],
): Map<number, PlanNodeSessionMeta> {
  const bySort = new Map<number, PlanNodeSessionMeta>();
  for (const draft of drafts) {
    if (!draft.meta) continue;
    bySort.set(draft.sortOrder, draft.meta);
  }
  return bySort;
}

/**
 * Takvim yeniden kurulunca yazılacak düğümler. Oturum taslakları
 * şablon türleriyle tamamlanır. `sortFloor` korunmuş düğümlerin
 * sort_order değerinin üstüdür; yeni satırlar onların sırasına girmez.
 * Korunacak düğüm yoksa şablonun kendi 0..n sırası durur.
 */
export function withTemplateFillers<T extends PlanNodeDraft>(
  nodes: T[],
  options?: { alreadyPresent?: Iterable<PlanNodeKind>; sortFloor?: number },
): T[] {
  if (!nodes.length) return nodes;
  const merged = mergeStudyPathTemplate(nodes, {
    alreadyPresent: options?.alreadyPresent,
  });
  const floor = options?.sortFloor ?? 0;
  if (floor <= 0) return merged;
  return merged.map((node, index) => ({ ...node, sortOrder: floor + index }));
}

export function nodeProgress(nodes: { status: NodeStatus }[]) {
  const total = nodes.length;
  const done = nodes.filter((node) => node.status === "done").length;
  return {
    done,
    total,
    pct: total ? Math.round((done / total) * 100) : 0,
  };
}

/**
 * Ağırlıklı etkinlik ilerlemesi. Cevap doğruluğunu veya konu hakimiyetini
 * ölçmez; sınava hazır olma puanı olarak sunulmamalıdır.
 */
const READINESS_WEIGHT: Record<PlanNodeKind, number> = {
  written_exam: 4,
  oral: 3,
  quiz: 2,
  qa: 2,
  true_false: 2,
  gaps: 2,
  focused: 2,
  final_check: 2,
  spaced: 1,
  flashcards: 1,
  readiness: 1,
  // Ders ve podcast okuma/dinleme; bitirmek konuyu bildiğini göstermez.
  lesson: 1,
  podcast: 1,
};

export function readinessScore(
  nodes: { kind: PlanNodeKind; status: NodeStatus }[],
): number {
  let total = 0;
  let earned = 0;
  for (const node of nodes) {
    const weight = READINESS_WEIGHT[node.kind] ?? 1;
    total += weight;
    if (node.status === "done") earned += weight;
  }
  return total ? Math.round((earned / total) * 100) : 0;
}

/** Puanın karşılık geldiği kısa durum — geri sayım kartındaki etiket. */
export function readinessLabel(score: number): { emoji: string; text: string } {
  if (score >= 100) return { emoji: "✓", text: "Etkinlikler tamamlandı" };
  if (score >= 80) return { emoji: "↗", text: "Etkinliklerin çoğu tamamlandı" };
  if (score > 0) return { emoji: "↗", text: "Çalışmaya devam ediyorsun" };
  return { emoji: "○", text: "Henüz başlamadın" };
}

export function nextReadyNode<T extends { status: NodeStatus; sortOrder: number }>(
  nodes: T[],
) {
  return (
    nodes.find((node) => node.status === "ready") ??
    nodes.find((node) => node.status !== "done") ??
    null
  );
}
