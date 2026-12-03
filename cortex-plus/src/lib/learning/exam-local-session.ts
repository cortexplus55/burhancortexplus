import "server-only";
import { STUDY_TOOL_LOCK_COPY } from "@/lib/learning/study-tools";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { QuizQuestion } from "@/lib/learning/exam-quiz";
import { normalizeQuizQuestion } from "@/lib/learning/exam-quiz";
import { rankFinalStepTopics } from "@/lib/learning/prep-wide-target";
import {
  assembleFocusedPractice,
  measuredWeakTopics,
  missedFromAttempt,
  questionsFromLessonChecks,
  rewordPracticeQuestion,
  type StoredLessonCheck,
} from "@/lib/learning/focused-practice";
import {
  FINAL_CHECK_LIMIT,
  FINAL_CHECK_MIN,
  finalCardTopics,
  finalCheckPerTopic,
  finalCheckSelection,
} from "@/lib/learning/final-block";
import { loadPreviousItems } from "@/lib/learning/previous-items";
import { buildReadinessScreen } from "@/lib/learning/readiness-screen";
import { examPrepNewMockHref, examPrepRestudyHref, examPrepTargetedReviewHref } from "@/lib/learning/exam-prep-hrefs";
import type { NetEstimate } from "@/lib/mastery-map/net";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import {
  MASTERY_ROW_COLUMNS,
  masterySnapshotFromRow,
  normalizeTopicKey,
  type TopicMasterySnapshot,
} from "@/lib/learning/learning-tracking";
import { readLessonV2 } from "@/lib/learning/lesson-v3";
import { prepLanguage, type StoredReview } from "@/lib/learning/teacher-brain";
import { countOpenMisconceptions, withOpenMisconceptions } from "@/lib/learning/misconception-store";

export type LocalSessionPlan =
  | { action: "serve"; payload: Record<string, unknown>; topics?: string[] }
  | {
      action: "generate";
      topics: string[];
      /** Son kontrol: hazır sorular + eksik konular için konu başına üretim (`fillTopicQuestions`). */
      fill?: { seed: QuizQuestion[]; perTopic: number; previousStems?: string[] };
    };

/** Ölçülmüş konunun güveni; ölçülmemişse null. */
export function confidenceFor(mastery: readonly TopicMasterySnapshot[], label: string): number | null {
  const row = mastery.find((item) => item.topicKey === normalizeTopicKey(label));
  return row && row.measured ? row.confidence : null;
}

/** Kilitli araç: kayıt açılmaz, kredi düşmez; ekran nedenini söyler. */
export function lockedToolPayload(kind: "gaps" | "spaced"): LocalSessionPlan {
  return {
    action: "serve",
    payload: {
      type: "practice_empty",
      practice: kind,
      reason: "locked",
      locked: true,
      message: STUDY_TOOL_LOCK_COPY[kind],
      topics: [],
    },
  };
}

/**
 * Yolda sırası gelen "Bilgi boşlukları" kapatılacak boşluk yokken (20 Ekim 2026). Kilitli cevapta
 * "Bu adımı tamamla" yok; yol bu adımda duruyordu. Bu cevap kayıt açar, adım tamamlanır.
 */
export const GAPS_NOTHING_OPEN_COPY =
  "Açık yanlışın ya da zayıf konun yok; kapatılacak boşluk bulunmadı. Bu adımı tamamlayıp yola devam edebilirsin.";

export function gapsNothingOpenPayload(): LocalSessionPlan {
  return {
    action: "serve",
    payload: {
      type: "practice_empty",
      practice: "gaps",
      reason: "no_weak_topics",
      message: GAPS_NOTHING_OPEN_COPY,
      topics: [],
    },
  };
}

/**
 * Düğüm yolda öğrencinin sırası mı: açık ve önünde bitmemiş adım yok. "Başka birini seç" ile
 * öne alınan adımın önünde bitmemiş adım vardır; o kilit cevabını görmeye devam eder. Okuma
 * düşerse sırası sayılır — yolu durdurmak boş bir adımdan kötü.
 */
