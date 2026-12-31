import "server-only";
import { isUsableExamQuestion, singleExamKey } from "@/lib/learning/mock-exam/single-key";
import { scopedRubric } from "@/lib/learning/question-scope";
import type { SupabaseClient } from "@supabase/supabase-js";
import { openaiClient } from "@/lib/ai/openai-client";
import { contentModel } from "@/lib/ai/model-router";
import { recordUsage } from "@/lib/credits/service";
import { env } from "@/lib/env";
import { recordMistakes } from "@/lib/learning/mistake-notebook";
import { recordPoolAnswers } from "@/lib/content-pool/record-answers";
import {
  OPEN_GRADE_SYSTEM,
  openGradeUserPrompt,
  parseOpenGrade,
  type OpenGradeItem,
  type OpenJudgement,
} from "@/lib/learning/mock-exam/open-grade";
import { leadingValue, modelResult, normalizeNumberText } from "@/lib/learning/result-values";
import { analyzeWorkSteps, isUnansweredStep, mergeStepVerdicts, workStepFeedback } from "@/lib/learning/mock-exam/work-steps";
import { deriveRedPen } from "@/lib/learning/mock-exam/red-pen";
import { parseModelJson } from "@/lib/learning/teaching-standards";
import { maybeRescheduleMissedDays } from "@/lib/learning/missed-day-reschedule";
import { writeBackMockToPrep } from "@/lib/learning/mock-exam/prep-writeback";
import { recordUserActivity } from "@/lib/streak/record-activity";
import { isUntimed, recordedElapsedSeconds } from "@/lib/learning/mock-exam/time-limit";
import { rowVerdictCounts } from "@/lib/learning/mock-exam/verdict-counts";
import {
  buildTopicReport,
  adjustScoredAnswer,
  SHORT_SOLUTION_FULL_CREDIT,
  gradeDeterministicItem,
  gradeRubricAnswer,
  normalizeSubmittedAnswer,
  scoreFromItems,
  type GradeableQuestion,
  type MockGradeItem,
  type MockQuestionType,
  type MockRubricItem,
} from "@/lib/learning/mock-exam";
import { recordAnswerEvidence } from "@/lib/mastery-map/exam-evidence";
import { rememberMisconceptions } from "@/lib/learning/node/misconceptions";
import { afterResponse, logNodeFailure, onNodeFailure } from "@/lib/learning/node/shared";
import { refreshStudentMemory } from "@/lib/learning/student-memory";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { PREP_ENGINE_STATE_FLAG } from "@/lib/learning/topic-state";
import { recomputePrepTopicStates } from "@/lib/learning/topic-state-store";
import { PREP_ENGINE_DECIDE_FLAG } from "@/lib/learning/decide-next";
import { recordNextDecision } from "@/lib/learning/decide-next-store";
import { revalidatePrepProgress } from "@/lib/learning/progress-revalidate";

export type GradeMockExamInput = {
  service: SupabaseClient;
  userId: string;
  examId: string;
  answers: Record<string, unknown>;
  flaggedIds?: string[];
  uncertainIds?: string[];
  choiceHistory?: Record<string, number[]>;
  /** İstemcinin ölçtüğü çözüm süresi; yalnız sunucuda başlangıç kaydı yoksa kullanılır. */
  elapsedSeconds?: number | null;
  /** Tek kullanımlık sunucu kilidi. Yoksa yalnız mevcut sonuç okunabilir. */
  submission?: { token: string; submittedAt: number };
};

export type GradeMockExamResult =
  | {
      ok: true;
      attemptId: string;
      score: number;
      correct: number;
      /** Kısmen doğru (açık uçlu); yanlışa katılmaz. */
      partial: number;
      wrong: number;
      blank: number;
      topicReport: ReturnType<typeof buildTopicReport>;
      analysis: string;
    }
  | { ok: false; status: number; error: string };

/**
 * Notlandırma kredi düşmez. Açıklamalar üretimde hazır;
 * açık uçlu cevaplar yapay zekâyla (ölçüt başına alıntı) notlanır, olmazsa yerel yöntemle.
 */
