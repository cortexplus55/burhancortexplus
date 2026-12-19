/**
 * Akıllı kavrama politikası (Faz 4 / ADIM 2, 19 Kasım 2026, Burhan'ın kararı t307u). Konu kararının TEK kaynağı:
 * eşikler, kaynak ağırlıkları, sönüm, son yanlış cezası ve rozet buradan okunur. Saf modül (istemci de okur).
 *
 * Formül:
 *   decay = 0,5^(yaşGün / 14)
 *   etkinAğırlık = kaynakAğırlığı × decay × (tekrarDoğrusu ? 0,4 : 1)   — yeni yanlış her zaman tam (1,0 çarpan)
 *   hamYüzde = round(Σ doğruEA / Σ toplamEA × 100)
 *   düzeltilmişYüzde = max(0, hamYüzde − sonYanlışSayısı × 8)
 *
 * Ekrandaki konu yüzdesi (29 Kasım 2026, ürün sahibinin iki katmanlı formülü):
 *   Konu Hâkimiyeti = (konuda biten adım / konudaki erişilebilir adım) × düzeltilmişYüzde
 *   Genel Hazırlık  = konu hâkimiyetlerinin toplamı / konu sayısı (çalışılmamış ve ölçülmemiş konu 0)
 * 8 adımlık konunun 1. adımında 3/3 doğru %13'tür; bütün adımlar yüksek doğrulukla bitmeden %100 olmaz. Soru taşımayan
 * adım (okuma, dinleme) kapsamı artırır, doğruluğu değiştirmez. Adım sayıları konunun kendi yol adımlarıdır
 * (`topic-step-coverage.ts`) ve her bitişte kararın yanına yazılır (`steps`). Adımı bilinmeyen konuda (yolu
 * olmayan eski kayıt) yedek: düzeltilmişYüzde × kanıt payı (`policyConfidence`).
 *
 * Rozet: Öğrendin (zümrüt) / Gelişiyor (kobalt) / Zayıf (mercan) / Ölçülmedi (gri).
 *   Ölçüldü: en az 3 kanıt (MASTERY_EVIDENCE_FLOOR).
 *   Öğrendin: ölçüldü + en az 1 nesnel kaynak + ipucusuz en az 4 doğru + en az 2 ayrı değerlendirme adımı (takvim günü
 *   şartı yok) + konu hâkimiyeti (ekrandaki yüzde) hedefte (yoksa 70). Kartlar tek başına Öğrendin açamaz.
 *   Gelişiyor: ölçüldü, Öğrendin değil, düzeltilmiş yüzde ≥ 55. Altı Zayıf.
 *
 * Öğrenciye kod adı (kaynak türü, iç sinyal adı) gösterilmez: ekran yalnız rozet, yüzde ve sabit metinleri okur.
 */

export const MASTERY_EVIDENCE_FLOOR = 3;
export const DEFAULT_TARGET_SCORE = 70;
/** Altı "Zayıf". */
export const DEVELOPING_MIN_SCORE = 55;
export const LEARNED_MIN_INDEPENDENT_CORRECT = 4;
/** Ayrı değerlendirme adımı (ör. ders içi sorular + konu testi); takvim günü şartı yok. */
export const LEARNED_MIN_DISTINCT_ATTEMPTS = 2;
export const RETAKE_CORRECT_WEIGHT = 0.4;
export const RECENT_WINDOW = 5;
export const RECENT_MISS_PENALTY_POINTS = 8;
export const EVIDENCE_HALF_LIFE_DAYS = 14;

export const EVIDENCE_WEIGHT = {
  quiz: 1.0,
  written_exam: 1.0,
  oral: 1.0,
  true_false: 0.7,
  lesson_check: 0.7,
  podcast: 0.6,
  card_knew: 0.5,
  card_hard: 0.2,
  card_miss: 0.5,
} as const;

export type PolicySource = keyof typeof EVIDENCE_WEIGHT;

/** Nesnel kaynaklar (öz bildirim değil). Kartlar öz bildirimdir. */
export const OBJECTIVE_SOURCES: ReadonlySet<PolicySource> = new Set<PolicySource>([
  "quiz",
  "written_exam",
  "oral",
  "true_false",
  "lesson_check",
  "podcast",
]);

