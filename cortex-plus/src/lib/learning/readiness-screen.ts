import {
  MASTERY_EVIDENCE_FLOOR,
  READY_HEADLINE,
  computeExamReadiness,
  computeProgramProgress,
  effectiveTarget,
  isMeasuredTopic,
  masteryByPlannedTopic,
  normalizeTopicKey,
  topicIsSolid,
  topicMasteryPercent,
  topicMasteryView,
  type TopicMasterySnapshot,
} from "@/lib/learning/learning-tracking";
import type { MasteryBadge } from "@/lib/learning/mastery-policy";
import type { NetEstimate } from "@/lib/mastery-map/net";
import type { NodeStatus, PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { rankFinalStepTopics, type FinalTopicRank } from "@/lib/learning/prep-wide-target";

/** Düğüm adresine konu seçimi (`?konu=`): odaklı pratik önerilen konuyla açılır. */
function withTopicQuery(href: string, topic: string): string {
  const joiner = href.includes("?") ? "&" : "?";
  return `${href}${joiner}konu=${encodeURIComponent(topic)}`;
}

export type ReadinessTopicState = "ready" | "needs_work" | "unmeasured";

export type ReadinessTopicRow = {
  topic: string;
  state: ReadinessTopicState;
  /** `topicMasteryPercent`: yol, sözlü seçici ve İlerleme'deki sayıyla aynı. */
  pct: number;
  detail: string;
  /** Faz 4 rozeti (`topicMasteryView`): Öğrendin / Gelişiyor / Zayıf / Ölçülmedi ve rengi. */
  badge: MasteryBadge;
  badgeLabel: string;
  tone: "emerald" | "cobalt" | "coral" | "gray";
  /** Kartta "Bildim" deyip soruda yanılan konu (öğrenciye yalnız uyarı metni gider). */
  trap: boolean;
};

export type ReadinessAction = {
  label: string;
  href: string;
};

export type ReadinessScreen = {
  /** Yalnızca ölçüm bunu destekliyorsa "Hazırsın". */
  headline: string;
  ready: boolean;
  lead: string;
  topics: ReadinessTopicRow[];
  actions: ReadinessAction[];
  mockLine: string;
  /**
   * Giriş cümlesi deneme puanını zaten söylüyor mu (29 Kasım 2026): ekran "Yazılı denemede %92 aldın; hedefin %75."
   * ile "Yazılı deneme skoru %92. Hedef %75." cümlesini alt alta yazıyordu. Doğruysa deneme satırı çizilmez.
   */
  leadHasMock?: boolean;
  /** Faz 4 Akıllı Kavrama Karnesi: "X / Y Konuyu Öğrendin". */
  hero: { learned: number; total: number; line: string };
  /** Kehribar uyarı şeridi (tuzak konu yoksa null). */
  trap: { count: number; line: string; action: ReadinessAction } | null;
  /** Tahmini net: hazırlık sayfası ve İlerleme ile aynı hesap (`prepNetEstimate`); yoksa null (uydurma yok). */
  net: NetEstimate | null;
  /** Alt eylem çubuğu: iki ücretsiz tekrar + yeni deneme (17 kredi, notlandırma dahil). */
  bar: ReadinessAction[];
};

/** Karne metinleri (spesifikasyon, harfiyen). */
export const REPORT_CARD_COPY = {
  kicker: "Akıllı Kavrama Karnesi",
  heroLine: (learned: number, total: number) => `${learned} / ${total} Konuyu Öğrendin`,
  trapLine: (count: number) => `Dikkat: Bildiğini Düşündüğün Ama Hata Yaptığın ${count} Konu Var`,
  trapAction: "Hatalarımı Şimdi Kapat (Ücretsiz)",
  targeted: "Eksik & Tuzak Soruları Çalış (Ücretsiz)",
  restudyMixed: "Tüm Yolu Baştan Çöz — Karışık Sıra (Ücretsiz)",
  newExam: "Yeni Deneme Başlat (17 Kredi — Notlandırma Dahil)",
} as const;

/**
 * Konunun cevap sayımı (30 Ekim 2026, Paket I #7): doğru ve yanlış aynı iki sayıdan, toplamları soru sayısı.
 * Yüzde (`topicMasteryPercent`) de bu iki sayıdan çıkar. Önceden "36 denemeden 15 doğru, 22 açık yanlış"
 * yazıyordu: açık yanılgı satırları (ipuçlu cevaplar ve tekrarlar dahil) yanlış sayısıymış gibi okunuyordu.
 */
export function topicAnswerTally(topic: TopicMasterySnapshot): { total: number; correct: number; wrong: number } {
  const total = topic.independentTotal > 0 ? topic.independentTotal : topic.firstAttemptTotal;
  const correct = topic.independentTotal > 0 ? topic.independentCorrect : topic.firstAttemptCorrect;
  const safeTotal = Math.max(0, total);
  const safeCorrect = Math.max(0, Math.min(safeTotal, correct));
  return { total: safeTotal, correct: safeCorrect, wrong: safeTotal - safeCorrect };
}

function detailFor(topic: TopicMasterySnapshot, openMisses: number): string {
  if (!topic.measured || topic.evidenceCount === 0) return "Bu konuda kayıtlı cevap yok.";
  const parts: string[] = [];
  const tally = topicAnswerTally(topic);
  if (tally.total > 0) {
    parts.push(`${tally.total} sorudan ${tally.correct} doğru, ${tally.wrong} yanlış`);
  } else {
    parts.push(`${topic.evidenceCount} kayıtlı cevap`);
  }
  if (!isMeasuredTopic(topic)) parts.push(`ölçüm için en az ${MASTERY_EVIDENCE_FLOOR} cevap gerekir`);
  // Açık yanılgı ayrı ad: kapanmamış yanılgı satırıdır, yanlış cevap sayısı değil.
  if (openMisses > 0) parts.push(`${openMisses} yanılgı henüz kapanmadı`);
  // Faz 4: seviye yazılmaz; satırın rozeti `topicMasteryView` etiketidir (eski "seviye: sağlam" rozetle çelişiyordu).
  return parts.join(" · ");
}

/**
 * Baraj hedef puandır. "Sağlam" `topicIsSolid`: ölçülmüş (en az 3 cevap) ve yüzde hedefte. 1-2 cevaplı konu
 * "ölçülmedi" (Paket I #7: sayı göstermez). Kayıt yoksa ölçülmedi.
 */
export function topicState(topic: TopicMasterySnapshot, target: number): ReadinessTopicState {
  if (!isMeasuredTopic(topic)) return "unmeasured";
  return topicIsSolid(topic, target) ? "ready" : "needs_work";
}

/** Hazırsın satırının yüzdesi. Yol, sözlü ve İlerleme aynı sayıyı gösterir. */
export function readinessTopicPercent(topic: TopicMasterySnapshot): number {
  return topicMasteryPercent(topic);
}

export function buildReadinessScreen(input: {
  /**
   * Final adımlarının seçicisi (`rankFinalStepTopics`, Paket I #8): öneri bunun ilki. Verilmezse aynı kural
   * buradan hesaplanır (açık yanılgılar `openMissesByTopic`'ten).
   */
  ranked?: FinalTopicRank[];
  plannedTopics: string[];
  verifiedExamTopics?: readonly string[] | null;
  mastery: TopicMasterySnapshot[];
  openMissesByTopic: { topic: string; count: number }[];
  /** Bütün açık yanılgılar (liste en yeni 40'ı taşır); verilmezse listeden toplanır. */
  openMisconceptionsTotal?: number;
  mockScorePct: number | null;
  targetScore: number | null;
  nodes: { kind: PlanNodeKind; status: NodeStatus }[];
  links: {
    focused?: string | null;
    written?: string | null;
    quiz?: string | null;
    home: string;
    /** Faz 4: ücretsiz hedefli tekrar, karışık sırayla yeniden çözüm ve yeni deneme. */
    targeted?: string | null;
    restudyMixed?: string | null;
    newExam?: string | null;
  };
  net?: NetEstimate | null;
}): ReadinessScreen {
  const planned = input.plannedTopics.map((topic) => topic.trim()).filter(Boolean);
  // Konu satırı yolla aynı birleştiriciden (Faz 4: tek doğruluk kaynağı `masteryByPlannedTopic` + `topicMasteryView`).
  const plannedMastery = masteryByPlannedTopic(planned, input.mastery);
  const byKey = new Map(
    input.mastery.map((topic) => [normalizeTopicKey(topic.topicKey), topic]),
  );
  const misses = new Map(
    input.openMissesByTopic.map((row) => [normalizeTopicKey(row.topic), row.count]),
  );
  const labels = planned.length
    ? planned
    : input.mastery.map((topic) => topic.topicKey).filter((topic) => topic && topic !== "genel");

  // Hedef girilmemişse karar %70'e göre verilir; ekran da aynı sayıyı söyler.
  const target = effectiveTarget(input.targetScore);
  const topics: ReadinessTopicRow[] = labels.map((label) => {
    const snapshot = plannedMastery.get(label) ?? byKey.get(normalizeTopicKey(label)) ?? {
      topicKey: label,
      measured: false,
      level: "unmeasured" as const,
      confidence: 0,
      evidenceCount: 0,
      firstAttemptCorrect: 0,
      firstAttemptTotal: 0,
      independentCorrect: 0,
      independentTotal: 0,
      lastPracticedAt: null,
    };
    const open = misses.get(normalizeTopicKey(label)) ?? 0;
    const view = topicMasteryView(snapshot, target);
    const provisional = view.badge === "learned" && (!snapshot.policy?.delayedTransfer || open > 0);
    return {
      topic: label,
      state: view.state,
      pct: view.percent,
      detail: detailFor(snapshot, open),
      badge: provisional ? "developing" : view.badge,
      badgeLabel: provisional ? "Pekiştir" : view.label,
      tone: provisional ? "cobalt" : view.tone,
      trap: snapshot.policy?.guidance === "illusion_of_competence",
    };
  });

  const program = computeProgramProgress(input.nodes);
  const openMisconceptions = input.openMisconceptionsTotal ?? input.openMissesByTopic.reduce((sum, row) => sum + row.count, 0);
  const verdict = computeExamReadiness({
    programPct: program.pct,
    topics: input.mastery,
    plannedTopicKeys: planned,
    verifiedExamTopics: input.verifiedExamTopics,
    openMisconceptionsKnown: input.openMisconceptionsTotal != null,
    mockScorePct: input.mockScorePct,
    targetScore: input.targetScore,
    openMisconceptions,
  });

  // Faz 4: kutlama yalnız bütün planlı konular "Öğrendin" iken (ekrandaki rozetlerle aynı karar).
  const ready = verdict.claimFullyReady && topics.length > 0 && topics.every((topic) => topic.badge === "learned");
  // En düşük ölçülen başarı önce (30 Ekim 2026, Paket I #8): öneri planın sırasıyla değil, en zayıf konuyla
  // başlıyordu ("%42" dururken başka konu önerildi).
  const needsWork = topics
    .map((topic, index) => ({ topic, index }))
    .filter((row) => row.topic.state === "needs_work")
    .sort((a, b) => a.topic.pct - b.topic.pct || a.index - b.index)
    .map((row) => row.topic);
  const unmeasured = topics.filter((topic) => topic.state === "unmeasured");
  const readyTopics = topics.filter((topic) => topic.state === "ready");
  const ranked =
    input.ranked ??
    rankFinalStepTopics({
      plannedTopics: labels,
      mastery: input.mastery,
      openMisses: input.openMissesByTopic.flatMap((row) =>
        Array.from({ length: Math.max(0, row.count) }, () => ({ topicLabel: row.topic })),
      ),
      targetScore: input.targetScore,
    });
  const weakest = ranked[0]?.label ?? needsWork[0]?.topic ?? null;

  let headline = "Henüz hazırsın diyemeyiz";
  let lead = "Bu ekran kayıtlı cevaplarından hesaplanır.";
  let leadHasMock = false;
  if (ready) {
    headline = READY_HEADLINE;
    const mock = input.mockScorePct;
    leadHasMock = mock != null && mock >= target;
    lead = leadHasMock
      ? `Yazılı denemede %${Math.round(mock!)} aldın; hedefin %${target}.`
      : `Genel hazırlık skorun %${verdict.pct}; hedefin %${target}.`;
    if (needsWork.length) {
      lead += ` İstersen ${needsWork.length} konuyu bir tur daha pekiştirebilirsin.`;
    }
  } else if (!topics.length || (readyTopics.length === 0 && needsWork.length === 0 && unmeasured.length === topics.length && input.mockScorePct == null)) {
    headline = "Henüz ölçüm yok";
    lead = "Hazır demek için önce konu konu cevap görmemiz gerekir.";
  } else {
    const left = [
      needsWork.length ? `${needsWork.length} konu çalışılacak` : "",
      unmeasured.length ? `${unmeasured.length} konu ölçülmedi` : "",
    ].filter(Boolean);
    lead = left.length
      ? `${left.join(", ")}. Etkinlik bitirmek tek başına hazır olmak değildir.`
      : verdict.label;
  }

  if (!ready && (openMisconceptions > 0 || readyTopics.length > 0)) {
    headline = openMisconceptions === 0 && topics.length === 1 && readyTopics.length
      ? topics[0]!.topic + " konusunda hedefi geçtin"
      : "Çalışma özeti";
    lead = openMisconceptions > 0
      ? openMisconceptions + " açık yanılgı yeniden kontrol edilmeli."
      : "Kalıcılığı görmek için başka bir gün yeni sorularla tekrar dene.";
  }

  const actions: ReadinessAction[] = [];
  // Tek öneri, tek konu: odaklı pratik o konuyla açılır (`?konu=`); etiket ve sorular aynı konu.
  if (!ready && weakest && input.links.focused) {
    actions.push({
      label: `Odaklı pratik: ${weakest}`,
      href: withTopicQuery(input.links.focused, weakest),
    });
  }
  // Genel skorla hazır olan öğrenciye de deneme önerilir: karar değişmez, ölçüm güçlenir.
  if (input.mockScorePct == null && input.links.written) {
    actions.push({ label: "Yazılı denemeyi çöz", href: input.links.written });
  } else if (input.mockScorePct != null && input.mockScorePct < target && input.links.written) {
    actions.push({
      label: `Deneme hedefin altında (%${input.mockScorePct}). Bir tur daha çöz`,
      href: input.links.written,
    });
  }
  if (!ready && unmeasured.length && input.links.quiz) {
    actions.push({
      label: `Ölçülmeyen konu için test: ${unmeasured[0].topic}`,
      href: input.links.quiz,
    });
  }
  if (!actions.length) {
    actions.push({ label: "Çalışma yoluna dön", href: input.links.home });
  }

  const mockLine =
    input.mockScorePct == null
      ? "Yazılı deneme henüz çözülmedi."
      : input.targetScore == null
        ? `Yazılı deneme skoru %${input.mockScorePct}. Hedef %${target} (hedef puan girilmediği için varsayılan).`
        : `Yazılı deneme skoru %${input.mockScorePct}. Hedef %${target}.`;

  const learned = topics.filter((topic) => topic.badge === "learned").length;
  const trapCount = topics.filter((topic) => topic.trap).length;
  const targetedHref = input.links.targeted ?? input.links.home;
  const bar: ReadinessAction[] = [
    { label: REPORT_CARD_COPY.targeted, href: targetedHref },
    ...(input.links.restudyMixed ? [{ label: REPORT_CARD_COPY.restudyMixed, href: input.links.restudyMixed }] : []),
    ...(input.links.newExam ? [{ label: REPORT_CARD_COPY.newExam, href: input.links.newExam }] : []),
  ];

  return {
    headline,
    ready,
    lead,
    topics,
    actions,
    mockLine,
    leadHasMock,
    hero: { learned, total: topics.length, line: REPORT_CARD_COPY.heroLine(learned, topics.length) },
    trap: trapCount
      ? { count: trapCount, line: REPORT_CARD_COPY.trapLine(trapCount), action: { label: REPORT_CARD_COPY.trapAction, href: targetedHref } }
      : null,
    net: ready ? input.net ?? null : null,
    bar,
  };
}
