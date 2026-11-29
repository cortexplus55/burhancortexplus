/**
 * Sonuca göre yol (20 Ekim 2026, ürün sahibinin kararı: kendiliğinden). Puanlı bir adım bitince yol
 * kendini ayarlar ve öğrenciye bir satırla söylenir. Karar saf (bu dosya); veritabanı işi
 * `adaptive-path.ts`'te.
 */

/** Bunun altı: konunun odaklı pratiği hemen sıradaki adım olur. */
export const ADAPT_LOW_PCT = 50;
/** Bu ve üstü: konunun kalan ek testleri yoldan çıkar. */
export const ADAPT_HIGH_PCT = 90;
/** Daha az soruluk sonuç karar vermeye yetmez (ders içi 1-4 soru gibi). */
export const ADAPT_MIN_ITEMS = 3;
/** Puanı konu hâkimiyetine kanıt olan adımlar; odaklı pratiğin kendisi tetiklemez (döngü olmasın). */
export const ADAPTIVE_KINDS: ReadonlySet<string> = new Set(["quiz", "true_false", "oral", "qa"]);

export type PathChange =
  | { kind: "added"; topic: string }
  | { kind: "skipped"; topic: string; count: number };

export function pathDecision(input: { kind: string; score: number; total: number }): "low" | "high" | null {
  if (!ADAPTIVE_KINDS.has(input.kind) || input.total < ADAPT_MIN_ITEMS) return null;
  const pct = (input.score / input.total) * 100;
  if (pct < ADAPT_LOW_PCT) return "low";
  if (pct >= ADAPT_HIGH_PCT) return "high";
  return null;
}

export function pathChangeLine(change: PathChange): string {
  return change.kind === "added"
    ? `Bu konuda zorlandın: sıradaki adım "${change.topic}" için odaklı pratik.`
    : `Bu konuyu iyi biliyorsun: "${change.topic}" için ${change.count} ek testi yoldan çıkardık.`;
}

export function parsePathChange(raw: unknown): PathChange | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const topic = typeof row.topic === "string" ? row.topic.trim() : "";
  if (!topic) return null;
  if (row.kind === "added") return { kind: "added", topic };
  if (row.kind === "skipped" && typeof row.count === "number" && row.count > 0) {
    return { kind: "skipped", topic, count: row.count };
  }
  return null;
}

export type PathNodeRow = {
  id: string;
  kind: string;
  status: string;
  sortOrder: number;
  sessionMeta: Record<string, unknown> | null;
};

function normalized(text: unknown): string {
  return typeof text === "string" ? text.trim().toLocaleLowerCase("tr") : "";
}

/** Aynı konunun düğümü mü: kimlik varsa kimlikle, yoksa konu adıyla. */
export function sameTopic(meta: Record<string, unknown> | null, topic: { topicId?: string | null; topicTitle?: string | null }): boolean {
  if (!meta) return false;
  if (topic.topicId && typeof meta.topicId === "string") return meta.topicId === topic.topicId;
  const title = normalized(topic.topicTitle);
  return Boolean(title) && normalized(meta.topicTitle) === title;
}

/**
 * Yüksek sonuçta yoldan çıkacak ek testler: konunun bu adımdan sonraki, bitmemiş, denemesi olmayan
 * konu testleri — ama konunun en az bir testi bitmiş olmalı (her konunun bir testi kalır).
 */
export function extraPracticeToSkip(
  nodes: readonly PathNodeRow[],
  current: { id: string; kind: string; sortOrder: number },
  topic: { topicId?: string | null; topicTitle?: string | null },
  attempted: ReadonlySet<string>,
): string[] {
  const topicQuizzes = nodes.filter((node) => node.kind === "quiz" && sameTopic(node.sessionMeta, topic));
  const quizDone = current.kind === "quiz" || topicQuizzes.some((node) => node.status === "done");
  if (!quizDone) return [];
  return topicQuizzes
    .filter((node) => node.id !== current.id && node.sortOrder > current.sortOrder && node.status !== "done" && !attempted.has(node.id))
    .map((node) => node.id);
}

/** Uyarlamalı odaklı pratik yalnız düşük sonuç alınan konudan kurulur. */
export function adaptiveFocusTopic(kind: string, sessionMeta: unknown, topicLabel: string): string | null {
  if (kind !== "focused" || !sessionMeta || typeof sessionMeta !== "object") return null;
  const meta = sessionMeta as Record<string, unknown>;
  if (meta.adaptive !== "low") return null;
  return (typeof meta.topicTitle === "string" && meta.topicTitle.trim()) || topicLabel.trim() || null;
}

/** Bu konu için bekleyen (bitmemiş) uyarlamalı odaklı pratik zaten var mı. */
export function hasPendingAdaptivePractice(
  nodes: readonly PathNodeRow[],
  topic: { topicId?: string | null; topicTitle?: string | null },
): boolean {
  return nodes.some(
    (node) => node.kind === "focused" && node.status !== "done" && node.sessionMeta?.adaptive === "low" && sameTopic(node.sessionMeta, topic),
  );
}