export const CARD_SOURCES: ReadonlySet<PolicySource> = new Set<PolicySource>(["card_knew", "card_hard", "card_miss"]);

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Kayıttaki kaynak türü → politika kaynağı. Konu testi ailesindeki düğümler (test, zayıf nokta, karma, odaklı, final)
 * "quiz" ağırlığıyla sayılır.
 */
export function policySource(sourceKind: string | null | undefined): PolicySource {
  const kind = String(sourceKind ?? "").trim();
  if (kind in EVIDENCE_WEIGHT) return kind as PolicySource;
  return "quiz";
}

export type PolicyEvidence = {
  questionPreview?: string | null;
  sourceKind: string;
  correct: boolean;
  hintAssisted: boolean;
  isFirstAttempt: boolean;
  /** Değerlendirme adımının kimliği (deneme kaydı); yoksa kaynak + gün. */
  attemptId: string | null;
  createdAt: string;
};

export type MasteryBadge = "learned" | "developing" | "weak" | "unmeasured";
export type GuidanceSignal = "illusion_of_competence" | "fragile_mastery";

/** Kayıtlı politika kararı (`exam_prep_topic_mastery.policy`). Rozet okurken hedefle yeniden değerlendirilir. */
export type TopicPolicy = {
  version: 1;
  /** Düzeltilmiş (ipucusuz) doğruluk yüzdesi. Ekrandaki sayı bunun adım kapsamıyla çarpımı (`policyDisplayPct`). */
  pct: number;
  rawPct: number;
  measured: boolean;
  evidenceCount: number;
  objectiveCount: number;
  independentCorrect: number;
  distinctAttempts: number;
  /** En az bir gün sonra daha önce görülmemiş soruda bağımsız başarı. */
  delayedTransfer?: boolean;
  recentMisses: number;
  hintAssisted: number;
  cards: { knew: number; hard: number; miss: number };
  guidance: GuidanceSignal | null;
  /** Konunun kendi yol adımları (son adım bitişinde yazılır); yoksa adım bilinmiyor. */
  steps?: TopicSteps | null;
};

/**
 * Konu hâkimiyeti (29 Kasım 2026, P0; ürün sahibinin formülü):
 *
 *   Konu Hâkimiyeti = (konuda biten adım / konudaki erişilebilir adım) × (konudaki ipucusuz doğruluk)
 *
 * Canlı denemede tek dersin 3 sorusu 3/3 doğru gelince "+%100 kazandın · Konu hâkimiyeti %100" yazıyor, tek konulu
 * hazırlık %0'dan %99'a sıçrıyordu. 8 adımlık konunun 1. adımında 3/3 doğru artık %13'tür (1/8 × %100); konu, bütün
 * adımları yüksek doğrulukla bitmeden %100 olmaz. Soru taşımayan adım (dinleme, okuma) kapsamı büyütür, doğruluğa
 * dokunmaz. Doğruluk (`pct`) kayıtta aynen durur: "Gelişiyor / Zayıf" ayrımı ona, yüzde ve "Öğrendin" çarpıma bakar.
 *
 * Adım sayıları konunun kendi yol adımlarıdır (`topic-step-coverage.ts`: ünite kartındaki "N adım"; sınav finali,
 * aralıklı tekrar, "Hazırsın" ve ücretsiz hesapta açılamayan Plus adımı sayılmaz). Her adım bitişinde kayda yazılır
 * (`steps`); yolu okuyan sayfalar taze sayıyı verir.
 */
export type TopicSteps = { done: number; total: number };

/** 0–1 adım kapsamı; adımı bilinmeyen konuda null. */
export function stepCoverage(steps: TopicSteps | null | undefined): number | null {
  if (!steps || !(steps.total > 0)) return null;
  return Math.max(0, Math.min(1, steps.done / steps.total));
}

/**
 * Adımı bilinmeyen konunun yedeği (yolu olmayan hazırlık, plan dışı konu, adım sayısı henüz yazılmamış eski kayıt):
 * doğruluk, konu bu kadar ipucusuz cevapla ölçülene kadar cevap sayısıyla orantılı sayılır. Adımı bilinen konuda
 * kullanılmaz.
 */