export async function gradeMockExam(input: GradeMockExamInput): Promise<GradeMockExamResult> {
  const { service, userId, examId } = input;
  // Gönderim anı: açık uçlu notlandırma uzun sürebilir, süre ona eklenmez.
  const submittedAt = input.submission?.submittedAt ?? Date.now();

  const { data: exam } = await service
    .from("practice_exams")
    .select("id, title, user_id, started_at, deadline_at, duration_minutes, blueprint, exam_prep_id, scope, created_at")
    .eq("id", examId)
    .maybeSingle();

  if (!exam) return { ok: false, status: 404, error: "not_found" };
  if (exam.user_id !== userId) return { ok: false, status: 403, error: "forbidden" };

  // Aynı deneme ikinci kez notlanmaz (22 Ekim 2026 inceleme): sonuç sayfasından "geri" ile dönüp "Bitir"e
  // basmak ya da zaman aşımından sonraki ikinci gönderim yeni kayıt açıyor, yol düğümü iki kez bitiyor, kanıt ve
  // hâkimiyet iki kez yazılıyordu. Notlanmış kayıt varsa onun sonucu döner; hiçbir şey yeniden yazılmaz.
  const { data: graded, error: gradedError } = await service
    .from("practice_exam_attempts")
    .select("id, score, topic_report")
    .eq("exam_id", examId)
    .eq("user_id", userId)
    .not("completed_at", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (graded?.id) {
    // Eski değerlendirmede iptal edilen soru hâlâ bulunabilir. Sonuç
    // ekranıyla aynı kapsamı say, öğrenciye ait kayıtlı puanı koru.
    const [questions, recorded] = await Promise.all([
      service.from("practice_exam_questions")
        .select("id, question_type, options, correct_answer, correct_answers").eq("exam_id", examId),
      service.from("practice_exam_item_reviews")
        .select("question_id, verdict, is_correct, user_answer").eq("attempt_id", graded.id),
    ]);
    if (questions.error || recorded.error) {
      return { ok: false, status: 503, error: "Deneme sonucu doğrulanamadı. Yeniden dene." };
    }
    const rows = questions.data ?? [];
    const included = new Set(rows.filter(isUsableExamQuestion).map((q) => q.id));
    const reviews = recorded.data?.filter((review) => included.has(review.question_id));
    const { correct, partial, wrong, blank } = rowVerdictCounts(reviews ?? []);
    const score = Math.round(Number(graded.score ?? 0));
    return {
      ok: true,
      attemptId: String(graded.id),
      score,
      correct,
      partial,
      wrong,
      blank,
      topicReport: (included.size === rows.length && Array.isArray(graded.topic_report)
        ? graded.topic_report : []) as ReturnType<typeof buildTopicReport>,
      analysis: polishSummary(score),
    };
  }

  if (gradedError || !input.submission?.token || !Number.isFinite(submittedAt)) {
    return { ok: false, status: 503, error: "Deneme oturumu doğrulanamadı." };
  }

  const { data: rows, error: loadError } = await service
    .from("practice_exam_questions")
    .select(
      "id, question_text, question_type, options, correct_answer, correct_answers, points, explanation, topic_id, topic_label, rubric, model_answer, option_why, source_label, pool_item_id",
    )
    .eq("exam_id", examId)
    .order("sort_order");

  if (loadError) return { ok: false, status: 503, error: "Sorular doğrulanamadı. Yeniden dene." };
  // Etkin denemede gösterilmeyen bir soru puana, konu raporuna, yanlışlar
  // defterine ya da öğrenme kanıtına giremez. Arşivdeki puana dokunulmaz.
  let list: Array<Record<string, unknown>> = (rows ?? [])
    .filter((row) => isUsableExamQuestion({ ...row, question_type: row.question_type ?? "mcq" }))
    .map((row) => {
      const key = singleExamKey(row);
      // "|" metni bir matematik şıkkının parçası olabilir. Anahtarı tekrar bölme.
      return key ? { ...row, correct_answer: key, correct_answers: [key] } : row;
    });
  // Bozuk eski kaydı yanıtı iptal edilmiş bir denemeyle karıştırma.
  async function confirmedVoids() {
    const { data, error } = await service.from("question_void_settlements").select("question_ref")
      .eq("target_id", examId).eq("user_id", userId);
    return new Set<string>(error || !Array.isArray(data) ? [] : data.map(r => String(r.question_ref)));
  }
  const cancelled = { ok: false, status: 409, error: "exam_voided" } as const;
  if (!list.length) {
    const voids = await confirmedVoids();
    if (rows?.some(row => voids.has(row.id))) return cancelled;
    return { ok: false, status: 422, error: "Bu denemede puanlanabilecek soru kalmadı." };
  }
  const gradeables: GradeableQuestion[] = list.map((row) => {
    const type = (row.question_type as MockQuestionType) || "mcq";
    const correctAnswers = Array.isArray(row.correct_answers)
      ? (row.correct_answers as string[])
      : [];
    const rubric = Array.isArray(row.rubric) ? (row.rubric as MockRubricItem[]) : [];
    return {
      id: row.id as string,
      type,
      correctAnswers,
      correctAnswer: (row.correct_answer as string) ?? null,
      points: Number(row.points ?? 1),
      explanation: (row.explanation as string) ?? null,
      topicId: (row.topic_id as string) ?? null,
      topicLabel: (row.topic_label as string) ?? null,
      rubric: type === "short_answer" || type === "open"
        ? scopedRubric(String(row.question_text ?? ""), rubric) : rubric,
      modelAnswer: (row.model_answer as string) ?? null,
      // Açık çözümde ilk sayı genellikle veridir. 18/12 = 3/2 = 1,5 için beklenen sonuç 18 olamaz.
      numericExpected: type === "short_answer" || type === "open"
        ? openExpected(row.model_answer ?? row.correct_answer)
        : extractNum(row.model_answer ?? row.correct_answer),
      numericUnit: extractUnit(String(row.model_answer ?? row.correct_answer ?? "")),
      numericTolerance: null,
    };
  });

  // Store exactly the answers being graded, including blank for an invalid multi-selection.
  let answers = Object.fromEntries(
    gradeables
      .filter((q) => Object.hasOwn(input.answers, q.id))
      .map((q) => [q.id, normalizeSubmittedAnswer(input.answers[q.id], q.type)] as const),
  );
  const answerTextOf = (q: GradeableQuestion) => {
    const raw = answers[q.id] ?? "";
    return Array.isArray(raw) ? raw.join(" ") : String(raw ?? "");
  };
  const rubricOf = (q: GradeableQuestion) => (q.rubric?.length ? q.rubric : [{ criterion: "Ana nokta", points: q.points }]);
  const openQuestions = gradeables.filter((q) => {
    if (q.type !== "short_answer" && q.type !== "open") return false;
    const answer = answerTextOf(q).trim();
    if (!answer) return false;
    // Yanıt vermemek puan kazandırmaz. Tam ifade bir dil sorusunun doğru karşılığı olabilir.
    if (!isUnansweredStep(answer)) return true;
    const phrase = answer.toLocaleLowerCase("tr").replace(/[\s.,!?…:;]+/gu, " ").trim();
    return [q.modelAnswer, q.correctAnswer, ...q.correctAnswers, ...rubricOf(q).map(r => r.criterion)]
      .some(text => typeof text === "string" && text.toLocaleLowerCase("tr").includes(phrase));
  });
  const judged = await judgeOpenAnswers(
    service,
    userId,
    openQuestions.map((q) => ({
      question: list.find((row) => row.id === q.id)?.question_text as string,
      criteria: rubricOf(q).map((row) => row.criterion),
      modelAnswer: q.modelAnswer ?? "",
      answer: answerTextOf(q),
    })),
  );
  // Tek sözcük veya sayının eşleşmesi bütün ölçütleri kanıtlayamaz.
  // claim ile dondurulan yanıtları sakla, hatalı bir puanı kesinleştirme.
  if (openQuestions.some((_, index) => !judged.has(index))) {
    return { ok: false, status: 503, error: "Yanıtların kayıtlı. Yazılı değerlendirme tamamlanamadı. Yeniden dene." };
  }
  const judgementFor = new Map(openQuestions.map((q, index) => [q.id, judged.get(index)]));

  let items: MockGradeItem[] = gradeables.map((q) => {
    const raw = answers[q.id] ?? "";
    if (q.type === "short_answer" || q.type === "open") {
      const answerText = Array.isArray(raw) ? raw.join(" ") : String(raw ?? "");
      const rubric = rubricOf(q);
      const judgement = judgementFor.get(q.id);
      // Ara işlem satırları (5 Kasım 2026): kod hesabı, işareti ve birimi; model kavramı ve eksik adımı söyler.
      // Kâğıttan okunan ve uygulamada yazılan cevap aynı yoldan geçer (satır sonlarıyla).
      const codeSteps = answerText.trim() ? analyzeWorkSteps(answerText) : [];
      if (judgement) {
        // Yapay zekâ notu: karşılanan ölçütün alıntısı cevapta birebir yoksa sayılmaz.
        const graded = gradeRubricAnswer(answerText, rubric, judgement.quotes);
        const steps = mergeStepVerdicts(codeSteps, judgement.steps ?? []);
        const tuned = adjustScoredAnswer({
          answer: answerText,
          expected: q.numericExpected ?? null,
          tolerance: q.numericTolerance,
          maxPoints: graded.max,
          modelAnswer: q.modelAnswer,
          criteria: rubric.map((row) => row.criterion),
          earned: graded.invalid ? 0 : graded.earned,
          conceptErrors: judgement.contradicted.length,
          steps,
        });
        const verdict: MockGradeItem["verdict"] =
          tuned.earned <= 0 ? "yanlis" : tuned.earned >= graded.max ? "dogru" : "kismen";
        // Tam puan kuralı çalıştıysa "eksik" ölçüt kalmaz: kısa çözümün ölçütleri karşılanmış sayılır.
        const full = tuned.earned >= graded.max && tuned.step === SHORT_SOLUTION_FULL_CREDIT;
        const metCriteria = new Set(full ? [...graded.met, ...graded.missed] : graded.met);
        const contradicted = new Set(judgement.contradicted);
        return {
          questionId: q.id,
          userAnswer: answerText,
          isCorrect: verdict === "dogru",
          pointsEarned: tuned.earned,
          pointsMax: graded.max,
          verdict,
          explanation: q.explanation ?? "",
          feedback: {
            met: full ? [...graded.met, ...graded.missed] : graded.met,
            missed: full ? [] : graded.missed,
            invalid: false,
            quotes: judgement.quotes,
            contradicted: judgement.contradicted,
            ...workStepFeedback(steps, tuned.step),
            // Kırmızı Kalemli Hoca (Faz 7): aynı karardan, ek model çağrısı yok (`red-pen.ts`).
            ...deriveRedPen({
              maxPoints: graded.max,
              awarded: tuned.earned,
              criteria: rubric.map((row) => ({
                criterion: row.criterion,
                points: Number(row.points) || 0,
                met: metCriteria.has(row.criterion),
                contradicted: contradicted.has(row.criterion),
              })),
              steps,
              scoreNote: tuned.step,
            }),
          },
          topicId: q.topicId ?? null,
          topicLabel: q.topicLabel?.trim() || "Konu",
        };
      }
      // Boş sorunun cevabı yok. Dolu cevaplar yukarıda hakem kontrolünden geçti.
      const graded = gradeRubricAnswer(answerText, rubric, []);
      return {
        questionId: q.id,
        userAnswer: answerText,
        isCorrect: false,
        pointsEarned: 0,
        pointsMax: graded.max,
        verdict: "bos",
        explanation: q.explanation ?? "",
        feedback: {
          met: [],
          missed: graded.missed,
          invalid: graded.invalid,
          quotes: [],
          ...deriveRedPen({
            maxPoints: graded.max,
            awarded: 0,
            criteria: rubric.map((row) => ({ criterion: row.criterion, points: Number(row.points) || 0, met: false })),
            steps: [],
            blank: true,
          }),
        },
        topicId: q.topicId ?? null,
        topicLabel: q.topicLabel?.trim() || "Konu",
      };
    }
    return gradeDeterministicItem(q, raw);
  });

  const heavy = new Set<string>();
  const bp = exam.blueprint as { allocation?: Array<{ topicLabel: string; examHeavy?: boolean }> } | null;
  for (const row of bp?.allocation ?? []) {
    if (row.examHeavy) heavy.add(row.topicLabel);
  }

  // Öğretici çalışma kendi notunu ve inceleme kaydını alır. Yalnız sunucunun
  // sakladığı süre belirleyicidir, istemcinin gönderdiği bir kip kullanılmaz.
  const practiceOnly = isUntimed(exam.duration_minutes);
  const token = input.submission.token;
  const commit = async () => {
    const validIds = new Set(list.map((row) => String(row.id)));
    const scored = scoreFromItems(items);
    const topicReport = buildTopicReport(items, heavy);
    // Yalnız gerçek şıklardan oluşan ve teslimdeki seçime ulaşan yollar tutulur.
    // Puanlama ve tereddüt işareti bu bilgiden bağımsızdır.
    const choiceHistory = Object.fromEntries(list.flatMap(q => {
      if (typeof q.id !== "string") return [];
      const path = input.choiceHistory?.[q.id];
      const options = Array.isArray(q.options) ? q.options : q.question_type === "true_false" ? ["Doğru", "Yanlış"] : [];
      return path?.length && path.every(n => Number.isInteger(n) && n >= 0 && n < options.length) &&
        options[path[path.length - 1]] === answers[q.id] ? [[q.id, path]] : [];
    }));
    const analysis = JSON.stringify({
      ...(Object.keys(choiceHistory).length ? { choiceHistory } : {}),
      ...(practiceOnly ? { practiceOnly: true } : {}),
      summary: polishSummary(scored.scorePct),
      uncertainIds: input.uncertainIds?.filter(id => validIds.has(id) && input.flaggedIds?.includes(id)),
      weakTopics: topicReport.filter((r) => r.percent < 70).map((r) => r.topicLabel).slice(0, 8),
      nextSteps: [],
      topicReport,
    });

    const { data: attemptId, error: attemptError } = await service.rpc("commit_exam_submission", {
      p_user: userId, p_exam: examId, p_token: token,
      p_attempt: {
        exam_id: examId,
        user_id: userId,
        score: scored.scorePct,
        analysis,
        completed_at: new Date(submittedAt).toISOString(),
        // Gerçek çözüm süresi (28 Ekim 2026): sonuç ekranı dakikaya yuvarlanmış farkı gösteriyordu.
        duration_seconds: recordedElapsedSeconds({
          startedAt: exam.started_at as string | null,
          submittedAt,
          clientSeconds: input.elapsedSeconds ?? null,
        }),
        answers,
        topic_report: topicReport,
        flagged_ids: input.flaggedIds?.filter((id) => validIds.has(id)) ?? null,
      },
      p_reviews: items.map((item) => ({
        question_id: item.questionId,
        user_answer: Array.isArray(item.userAnswer)
          ? item.userAnswer.join("|")
          : String(item.userAnswer ?? ""),
        is_correct: item.isCorrect,
        explanation: item.explanation,
        points_earned: item.pointsEarned,
        points_max: item.pointsMax,
        verdict: item.verdict,
        feedback: item.feedback,
      })),
    });
    return { attemptId, attemptError, scored, topicReport };
  };
  let receipt = await commit();
  // P0440 tüm yazımı geri alır. Yalnız kesin iptalleri çıkar. Her turda
  // en az bir soru eksilir, yanıtlar tekrar değerlendirilmez, aynı kilit kullanılır.
  while (receipt.attemptError?.code === "P0440") {
    const voids = await confirmedVoids();
    const current = list.filter(row => !voids.has(String(row.id)));
    if (current.length === list.length) break;
    if (!current.length) return cancelled;
    list = current;
    items = items.filter(item => !voids.has(item.questionId));
    answers = Object.fromEntries(Object.entries(answers).filter(([id]) => !voids.has(id)));
    receipt = await commit();
  }
  const { attemptId, attemptError, scored, topicReport } = receipt;
  if (attemptError || !attemptId) {
    return { ok: false, status: 503, error: "grade_failed" };
  }
  const attempt = { id: String(attemptId) };

  if (!practiceOnly) {
    // Havuz sorusu (3 Kasım 2026): cevap kazanım üzerinden Hakimiyet Haritası'na. Düşerse not yine döner.
    await recordExamPoolAnswers(service, {
      userId,
      prepId: typeof exam.exam_prep_id === "string" ? exam.exam_prep_id : null,
      since: String(exam.created_at ?? new Date(submittedAt).toISOString()),
      list,
      items,
    });

    // Havuz dışı sorular (3 Kasım 2026): konu → resmî ünite → kazanım; outcome_mastery'ye (item_responses'a değil).
    // Yanlışlar hazırlığın "Bilgi eksikleri" listesine de düşer.
    await recordExamNonPoolEvidence(service, {
      userId,
      prepId: typeof exam.exam_prep_id === "string" ? exam.exam_prep_id : null,
      list,
      items,
    });
  }

  const mistakesSaved = await recordMistakes(
    service,
    userId,
    items
      .filter((item) => item.verdict !== "dogru" && item.verdict !== "bos")
      .map((item) => {
        const q = list.find((row) => row.id === item.questionId);
        return {
          source: "deneme" as const,
          sourceQuestionId: item.questionId,
          topicLabel: item.topicLabel,
          questionText: String(q?.question_text ?? ""),
          options: Array.isArray(q?.options) ? (q.options as string[]) : null,
          correctAnswer: Array.isArray(q?.correct_answers)
            ? (q.correct_answers as string[]).join(" | ")
            : String(q?.correct_answer ?? ""),
          wrongAnswer: Array.isArray(item.userAnswer)
            ? item.userAnswer.join(" | ")
            : String(item.userAnswer || ""),
          explanation: item.explanation,
        };
      }),
  );
  // Faz 2 (madde 3): defter yazımı notu bekletmez ama düşerse sessiz kalmaz.
  if (!mistakesSaved.ok) {
    console.error("grade_exam_mistakes_failed", { examId, savedCount: mistakesSaved.savedCount, error: mistakesSaved.error });
  }

  if (!practiceOnly) {
    const weakOnly = topicReport.filter((r) => r.percent < 70);
    if (weakOnly.length) {
      await service.from("weak_topics").insert(
        weakOnly.slice(0, 10).map((row) => ({
          user_id: userId,
          topic_label: row.topicLabel,
          severity: (100 - row.percent) / 100,
          source: "practice_exam",
        })),
      );
    }

    // Hazırlığın yolu (20 Ekim 2026): düğüm biter, sıradaki açılır, puan hazırlık tahminine girer.
    // Takvim yeniden kurulmadan ÖNCE: bitmiş düğüm kurulumda korunur. Düşerse not yine döner.
    try {
      await writeBackMockToPrep(service, {
        userId,
        prepId: typeof exam.exam_prep_id === "string" ? exam.exam_prep_id : null,
        scope: typeof exam.scope === "string" ? exam.scope : null,
        practiceExamId: examId,
        practiceAttemptId: attempt.id as string,
        scorePct: scored.scorePct,
        items,
      });
    } catch (error) {
      console.error("mock_prep_writeback_failed", {
        cause: error instanceof Error ? error.message.slice(0, 160) : "unknown",
      });
    }
  }

  try {
    await recordUserActivity(service, userId, "practice_exam");
    await maybeRescheduleMissedDays(service, userId, {
      force: true,
      reason: "exam_graded",
    });
  } catch (error) {
    // Etkinlik ve yeniden planlama notu geri almaz; hata yutulmaz, günlüğe iner (6 Kasım 2026).
    logNodeFailure("mock_exam_activity_reschedule_failed", { examId }, error);
  }

  // Öğrenme hafızası (5 Kasım 2026): deneme de defter ve yanılgı kaydı üretir; özet yanıttan sonra yenilenir.
  afterResponse(() => refreshStudentMemory(service, userId));
  // Tek hazırlık puanı (Aşama 6, gölge mod): deneme konu kanıtı ve yanılgı yazar; bayrak açıkken puanlar yenilenir.
  if (!practiceOnly && typeof exam.exam_prep_id === "string") {
    const gradedPrepId = exam.exam_prep_id;
    afterResponse(async () => {
      if (await isFeatureEnabled(service, PREP_ENGINE_STATE_FLAG, userId)) {
        await recomputePrepTopicStates(service, { userId, prepId: gradedPrepId });
      }
      // Sıradaki adım kararı (Aşama 7, gölge mod).
      if (await isFeatureEnabled(service, PREP_ENGINE_DECIDE_FLAG, userId)) {
        await recordNextDecision(service, { userId, prepId: gradedPrepId, lastTestUnitId: null, trigger: "mock" });
      }
    });
  }
  // İlerleme önbelleği (1 Aralık 2026): denemenin hazırlığı, liste ve /ilerleme yeniden doğrulanır; asla atmaz.
  revalidatePrepProgress(typeof exam.exam_prep_id === "string" ? exam.exam_prep_id : null);

  return {
    ok: true,
    attemptId: attempt.id as string,
    score: scored.scorePct,
    correct: scored.correct,
    partial: scored.partial,
    wrong: scored.wrong,
    blank: scored.blank,
    topicReport,
    analysis: polishSummary(scored.scorePct),
  };
}

function polishSummary(score: number): string {
  if (score >= 80) return "Deneme sonucun güçlü; zayıf konuları pekiştirmen yeterli.";
  if (score >= 50) return "Temel konular duruyor; düşük yüzdeli konulara dön.";
  return "Önce düşük yüzdeli konuların dersini tekrarla, sonra yeni deneme çöz.";
}

function openExpected(raw: unknown): number | null {
  const reference = String(raw ?? "");
  return modelResult(reference) ?? leadingValue(normalizeNumberText(reference)) ?? extractNum(reference);
}

function extractNum(raw: unknown): number | null {
  if (raw == null) return null;
  const m = String(raw).replace(/,/g, ".").match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

function extractUnit(text: string): string | null {
  const m = text.match(/\d+(?:[.,]\d+)?\s*([a-zA-ZğüşıöçĞÜŞİÖÇ/%°]+)/);
  return m?.[1] ?? null;
}

/** Eksik değerlendirmede teslim korunur. Yeniden denemede aynı yanıtlar kullanılır. */
async function judgeOpenAnswers(
  service: SupabaseClient,
  userId: string,
  items: OpenGradeItem[],
): Promise<Map<number, OpenJudgement>> {
  if (!items.length || !env.OPENAI_API_KEY) return new Map();
  const model = contentModel();
  try {
    const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: 60_000, maxRetries: 1 });
    const response = await openai.chat.completions.create({
      model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: OPEN_GRADE_SYSTEM },
        { role: "user", content: openGradeUserPrompt(items) },
      ],
    });
    await recordUsage(service, {
      userId,
      actionCode: "PRACTICE_EXAM_GRADE",
      model,
      tokensIn: response.usage?.prompt_tokens ?? 0,
      tokensOut: response.usage?.completion_tokens ?? 0,
    }).catch(onNodeFailure("mock_exam_usage_record_failed", { site: "open_grade" }));
    return parseOpenGrade(parseModelJson(response.choices[0]?.message?.content ?? ""), items, true);
  } catch (error) {
    console.error("exam_open_grade_failed", {
      count: items.length,
      cause: error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 200) : "unknown",
    });
    return new Map();
  }
}