export async function isPathTurn(
  service: SupabaseClient,
  prepId: string,
  node: { status?: unknown; sort_order?: unknown },
): Promise<boolean> {
  if (node.status !== "ready") return false;
  const sortOrder = typeof node.sort_order === "number" ? node.sort_order : null;
  if (sortOrder == null) return true;
  const { count, error } = await service
    .from("exam_prep_nodes")
    .select("id", { count: "exact", head: true })
    .eq("exam_prep_id", prepId)
    .neq("status", "done")
    .lt("sort_order", sortOrder);
  if (error) return true;
  return (count ?? 0) === 0;
}

/** Tekrar: hazırlıkta bitmiş bir adım yoksa kilitli. */
export async function spacedReviewGate(service: SupabaseClient, prepId: string): Promise<LocalSessionPlan> {
  const { count, error } = await service
    .from("exam_prep_nodes")
    .select("id", { count: "exact", head: true })
    .eq("exam_prep_id", prepId)
    .eq("status", "done");
  // Sayım okunamazsa kilitlemeyiz: öğrenciyi yanlışlıkla dışarıda bırakmak
  // boşa bir üretimden daha kötü.
  if (error || (count ?? 0) > 0) return { action: "generate", topics: [] };
  return lockedToolPayload("spaced");
}

function asReview(value: unknown): StoredReview | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { prompt?: unknown };
  return typeof row.prompt === "string" ? (value as StoredReview) : null;
}

function lessonChecks(content: unknown, topic: string): StoredLessonCheck[] {
  const parsed = readLessonV2(content);
  const sections = parsed
    ? parsed.sections
    : Array.isArray((content as { sections?: unknown } | null)?.sections)
      ? ((content as { sections: unknown[] }).sections ?? [])
      : [];
  const out: StoredLessonCheck[] = [];
  for (const section of sections) {
    if (!section || typeof section !== "object") continue;
    const row = section as {
      heading?: unknown;
      check?: {
        prompt?: unknown;
        options?: unknown;
        answerIndex?: unknown;
        explanation?: unknown;
        review?: unknown;
      };
    };
    const check = row.check;
    if (!check || typeof check.prompt !== "string" || !Array.isArray(check.options)) continue;
    const options = check.options.filter((option): option is string => typeof option === "string");
    const answerIndex = typeof check.answerIndex === "number" ? check.answerIndex : -1;
    const explanation = typeof check.explanation === "string" ? check.explanation : "";
    if (!explanation.trim() || options.length < 2) continue;
    out.push({
      topic,
      heading: typeof row.heading === "string" ? row.heading : topic,
      prompt: check.prompt,
      options,
      answerIndex,
      explanation,
      review: asReview(check.review),
    });
  }
  return out;
}

function quizQuestions(payload: unknown): (QuizQuestion & { review?: StoredReview | null })[] {
  const rows = (payload as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(rows)) return [];
  const out: (QuizQuestion & { review?: StoredReview | null })[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const question = normalizeQuizQuestion(row as Parameters<typeof normalizeQuizQuestion>[0]);
    if (!question) continue;
    out.push({ ...question, review: asReview((row as { review?: unknown }).review) });
  }
  return out;
}

/**
 * Yalnız çözülmemiş yanılgılar (20 Ekim 2026): çözülen yanılgı zayıf konu, hazırlık ekranında
 * "açık yanlış" ve odaklı pratiğin tekrar sorusu olmaz. Sütun yoksa hepsi açık sayılır.
 */
function openMisconceptionRows(service: SupabaseClient, input: { userId: string; prepId: string }) {
  return withOpenMisconceptions((onlyOpen) => {
    const query = service
      .from("exam_prep_misconceptions")
      .select("topic_label, wrong_type, source_kind, question_preview")
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId);
    return (onlyOpen ? query.is("resolved_at", null) : query)
      .order("created_at", { ascending: false })
      .limit(40);
  });
}

function masterySnapshots(rows: Record<string, unknown>[] | null): TopicMasterySnapshot[] {
  return ((rows ?? []) as Record<string, unknown>[]).map(masterySnapshotFromRow);
}


export type PrepTopicRow = {
  id: string;
  label: string;
  document_topic_node_id: string | null;
  source_refs: unknown;
  measured_level: string | null;
};