export const MASTERY_FULL_EVIDENCE = 10;

type ConfidenceFields = Pick<
  TopicPolicy,
  "evidenceCount" | "hintAssisted" | "objectiveCount" | "independentCorrect" | "distinctAttempts"
>;

/**
 * Kanıt yeterli mi: "Öğrendin"in kanıt şartları (en az bir nesnel kaynak, ipucusuz en az 4 doğru, en az 2 ayrı
 * değerlendirme adımı; Faz 4 kararı).
 */
export function evidenceSufficient(policy: Partial<ConfidenceFields>): boolean {
  return (
    (policy.objectiveCount ?? 0) >= 1 &&
    (policy.independentCorrect ?? 0) >= LEARNED_MIN_INDEPENDENT_CORRECT &&
    (policy.distinctAttempts ?? 0) >= LEARNED_MIN_DISTINCT_ATTEMPTS
  );
}

/** Yedek güven payı (yalnız adımı bilinmeyen konuda): kanıt yeterliyse 1, değilse ipucusuz cevap / 10. */
export function policyConfidence(policy: Pick<TopicPolicy, "evidenceCount" | "hintAssisted"> & Partial<ConfidenceFields>): number {
  if (evidenceSufficient(policy)) return 1;
  const independent = Math.max(0, policy.evidenceCount - Math.max(0, policy.hintAssisted ?? 0));
  return Math.min(1, independent / MASTERY_FULL_EVIDENCE);
}

/**
 * Ekrandaki konu yüzdesi (bütün ekranlar `topicMasteryPercent` ile bunu okur): adım kapsamı × doğruluk; adımı
 * bilinmeyen konuda doğruluk × yedek güven payı. `coverage` verilirse (yolu okuyan sayfanın taze sayısı) kayıttaki
 * adım sayısının yerine geçer.
 */
export function policyDisplayPct(
  policy: Pick<TopicPolicy, "pct" | "evidenceCount" | "hintAssisted"> & Partial<ConfidenceFields> & { steps?: TopicSteps | null },
  coverage?: number | null,
): number {
  const share = coverage ?? stepCoverage(policy.steps);
  const factor = share == null ? policyConfidence(policy) : Math.max(0, Math.min(1, share));
  return Math.max(0, Math.min(100, Math.round(policy.pct * factor)));
}

export function evidenceDecay(ageDays: number): number {
  return Math.pow(0.5, Math.max(0, ageDays) / EVIDENCE_HALF_LIFE_DAYS);
}

/** Tek kanıtın etkin ağırlığı. Tekrar doğrusu (ilk deneme olmayan doğru) 0,4 ile çarpılır; yanlış tam sayılır. */
export function effectiveWeight(row: PolicyEvidence, now: Date): number {
  const source = policySource(row.sourceKind);
  const created = Date.parse(row.createdAt);
  const ageDays = Number.isFinite(created) ? (now.getTime() - created) / DAY_MS : 0;
  const retakeCorrect = row.correct && !row.isFirstAttempt;
  return EVIDENCE_WEIGHT[source] * evidenceDecay(ageDays) * (retakeCorrect ? RETAKE_CORRECT_WEIGHT : 1);
}

/** Ayrı değerlendirme adımı: deneme kaydı; kaydı olmayan cevap (tekrar sorusu) kaynak + gün başına bir adım. */
function attemptKey(row: PolicyEvidence): string {
  return row.attemptId ? `a:${row.attemptId}` : `s:${String(row.sourceKind ?? "").trim() || "quiz"}:${row.createdAt.slice(0, 10)}`;
}