/** Havuzdan seçilmiş sorular (`pool_item_id`): çoktan seçmeli cevap şık metniyle Hakimiyet Haritası'na yazılır. */
export async function recordExamPoolAnswers(
  service: SupabaseClient,
  input: {
    userId: string;
    prepId: string | null;
    since: string;
    list: Array<Record<string, unknown>>;
    items: Pick<MockGradeItem, "questionId" | "userAnswer" | "isCorrect">[];
  },
): Promise<number> {
  const poolOf = new Map(
    input.list
      .filter((row) => typeof row.pool_item_id === "string" && row.pool_item_id)
      .map((row) => [row.id as string, row.pool_item_id as string]),
  );
  if (!poolOf.size) return 0;
  const answers = input.items
    .filter((item) => poolOf.has(item.questionId))
    .map((item) => ({
      poolItemId: poolOf.get(item.questionId)!,
      chosenText: Array.isArray(item.userAnswer) ? (item.userAnswer[0] ?? null) : String(item.userAnswer ?? ""),
      correct: item.isCorrect,
    }));
  try {
    const written = await recordPoolAnswers(service, { userId: input.userId, prepId: input.prepId, since: input.since, answers });
    console.info("mock_pool_mastery", { questions: poolOf.size, written });
    return written;
  } catch (error) {
    console.error("mock_pool_mastery_failed", { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
    return 0;
  }
}

/** Havuz dışı soruların cevabı Hakimiyet Haritası'na; yanlışlar Bilgi eksikleri'ne. Hata notlamayı düşürmez. */
export async function recordExamNonPoolEvidence(
  service: SupabaseClient,
  input: {
    userId: string;
    prepId: string | null;
    list: Array<Record<string, unknown>>;
    items: Pick<MockGradeItem, "questionId" | "userAnswer" | "isCorrect" | "verdict">[];
  },
): Promise<{ mastery: number; gaps: number }> {
  if (!input.prepId) return { mastery: 0, gaps: 0 };
  try {
    const { data: prep } = await service
      .from("exam_preps")
      .select("learning_preferences")
      .eq("id", input.prepId)
      .eq("user_id", input.userId)
      .maybeSingle();
    const byId = new Map(input.list.map((row) => [String(row.id), row]));
    const graded = input.items.filter((item) => {
      const row = byId.get(item.questionId);
      return row && !row.pool_item_id && item.verdict !== "bos";
    });
    const mastery = prep
      ? await recordAnswerEvidence(service, {
          userId: input.userId,
          prepId: input.prepId,
          prefs: prep.learning_preferences,
          source: "deneme",
          answers: graded.map((item) => {
            const row = byId.get(item.questionId)!;
            return {
              questionKey: `exam:${item.questionId}`,
              topicLabel: typeof row.topic_label === "string" ? row.topic_label : null,
              questionText: String(row.question_text ?? ""),
              correct: item.isCorrect,
            };
          }),
        })
      : 0;
    const wrong = input.items.filter((item) => !item.isCorrect && item.verdict !== "bos");
    await rememberMisconceptions(
      service,
      wrong.map((item) => {
        const row = byId.get(item.questionId);
        const correct = Array.isArray(row?.correct_answers)
          ? (row.correct_answers as string[]).join(" | ")
          : String(row?.correct_answer ?? row?.model_answer ?? "");
        return {
          user_id: input.userId,
          exam_prep_id: input.prepId,
          topic_label: typeof row?.topic_label === "string" ? row.topic_label : null,
          claim: String(row?.question_text ?? "").slice(0, 160) || "Deneme sorusu",
          corrected: correct.slice(0, 300) || null,
          wrong_type: "mock_exam_miss",
          source_kind: "deneme",
          question_preview: String(row?.question_text ?? "").slice(0, 200) || null,
        };
      }),
    );
    console.info("mock_non_pool_mastery", { graded: graded.length, mastery, gaps: wrong.length });
    return { mastery, gaps: wrong.length };
  } catch (error) {
    console.error("mock_non_pool_mastery_failed", { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
    return { mastery: 0, gaps: 0 };
  }
}