/**
 * Hazırlık geneli düğümün hedef konusu için hafif okuma (20 Ekim 2026): konular, hâkimiyet ve açık
 * yanılgılardan zayıf konu listesi. Testlerin son 40 kaydını okumaz (yerel oturumun işi).
 */
export async function weakTopicsForPrep(
  service: SupabaseClient,
  input: { userId: string; prepId: string },
): Promise<{ topics: PrepTopicRow[]; mastery: TopicMasterySnapshot[]; weakTopics: string[] }> {
  const [topicsRes, masteryRes, missRes, prepRes] = await Promise.all([
    service
      .from("exam_prep_topics")
      .select("id, label, document_topic_node_id, source_refs, measured_level")
      .eq("exam_prep_id", input.prepId)
      .order("sort_order"),
    service
      .from("exam_prep_topic_mastery")
      .select(MASTERY_ROW_COLUMNS)
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId),
    openMisconceptionRows(service, input),
    service.from("exam_preps").select("target_score").eq("id", input.prepId).maybeSingle(),
  ]);
  const topics: PrepTopicRow[] = (topicsRes.data ?? [])
    .map((row) => ({
      id: String(row.id),
      label: String(row.label ?? "").trim(),
      document_topic_node_id: typeof row.document_topic_node_id === "string" ? row.document_topic_node_id : null,
      source_refs: row.source_refs ?? null,
      measured_level: typeof row.measured_level === "string" ? row.measured_level : null,
    }))
    .filter((row) => row.label);
  const mastery = masterySnapshots(masteryRes.data as Record<string, unknown>[] | null);
  // Tek seçici (30 Ekim 2026, Paket I #8): en düşük ölçülen başarı, sonra en çok açık yanlış.
  const target = (prepRes?.data as { target_score?: unknown } | null)?.target_score;
  const weakTopics = rankFinalStepTopics({
    plannedTopics: topics.map((row) => row.label),
    mastery,
    openMisses: (missRes.data ?? []).map((row) => ({ topicLabel: (row.topic_label as string | null) ?? null })),
    targetScore: typeof target === "number" ? target : null,
  }).map((row) => row.label);
  return { topics, mastery, weakTopics };
}

/**
 * Karnenin tahmini neti: hazırlık sayfasındaki (Hakimiyet Haritası) ile aynı hesap — `loadMapInputs` +
 * `prepNetEstimate`. Resmî planı olmayan hazırlıkta ya da okuma düşerse null: net uydurulmaz.
 */