/** Konunun kanıtlarından politika kararı (rozet hariç sayılar). */
export function computeTopicPolicy(evidence: readonly PolicyEvidence[], now: Date = new Date()): TopicPolicy {
  // Kronolojik sıra (aynı anda yazılanlar geldiği sırada).
  const rows = evidence
    .map((row, order) => ({ row, order, at: Date.parse(row.createdAt) || 0 }))
    .sort((a, b) => a.at - b.at || a.order - b.order)
    .map((item) => item.row);

  // Tekrar ve noktalama farkı yeni soru sayılmaz. Eski, köksüz satırlar kanıt üretmez.
  const seen = new Set<string>();
  let firstExposure: number | undefined;
  let delayedTransfer = false;
  for (const row of rows) {
    const at = Date.parse(row.createdAt);
    const stem = row.questionPreview?.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "");
    if (!stem || !Number.isFinite(at) || at > now.getTime() || !OBJECTIVE_SOURCES.has(policySource(row.sourceKind))) continue;
    firstExposure ??= at;
    if (!seen.has(stem) && row.correct && row.isFirstAttempt && !row.hintAssisted && at - firstExposure >= DAY_MS) {
      delayedTransfer = true;
    }
    seen.add(stem);
  }

  let correctWeight = 0;
  let totalWeight = 0;
  let objectiveCount = 0;
  let independentCorrect = 0;
  let hintAssisted = 0;
  const attempts = new Set<string>();
  const cards = { knew: 0, hard: 0, miss: 0 };
  for (const row of rows) {
    const source = policySource(row.sourceKind);
    if (source === "card_knew") cards.knew += 1;
    else if (source === "card_hard") cards.hard += 1;
    else if (source === "card_miss") cards.miss += 1;
    if (row.hintAssisted) {
      // İpuçlu cevap bağımsız kanıt değildir: yüzdeye girmez, kırılgan kavrama sinyaline girer.
      hintAssisted += 1;
      continue;
    }
    const weight = effectiveWeight(row, now);
    totalWeight += weight;
    if (row.correct) correctWeight += weight;
    if (OBJECTIVE_SOURCES.has(source)) {
      objectiveCount += 1;
      attempts.add(attemptKey(row));
      if (row.correct) independentCorrect += 1;
    }
  }

  const rawPct = totalWeight > 0 ? Math.round((correctWeight / totalWeight) * 100) : 0;
  // Son yanlışlar: son 5 nesnel (ipucusuz) cevaptaki yanlış sayısı.
  const recentObjective = rows.filter((row) => !row.hintAssisted && OBJECTIVE_SOURCES.has(policySource(row.sourceKind))).slice(-RECENT_WINDOW);
  const recentMisses = recentObjective.filter((row) => !row.correct).length;
  const pct = Math.max(0, Math.min(100, rawPct - recentMisses * RECENT_MISS_PENALTY_POINTS));
  const evidenceCount = rows.length;
  const measured = evidenceCount >= MASTERY_EVIDENCE_FLOOR;

  // Yeterlilik yanılsaması: kartta çoğunlukla "Bildim" ama ders içi soruda ya da testte (son pencerede) yanlış.
  const cardMarks = cards.knew + cards.hard + cards.miss;
  const mostlyKnew = cards.knew > 0 && cards.knew > cardMarks - cards.knew;
  const trapMiss = recentObjective.some((row) => {
    const source = policySource(row.sourceKind);
    return !row.correct && (source === "lesson_check" || source === "quiz");
  });
  // Kırılgan kavrama: sorular doğru ama yoğun "Zorlandım" ya da ipuçlu cevap.
  const objectiveMostlyRight = objectiveCount > 0 && independentCorrect / objectiveCount >= DEVELOPING_MIN_SCORE / 100;
  const heavyHard = cards.hard >= 2 && cards.hard >= cardMarks - cards.hard;
  const heavyHints = hintAssisted >= 2 && hintAssisted * 3 >= objectiveCount + hintAssisted;
  let guidance: GuidanceSignal | null = null;
  if (mostlyKnew && trapMiss) guidance = "illusion_of_competence";
  else if (objectiveMostlyRight && (heavyHard || heavyHints)) guidance = "fragile_mastery";

  return {
    version: 1,
    pct,
    rawPct,
    measured,
    evidenceCount,
    objectiveCount,
    independentCorrect,
    distinctAttempts: attempts.size,
    delayedTransfer,
    recentMisses,
    hintAssisted,
    cards,
    guidance,
  };
}

function finiteTarget(target: number | null | undefined): number {
  if (target == null || !Number.isFinite(target)) return DEFAULT_TARGET_SCORE;
  return Math.max(0, Math.min(100, Math.round(target)));
}