/** Yazılı denemeden sonra en çok kaç konuya telafi adımı eklenir (29 Kasım 2026, ürün sahibinin kuralı: 1–2). */
export const MOCK_REMEDIATION_MAX = 2;

export type MockRemediationItem = { verdict: string; topicId: string | null; topicLabel: string };
export type MockRemediationTarget = {
  topicId: string | null;
  topicTitle: string;
  wrong: number;
  /** Konunun yoldaki bir düğümü (ders tercih edilir): telafi adımı onun kaynağını ve kimliğini taşır. */
  anchor: PathNodeRow | null;
};

function topicKey(text: unknown): string {
  return typeof text === "string" ? text.trim().toLocaleLowerCase("tr").replace(/\s+/g, " ") : "";
}

/** Deneme sorusunun konusu ile düğümün konusu aynı mı: kimlik ya da ad (deneme kimliği konu satırının, düğümünki belge konusunun olabilir). */
function itemMatchesNode(item: { topicId: string | null; topicLabel: string }, meta: Record<string, unknown> | null): boolean {
  if (!meta) return false;
  if (item.topicId && typeof meta.topicId === "string" && meta.topicId === item.topicId) return true;
  const label = topicKey(item.topicLabel);
  return Boolean(label) && topicKey(meta.topicTitle) === label;
}

/**
 * Notlanan yazılı denemeden sonra telafi (29 Kasım 2026, canlı P0). Yalnız denemede gerçekten yanlış (ya da boş)
 * bırakılan konu hedeflenir; konu başına TEK odaklı pratik, en çok `MOCK_REMEDIATION_MAX` konu (en çok yanlış önce).
 * Doğru yapılan ve zaten öğrenilmiş konulara adım eklenmez. Bekleyen uyarlamalı pratiği olan konu atlanır. Adım
 * uyarlamalı olarak yazılır (`adaptive`): konunun paydasına yalnız bitince girer, eklenmesi hiçbir yüzdeyi düşürmez.
 */
export function mockRemediationTargets(
  items: readonly MockRemediationItem[],
  nodes: readonly PathNodeRow[],
  max = MOCK_REMEDIATION_MAX,
): MockRemediationTarget[] {
  const byTopic = new Map<string, { topicId: string | null; topicTitle: string; wrong: number; order: number }>();
  items.forEach((item, index) => {
    if (item.verdict !== "yanlis" && item.verdict !== "bos") return;
    const title = item.topicLabel.trim();
    const key = topicKey(title);
    if (!key) return;
    const row = byTopic.get(key) ?? { topicId: item.topicId, topicTitle: title, wrong: 0, order: index };
    row.wrong += 1;
    if (!row.topicId && item.topicId) row.topicId = item.topicId;
    byTopic.set(key, row);
  });
  return [...byTopic.values()]
    .sort((a, b) => b.wrong - a.wrong || a.order - b.order)
    .filter((row) => {
      const probe = { topicId: row.topicId, topicLabel: row.topicTitle };
      return !nodes.some(
        (node) =>
          node.kind === "focused" && node.status !== "done" && node.sessionMeta?.adaptive === "low" && itemMatchesNode(probe, node.sessionMeta),
      );
    })
    .slice(0, Math.max(0, max))
    .map((row) => {
      const probe = { topicId: row.topicId, topicLabel: row.topicTitle };
      const own = nodes.filter((node) => node.sessionMeta?.adaptive == null && itemMatchesNode(probe, node.sessionMeta));
      const anchor = own.find((node) => node.kind === "lesson") ?? own[0] ?? null;
      return { topicId: row.topicId, topicTitle: row.topicTitle, wrong: row.wrong, anchor };
    });
}

/** Telafi düğümünün metası: konunun kendi kaynağı ve kimliği; ders parçası, alt başlık ve deneme alanları taşınmaz. */
export function mockRemediationMeta(target: MockRemediationTarget, mockNodeId: string, calendarDate: string): Record<string, unknown> {
  const anchor = target.anchor?.sessionMeta ?? {};
  const topicId = typeof anchor.topicId === "string" ? anchor.topicId : target.topicId;
  return {
    ...(topicId ? { topicId } : {}),
    topicTitle: (typeof anchor.topicTitle === "string" && anchor.topicTitle.trim()) || target.topicTitle,
    ...(Array.isArray(anchor.sourcePages) ? { sourcePages: anchor.sourcePages } : {}),
    ...(typeof anchor.unitTitle === "string" ? { unitTitle: anchor.unitTitle } : {}),
    ...(Array.isArray(anchor.unitSources) ? { unitSources: anchor.unitSources } : {}),
    role: "practice",
    calendarDate,
    objective: `${target.topicTitle} konusunda denemede yanlış yapılan noktaları pekiştir`,
    adaptive: "low",
    adaptiveFrom: mockNodeId,
    adaptiveReason: "mock",
  };
}