async function readinessNet(
  service: SupabaseClient,
  input: { userId: string; prepId: string; prefs: unknown },
): Promise<NetEstimate | null> {
  try {
    const { loadMapInputs } = await import("@/lib/mastery-map/load");
    const { prepNetEstimate } = await import("@/lib/mastery-map/net-load");
    const mapUnits = await loadMapInputs(service, { userId: input.userId, prefs: input.prefs });
    if (!mapUnits?.length) return null;
    return await prepNetEstimate(service, { userId: input.userId, prepId: input.prepId, prefs: input.prefs, mapUnits });
  } catch (error) {
    console.error("readiness_net_failed", { prepId: input.prepId, message: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

export async function buildLocalSessionPayload(
  service: SupabaseClient,
  input: {
    userId: string;
    prepId: string;
    kind: "focused" | "final_check" | "readiness" | "gaps";
    prepTitle: string;
    targetScore: number | null;
    learningPreferences: unknown;
    /** Uyarlamalı odaklı pratik (20 Ekim 2026): yalnız düşük sonuç alınan konu. */
    focusTopic?: string | null;
  },
): Promise<LocalSessionPlan> {
  const language = prepLanguage(input.learningPreferences);
  const home = `/deneme-sinavlari/${input.prepId}`;

  const [topicsRes, masteryRes, missRes, nodesRes, attemptsRes, lessonsRes] = await Promise.all([
    service.from("exam_prep_topics").select("id, label").eq("exam_prep_id", input.prepId),
    service
      .from("exam_prep_topic_mastery")
      .select(MASTERY_ROW_COLUMNS)
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId),
    openMisconceptionRows(service, input),
    service
      .from("exam_prep_nodes")
      .select("id, kind, status, session_meta")
      .eq("exam_prep_id", input.prepId)
      .order("sort_order"),
    service
      .from("exam_prep_node_attempts")
      .select("payload, answers, node_id, score, total, status")
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(40),
    service
      .from("exam_prep_lessons")
      .select("content_json, topic_id")
      .eq("exam_prep_id", input.prepId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  // Okuma düşerse (22 Ekim 2026 inceleme) "boşluk yok" / "açık yanlış yok" sanılmaz: istek düşer, ekran bir kez
  // kendiliğinden yeniden dener. Odaklı pratik ve son kontrol yine de kurulur (eksik konuyla).
  if ((input.kind === "gaps" || input.kind === "readiness") && (topicsRes.error || masteryRes.error || missRes.error)) {
    throw new Error("tracking_read_failed");
  }
  const topicLabels = (topicsRes.data ?? [])
    .map((row) => String(row.label ?? "").trim())
    .filter(Boolean);
  const topicById = new Map(
    (topicsRes.data ?? []).map((row) => [String(row.id), String(row.label ?? "").trim()]),
  );
  const nodes = (nodesRes.data ?? []).map((row) => ({
    id: String(row.id),
    kind: row.kind as PlanNodeKind,
    status: row.status as "locked" | "ready" | "done" | "skipped",
    topic:
      row.session_meta && typeof row.session_meta === "object"
        ? String((row.session_meta as { topicTitle?: string }).topicTitle ?? "").trim()
        : "",
  }));
  const nodeById = new Map(nodes.map((node) => [node.id, node]));

  const mastery: TopicMasterySnapshot[] = ((masteryRes.data ?? []) as Record<string, unknown>[]).map(masterySnapshotFromRow);

  const misconceptions = (missRes.data ?? []).map((row) => ({
    topicLabel: (row.topic_label as string | null) ?? null,
    wrongType: (row.wrong_type as string | null) ?? null,
    sourceKind: (row.source_kind as string | null) ?? null,
    questionPreview: (row.question_preview as string | null) ?? null,
  }));

  const missedQuestions: QuizQuestion[] = [];
  // Deneme puanı bitmiş "Yazılı deneme" düğümünün son kaydından, 40'lık pencereden değil (22 Ekim 2026
  // inceleme): "Hazırsın" artık denemeyi zorunlu sayıyor; erken çözülen deneme 40 etkinlikten sonra
  // pencereden düşünce ekran "Yazılı denemeyi çöz" diyordu, /degerlendirme ise "çözüldü". Aynı okuma
  // `learning-tracking-persist.ts` ve değerlendirme sayfasında. Pencere yalnız kaçırılan sorular için.
  let mockScorePct: number | null = null;
  const mockNode = nodes.find((node) => node.kind === "written_exam" && node.status === "done");
  if (mockNode) {
    const { data: mockAttempt } = await service
      .from("exam_prep_node_attempts")
      .select("score, total")
      .eq("node_id", mockNode.id)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (mockAttempt?.total) {
      mockScorePct = Math.round((Number(mockAttempt.score ?? 0) / Number(mockAttempt.total)) * 100);
    }
  }
  for (const attempt of attemptsRes.data ?? []) {
    const node = nodeById.get(String(attempt.node_id));
    const payload = attempt.payload as { type?: string; questions?: unknown; testedTopic?: unknown } | null;
    // Kaçırılan sorunun konusu: önce sorunun kendi konusu (`missedFromAttempt`), sonra içeriğin sorduğu konu
    // (`testedTopic`, zayıf konuya yönelen düğüm), en son düğümün devraldığı konu (Paket I #7).
    const tested = typeof payload?.testedTopic === "string" ? payload.testedTopic.trim() : "";
    const topic = tested || node?.topic || input.prepTitle;
    if (node?.kind === "written_exam" && mockScorePct == null && attempt.total) {
      mockScorePct = Math.round((Number(attempt.score ?? 0) / Number(attempt.total)) * 100);
    }
    if (payload?.type !== "quiz") continue;
    const questions = quizQuestions(payload);
    const answers = (attempt.answers as Record<string, unknown> | null) ?? {};
    const missed = missedFromAttempt({
      topic,
      kind: node?.kind ?? "quiz",
      questions,
      answers,
    });
    missedQuestions.push(...missed);
  }

  if (input.kind === "readiness") {
    const href = (kind: PlanNodeKind) => {
      const node = nodes.find((row) => row.kind === kind && row.status !== "locked") ?? nodes.find((row) => row.kind === kind);
      return node ? `${home}/dugum/${node.id}` : null;
    };
    const missesByTopic = new Map<string, number>();
    for (const row of misconceptions) {
      const label = row.topicLabel?.trim();
      if (!label) continue;
      missesByTopic.set(label, (missesByTopic.get(label) ?? 0) + 1);
    }
    // Toplam bütün açık satırlardan (`openMisconceptionRows` en yeni 40'ı listeler; /degerlendirme ile aynı
    // sayı); okunamazsa istek düşer.
    const openTotal = await countOpenMisconceptions(service, { userId: input.userId, prepId: input.prepId });
    if (openTotal == null) throw new Error("tracking_read_failed");
    // "Hazırsın" önerisi final adımlarıyla aynı seçiciden (Paket I #8): en düşük ölçülen başarı, en çok açık yanlış.
    const screen = buildReadinessScreen({
      ranked: rankFinalStepTopics({
        plannedTopics: topicLabels,
        mastery,
        openMisses: misconceptions,
        targetScore: input.targetScore,
      }),
      plannedTopics: topicLabels,
      mastery,
      openMissesByTopic: [...missesByTopic.entries()].map(([topic, count]) => ({ topic, count })),
      openMisconceptionsTotal: openTotal,
      mockScorePct,
      targetScore: input.targetScore,
      nodes,
      links: {
        focused: href("focused"),
        written: href("written_exam"),
        quiz: href("quiz"),
        home,
        targeted: examPrepTargetedReviewHref(input.prepId),
        restudyMixed: examPrepRestudyHref(input.prepId, "mixed"),
        newExam: examPrepNewMockHref(input.prepId),
      },
      net: await readinessNet(service, { userId: input.userId, prepId: input.prepId, prefs: input.learningPreferences }),
    });
    return { action: "serve", payload: { type: "readiness", screen } };
  }

  const focus = input.kind === "focused" ? input.focusTopic?.trim() : "";
  // Tek seçici (30 Ekim 2026, Paket I #8, `rankFinalStepTopics`): en düşük ölçülen başarı, sonra en çok açık
  // yanlış. Önceki liste ölçülmemiş her konuyu da "zayıf" sayıyordu; zayıf nokta testi 1. konu etiketiyle
  // 5.-6. konunun sorularını getiriyordu.
  const ranked = rankFinalStepTopics({
    plannedTopics: topicLabels,
    mastery,
    openMisses: misconceptions,
    targetScore: input.targetScore,
  }).map((row) => row.label);
  const measuredWeak = measuredWeakTopics({ mastery, plannedTopics: topicLabels });
  const rankedWeak = ranked.length ? ranked : measuredWeak;
  // Zayıf nokta ve odaklı pratik TEK konuda: etiket, sorular, sonuç ve kanıt aynı konu. Son kontrol bütün
  // konuları zayıftan güçlüye yoklar (P1-4).
  const weakTopics = focus ? [focus] : rankedWeak.slice(0, 1);
  if (input.kind === "gaps") {
    return weakTopics.length
      ? { action: "generate", topics: weakTopics }
      : lockedToolPayload("gaps");
  }
  const checks: StoredLessonCheck[] = [];
  for (const lesson of lessonsRes.data ?? []) {
    const topic = topicById.get(String(lesson.topic_id ?? "")) || "";
    if (!topic) continue;
    checks.push(...lessonChecks(lesson.content_json, topic));
  }
  const lessonQuestions = questionsFromLessonChecks(checks);

  // Son kontrol bütün konuları yoklar (25 Ekim 2026, P1-4): konu başına bir soru, en zayıf önce; sorusu
  // olmayan konu anında üretilir (`fill`).
  if (input.kind === "final_check") {
    const order = [...rankedWeak, ...topicLabels];
    const pool = [...lessonQuestions, ...missedQuestions].map((question) => rewordPracticeQuestion(question, language));
    const seenStems = await loadPreviousItems(service, {
      userId: input.userId,
      prepId: input.prepId,
      kind: "quiz",
    }).catch(() => [] as string[]);
    const selection = finalCheckSelection(
      order.length ? order : [input.prepTitle],
      pool,
      FINAL_CHECK_LIMIT,
      seenStems,
    );
    // Hazır soru yalnız her konuyu kapsıyorsa servis edilir (30 Ekim 2026, Paket I #8). Önceden tek hazır soru
    // bile yetiyordu: havuzda yalnız zayıf iki konunun sorusu olan son kontrol 5 soruyu o iki konudan soruyordu.
    // Eksik konu varsa hazır sorular tohum olur, eksik konulara konu başına bir soru yazılır.
    // 29 Kasım 2026 (canlı denetim): her konu kapsansa da set en az FINAL_CHECK_MIN soru olur; tek konulu hazırlık
    // 1 soruyla bitiyordu. Eksik soru eksik konulara (yoksa bütün konulara) paylaştırılarak üretilir.
    if (selection.questions.length && !selection.missingTopics.length && !selection.shortBy) {
      return {
        action: "serve",
        payload: { type: "quiz", practice: input.kind, reused: true, questions: selection.questions, uncoveredTopics: [] },
      };
    }
    if (selection.questions.length) {
      const fillTopics = selection.missingTopics.length ? selection.missingTopics : selection.topics;
      const missingTotal = Math.max(selection.missingTopics.length, selection.shortBy);
      return {
        action: "generate",
        topics: fillTopics,
        fill: {
          seed: selection.questions,
          perTopic: finalCheckPerTopic(missingTotal, fillTopics.length),
          previousStems: [...seenStems, ...selection.questions.map((question) => question.text)],
        },
      };
    }
    if (pool.length >= FINAL_CHECK_MIN) {
      return {
        action: "serve",
        payload: {
          type: "quiz",
          practice: input.kind,
          reused: true,
          questions: pool.slice(0, 5),
          uncoveredTopics: [],
        },
      };
    }
    const fallbackTopics = finalCardTopics(
      topicLabels.map((label) => ({ label, confidence: confidenceFor(mastery, label) })),
      2,
    );
    const fillTopics = selection.missingTopics.length
      ? selection.missingTopics
      : fallbackTopics.length
        ? fallbackTopics
        : topicLabels.slice(0, 2);
    // Havuzun konusu tutmayan birkaç sorusu tohum olur; set yine en az FINAL_CHECK_MIN soruya üretimle tamamlanır
    // (29 Kasım 2026: tek konulu hazırlıkta havuz boşken konu başına 1 soru = 1 soruluk son kontrol).
    const seed = [...selection.questions, ...pool.slice(0, FINAL_CHECK_MIN - selection.questions.length)];
    return {
      action: "generate",
      topics: fillTopics,
      fill: {
        seed,
        perTopic: finalCheckPerTopic(Math.max(fillTopics.length, FINAL_CHECK_MIN - seed.length), fillTopics.length),
        previousStems: [...seenStems, ...seed.map((question) => question.text)],
      },
    };
  }

  if (input.kind === "focused" && !focus && !weakTopics.length) {
    return {
      action: "serve",
      topics: [],
      payload: {
        type: "practice_empty",
        practice: "focused",
        reason: "no_weak_topics",
        message: "Ölçülmüş zayıf konun yok. Bu adımı tamamlayıp yola devam edebilirsin.",
        topics: [],
      },
    };
  }

  const assembled = assembleFocusedPractice({
    weakTopics,
    missed: missedQuestions,
    lessonQuestions,
    reviewPrompts: misconceptions
      .filter((row) => row.sourceKind === "lesson_review" || row.wrongType === "lesson_check_miss")
      .map((row) => row.questionPreview ?? ""),
    limit: 5,
    language,
  });

  if (assembled.questions.length >= 5 && assembled.uncoveredTopics.length === 0) {
    return {
      action: "serve",
      topics: weakTopics,
      payload: {
        type: "quiz",
        practice: input.kind,
        reused: true,
        questions: assembled.questions,
        uncoveredTopics: [],
      },
    };
  }

  return { action: "generate", topics: weakTopics.slice(0, 6) };
}