/** Rozet: kayıtlı sayılar + bugünkü hedef (hedef değişirse rozet de değişir). */
export function policyBadge(
  policy: TopicPolicy | null | undefined,
  target: number | null | undefined,
  coverage?: number | null,
): MasteryBadge {
  if (!policy || !policy.measured) return "unmeasured";
  // Faz 4 kanıt şartları aynen; hedefe ekrandaki yüzde (adım kapsamı × doğruluk) bakar: rozet sayıyla çelişmez.
  const learned = evidenceSufficient(policy) && policyDisplayPct(policy, coverage) >= finiteTarget(target);
  if (learned) return "learned";
  // Gelişiyor / Zayıf doğruluğa bakar: az cevapla hepsi doğru olan öğrenci "Zayıf" görmez.
  return policy.pct >= DEVELOPING_MIN_SCORE ? "developing" : "weak";
}

export const BADGE_LABEL: Record<MasteryBadge, string> = {
  learned: "Öğrendin",
  developing: "Gelişiyor",
  weak: "Zayıf",
  unmeasured: "Ölçülmedi",
};

/** Rozet tonu (renk: zümrüt / kobalt / mercan / nötr gri). CSS sınıfı `cp-badge--<ton>`. */
export const BADGE_TONE: Record<MasteryBadge, "emerald" | "cobalt" | "coral" | "gray"> = {
  learned: "emerald",
  developing: "cobalt",
  weak: "coral",
  unmeasured: "gray",
};

/** Yeterlilik yanılsaması uyarısı (spesifikasyon metni, harfiyen). */
export const ILLUSION_OF_COMPETENCE_LINE =
  "Bu konuyu bildiğini düşünüyorsun ama testteki çeldirici noktalarda hata yaptın. 2 dakikalık ücretsiz hedefli tekrarla bu tuzağı kapatalım.";

/** Kırılgan kavrama önerisi: kısa pekiştirme turu. */
export const FRAGILE_MASTERY_LINE =
  "Soruları doğru çözüyorsun ama zorlanarak ya da ipucuyla. Kısa bir ücretsiz pekiştirme turuyla bu bilgiyi sağlamlaştıralım.";

export function guidanceLine(signal: GuidanceSignal | null | undefined): string | null {
  if (signal === "illusion_of_competence") return ILLUSION_OF_COMPETENCE_LINE;
  if (signal === "fragile_mastery") return FRAGILE_MASTERY_LINE;
  return null;
}

/** Kayıttan okunan politika (bozuk ya da eski satır → null). */
export function readTopicPolicy(value: unknown): TopicPolicy | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (row.version !== 1) return null;
  const num = (key: string) => {
    const n = Number(row[key]);
    return Number.isFinite(n) ? n : 0;
  };
  const cards = (row.cards && typeof row.cards === "object" ? row.cards : {}) as Record<string, unknown>;
  const guidance = row.guidance === "illusion_of_competence" || row.guidance === "fragile_mastery" ? row.guidance : null;
  const rawSteps = (row.steps && typeof row.steps === "object" ? row.steps : null) as Record<string, unknown> | null;
  const stepsTotal = rawSteps ? Math.floor(Number(rawSteps.total)) : 0;
  const stepsDone = rawSteps ? Math.floor(Number(rawSteps.done)) : 0;
  const steps: TopicSteps | null =
    stepsTotal > 0 && Number.isFinite(stepsDone) ? { done: Math.max(0, Math.min(stepsTotal, stepsDone)), total: stepsTotal } : null;
  return {
    version: 1,
    pct: Math.max(0, Math.min(100, Math.round(num("pct")))),
    rawPct: Math.max(0, Math.min(100, Math.round(num("rawPct")))),
    measured: row.measured === true,
    evidenceCount: num("evidenceCount"),
    objectiveCount: num("objectiveCount"),
    independentCorrect: num("independentCorrect"),
    distinctAttempts: num("distinctAttempts"),
    delayedTransfer: row.delayedTransfer === true,
    recentMisses: num("recentMisses"),
    hintAssisted: num("hintAssisted"),
    cards: { knew: Number(cards.knew) || 0, hard: Number(cards.hard) || 0, miss: Number(cards.miss) || 0 },
    guidance,
    ...(steps ? { steps } : {}),
  };
}
