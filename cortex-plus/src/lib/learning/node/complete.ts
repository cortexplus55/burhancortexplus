/**
 * `action: "complete"`: notlandırma, yol uyarlaması, tamamlama RPC'si, yanılgı, öğrenme izi, Yanlışlar Defteri,
 * günü gelen tekrar, yazılı deneme incelemesi ve yıldız. Sözlü hakem yanıttan sonra (`gradingAsync`).
 */
import { applyAnswerLocks } from "@/lib/learning/answer-lock";
import "server-only";
import { deferredReviewRef } from "@/lib/learning/mock-exam/deferred-review";

import { meaningEnabled, withVerifiedMeanings } from "./meaning";
import { readLessonV2 } from "@/lib/learning/lesson-v3";
import { NextResponse } from "next/server";
import { awardStars } from "@/lib/stars/award";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { NEXT_STEP_PREFETCH_FLAG } from "@/lib/learning/next-step-prefetch-core";
import { queueNextStepPrefetch } from "@/lib/learning/next-step-prefetch";
import { PREP_SPINE_SHADOW_FLAG } from "@/lib/learning/spine/spine";
import { PREP_ENGINE_STATE_FLAG } from "@/lib/learning/topic-state";
import { recomputePrepTopicStates } from "@/lib/learning/topic-state-store";
import { PREP_ENGINE_DECIDE_FLAG } from "@/lib/learning/decide-next";
import { DECISION_TEST_KINDS, recordNextDecision } from "@/lib/learning/decide-next-store";
import { recordStationMemory, STATION_KINDS } from "@/lib/learning/spine/teaching-memory";
import { prepStarRef, prepStars } from "@/lib/stars/rules";
import { istanbulDay } from "@/lib/istanbul-day";
import { errorResponse } from "@/lib/api/guards";
import { isPremiumUser } from "@/lib/ai/generate";
import { pickPracticeNodeId, practiceHref } from "@/lib/learning/study-tools";
import { loadLevelHint } from "@/lib/learning/prep-level";
import { contentSpansTopics, contentTestedTopic } from "@/lib/learning/topic-identity";
import { gradeOralExam, oralAttemptScore, type OralExamReport, type OralQuestionDraft } from "@/lib/learning/oral-exam";
import { cardsAsShown, extractMisconceptions, freezeShownCards } from "@/lib/learning/teaching-standards";
import { prepLanguage } from "@/lib/learning/teacher-brain";
import { recordLearningTrackingAfterComplete, stripAnswerMeta } from "@/lib/learning/learning-tracking-persist";
import { recordNodeCardReviews } from "@/lib/learning/node-card-reviews";
import { recordMistakes } from "@/lib/learning/mistake-notebook";
import { scheduleReviewsAfterComplete } from "@/lib/learning/review-items-store";
import { recordUserActivity } from "@/lib/streak/record-activity";
import { mergeAnswersForScoring } from "@/lib/learning/attempt-lifecycle";
import { adaptPathAfterResult } from "@/lib/learning/adaptive-path";
import { upsertGenerationJob } from "@/lib/learning/attempt-lifecycle-persist";
import {
  awaitLoggedWrite,
  deferTask,
  logNodeFailure,
  onNodeFailure,
  readWalletBalance,
  scheduleAfter,
  TEACHER_CARD_KINDS,
} from "@/lib/learning/node/shared";
import { reviewSourceBlock, writtenReviewForPayload } from "@/lib/learning/node/written-review";
import { gradeOralSemantics, oralCorpus, oralHasAnswerText, oralNeedsJudge, oralReviewFromPayload } from "@/lib/learning/node/oral";
import { rememberMisconceptions, unseenLessonReviews } from "@/lib/learning/node/misconceptions";
import { claimCompletion, completedAttemptBody, releaseCompletionClaim, storeCompletionResult, type CompletionOutcome } from "@/lib/learning/node/completion";
import { loadPrepTopicIndex, sameTopicAsNode, testedTopicRow } from "@/lib/learning/node/topics";
import { mistakeDraftsFromAttempt, nonPoolQuizAnswers, poolQuizAnswers, scoreAttempt } from "@/lib/learning/node/score";
import { SCORE_MEASURED_KEY, UNMEASURED_STORED } from "@/lib/learning/measured-score";
import { recordAnswerEvidence } from "@/lib/mastery-map/exam-evidence";
import { recordPoolAnswers } from "@/lib/content-pool/record-answers";
import { refreshStudentMemory } from "@/lib/learning/student-memory";
import { rewardCloneReferral } from "@/lib/learning/viral-clone-reward";
import { notifyBlindSpots, notifyTopicLearned } from "@/lib/notifications/events";
import { revalidatePrepProgress } from "@/lib/learning/progress-revalidate";
import type { NodeContext } from "./context";
import { blockedInputResponse, screenStudentInput } from "@/lib/ai/student-input-guard";
import { awardReferralLesson } from "@/lib/credits/referral-v2";
import { rewardGatesActive } from "@/lib/abuse/reward-gate";
import { requestDeviceHash } from "@/lib/abuse/device-id";

export async function completeAction(context: NodeContext): Promise<NextResponse> {
  const { userId, service, parsed, prepId, nodeId, teachingV2, prep, node, sessionMeta, topic, kind, topicLabel, lessonReviewCards } = context;
  // Bu tekrar için kalıcı cevap kanıtı yok. Eski sekmelerden gelen bitir
  // çağrıları dahil, yolu tamamlama, yıldız ve başarı hesaplarına girmez.
  if (deferredReviewRef(kind, node.session_meta)) return errorResponse(409, "review_only");
  const attempts = service.from("exam_prep_node_attempts");
  const columns = kind === "lesson" && meaningEnabled(userId)
    ? attempts.select("id, payload, total, score, status, answers, generation_id, client_request_id, complete_request_id, content_version, updated_at, answer_meta")
    : attempts.select("id, payload, total, score, status, answers, generation_id, client_request_id, complete_request_id, content_version, updated_at");
  let attemptQuery = columns
    .eq("node_id", nodeId)
    .eq("user_id", userId)
    .eq("exam_prep_id", prepId);
  // Explicit attempt IDs prevent another tab's newer attempt being graded.
  attemptQuery = parsed.data.attemptId
    ? attemptQuery.eq("id", parsed.data.attemptId)
    : attemptQuery.eq("status", "active");
  const { data: attempt, error: attemptError } = await attemptQuery
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (attemptError) return errorResponse(503, "attempt_lookup_failed");
  if (!attempt) return errorResponse(409, "active_attempt_required");
  if (kind === "focused" && attempt.payload?.type === "practice_empty" && attempt.payload.mockReview) {
    return errorResponse(409, "review_only");
  }
  // Sıradaki adım (Merkezi Kredi, 3 Aralık 2026: paket kilidi yok, Plus adımı atlanmaz; göç 20261203130000).
  const nextAfter = async () =>
    service
      .from("exam_prep_nodes")
      .select("id")
      .eq("exam_prep_id", prepId)
      .gt("sort_order", node.sort_order)
      .order("sort_order")
      .limit(1)
      .maybeSingle();

  // Stale complete from an older generation must not overwrite a newer attempt.
  if (
    teachingV2 &&
    parsed.data.generationId &&
    attempt.generation_id &&
    parsed.data.generationId !== attempt.generation_id
  ) {
    return errorResponse(409, "stale_generation");
  }

  // Aynı istek ya da bitmiş kayıt → saklı sonuç (yeniden notlandırma yok). Eskiden aynı gövdeli iki dal vardı.
  if (teachingV2 && attempt.status === "completed") {
    return NextResponse.json(
      await completedAttemptBody(service, { userId, prepId, nodeId, attempt, topicLabel, nextAfter }),
    );
  }

  const submittedAnswers = teachingV2
    ? mergeAnswersForScoring(
        (attempt.answers as Record<string, unknown> | null) ?? {},
        applyAnswerLocks((attempt.answers as Record<string, unknown> | null) ?? {}, parsed.data.answers ?? {}),
      )
    : (parsed.data.answers ?? {});

  const meta = (attempt as { answer_meta?: unknown }).answer_meta;
  const mergedAnswers = kind === "lesson"
    ? withVerifiedMeanings(
        submittedAnswers, meta ? readLessonV2((attempt.payload as { lesson?: unknown } | null)?.lesson) : null,
        { userId, attemptId: attempt.id, generationId: attempt.generation_id ?? null }, meta,
      )
    : submittedAnswers;
  const answersForClaim = teachingV2 ? stripAnswerMeta(mergedAnswers) : mergedAnswers;

  /**
   * Notlandırma ve ardından gelen bütün yazımlar (30 Ekim 2026, Paket I). Sözlüde hakem çağrısı
   * dakikalar sürebiliyordu ve istemci bu süre boyunca "Gönderiliyor…"da bekliyordu; artık sözlü
   * yanıttan sonra (`after`) notlanır, istemci sonucu `resume` ile yoklar. Öbür türler aynı
   * kapanışı yanıt içinde koşar (hesap ucuz).
   */
  const runCompletion = async (background: boolean): Promise<CompletionOutcome> => {
    // Kartlar öğrencinin gördüğü listeyle notlanır (`cardsAsShown`, 30 Ekim 2026): oturum "8/10", sonuç "6/8" demesin.
    let shownPayload = cardsAsShown((attempt.payload ?? {}) as Record<string, unknown>, lessonReviewCards);
    // Bitişin konusu içeriğin sorduğu konudur (30 Ekim 2026, `topic-identity.ts`): öğrenci düğümün konusu dışında bir
    // konu seçtiyse (sözlü konu seçici, `?konu=`) içerik o konunun adını taşır. Önerilen pratik, yol uyarlaması, tekrar
    // ve Yanlışlar Defteri de o konuya gider; kayıt açılan düğümde kalır. Birden çok konuyu kapsayan içerikte konu yok.
    const spansTopics = contentSpansTopics(shownPayload);
    // Serbest tekrar (29 Kasım 2026, canlı denetim): kayıtlı içeriğin yeniden çözümü (`reviewed`) başarıyı yalnız
    // yükseltebilir. Yol değişmez, yeni yanılgı açılmaz, kanıta yalnız doğru cevaplar yazılır; yanlışlar Yanlışlar
    // Defteri'ne ve günü gelen tekrara yine düşer.
    const restudy = (attempt.payload as { reviewed?: unknown } | null)?.reviewed === true;
    const topicIndex = await loadPrepTopicIndex(service, prepId);
    const tested = spansTopics ? null : testedTopicRow(topicIndex, shownPayload, topic);
    const doneTopicLabel = spansTopics ? null : (tested?.label ?? contentTestedTopic(shownPayload) ?? topicLabel);
    const canonicalTopicLabel = (label: string | null | undefined): string | null =>
      label ? (topicIndex.rowFor(label)?.label ?? label) : null;
    let scored = scoreAttempt(kind, shownPayload, mergedAnswers, teachingV2);
    let oralExtras: OralExamReport | null = null;
    if (kind === "oral" && attempt?.payload && attempt.status !== "completed") {
      const questions = ((attempt.payload as { questions?: OralQuestionDraft[] }).questions ?? []);
      const hasRubric = questions.some((question) => (question.expectedPoints ?? []).length > 0);
      if (hasRubric) {
        const source = await reviewSourceBlock(service, userId, prepId, nodeId);
        const grounding = await oralCorpus(service, userId, prepId, questions, doneTopicLabel ?? topicLabel);
        const sourceBlob = [source, grounding.corpus].filter((part) => part.trim()).join("\n\n");
        const premiumNow = await isPremiumUser(service, userId);
        // Tek hakem (29 Ekim 2026): soru bağlamsız olgu denetimi kalktı. Hakem düşerse bir kez daha
        // istenir; yine düşerse kelime örtüşmesi yedeği (APPROX notu) çalışır.
        const judgeInput = {
          service,
          userId,
          isPremium: premiumNow,
          questions,
          answers: mergedAnswers,
        };
        // Boş cevapta hakem çağrılmaz (ücret ve bekleme yok): kelime örtüşmesi notu 0 verir.
        const semantics = oralHasAnswerText(questions, mergedAnswers)
          ? ((await gradeOralSemantics(judgeInput)) ?? (await gradeOralSemantics(judgeInput)))
          : null;
        const report = gradeOralExam(questions, mergedAnswers, sourceBlob, grounding.passages, semantics);
        const { data: practiceNodes } = await service
          .from("exam_prep_nodes")
          .select("id, kind, sort_order, session_meta")
          .eq("exam_prep_id", prepId);
        // Bitirme isteği kapsamı taşımaz: kapsam kayıtlı içerikten (`scope`), konu sorulan konudan (kimlikle).
        const practiceTopic = spansTopics
          ? null
          : tested
            ? { id: tested.id, documentTopicNodeId: tested.documentTopicNodeId, label: tested.label }
            : topicLabel;
        const practiceId = pickPracticeNodeId(
          (practiceNodes ?? []).map((row) => ({
            id: row.id as string,
            kind: row.kind as string,
            sortOrder: (row.sort_order as number) ?? 0,
            status: "ready",
            sessionMeta:
              row.session_meta && typeof row.session_meta === "object"
                ? (row.session_meta as { topicId?: string; topicTitle?: string })
                : null,
          })),
          practiceTopic,
        );
        // Önerilen pratik adımı sırada değilse açılır: öneriyi uygulama veriyor (yol sırayla açılır).
        if (practiceId) {
          await service.from("exam_prep_nodes").update({ status: "ready" }).eq("id", practiceId).eq("status", "locked");
        }
        report.nextStep = {
          label: report.weaknesses.length ? "Eksik konuda pratik" : "Çalışma yoluna dön",
          href: practiceHref(prepId, practiceId),
        };
        scored = oralAttemptScore(report);
        oralExtras = report;
      }
    }
    // Çözülen soru 0 (1 Aralık 2026): puan ölçülmedi. Önceden `1/1` (dersin eski yolunda `N/N`) yazılıp "%100"
    // okunuyordu. Tamamlama fonksiyonu `p_total < 1`'i `invalid_score` ile reddettiği için kayda `0/1` gider ve
    // kayıt `scoreMeasured: false` taşır (`measured-score.ts`); yanıt `total: 0` döner, ekran "Soru çözülmedi" yazar.
    // Adım yine tamamlanır (okuma adımı gibi: kapsam artar, doğruluk değişmez).
    let measured = true;
    if (!(scored.total >= 1)) {
      measured = false;
      scored = { score: 0, total: 0, retried: 0 };
      shownPayload = { ...shownPayload, [SCORE_MEASURED_KEY]: false };
      await awaitLoggedWrite(
        "node_complete_unmeasured_mark_failed",
        { nodeId, attemptId: attempt.id },
        service.from("exam_prep_node_attempts").update({ payload: shownPayload }).eq("id", attempt.id),
      );
    }
    const stored = measured ? { score: scored.score, total: scored.total } : UNMEASURED_STORED;
    const answersForRpc = teachingV2 ? stripAnswerMeta(mergedAnswers) : mergedAnswers;

    // Sonuca göre yol (20 Ekim 2026): düşük sonuçta konunun odaklı pratiği araya girer, yüksekte
    // konunun kalan ek testleri kalkar. RPC'den önce: eklenen düğümü RPC sıradaki olarak açar.
    // Birden çok konuyu kapsayan içerik (sözlü "Tüm sınav" / çoklu seçim) tek konunun yolunu değiştirmez.
    const pathChange =
      attempt.status !== "completed" && !spansTopics && !restudy
        ? await adaptPathAfterResult(service, {
            prepId,
            node: {
              id: nodeId,
              kind,
              sortOrder: (node.sort_order as number) ?? 0,
              dayIndex: (node.day_index as number) ?? 1,
              sessionMeta:
                node.session_meta && typeof node.session_meta === "object" ? (node.session_meta as Record<string, unknown>) : null,
            },
            topicLabel: doneTopicLabel ?? topicLabel,
            // İçerik düğümün konusu dışında bir konuyu sorduysa yol o konuya göre değişir (kimlik düğüm biçiminde).
            testedTopic:
              tested && !sameTopicAsNode(node.session_meta, tested)
                ? { topicId: tested.documentTopicNodeId ?? tested.id, topicTitle: tested.label }
                : null,
            // Sözlüde kayıt yüzde (x/100); yol kararı soru sayısıyla (en az 3 öğe kuralı) verilir.
            score: oralExtras ? (oralExtras.pct / 100) * oralExtras.total : scored.score,
            total: oralExtras ? oralExtras.total : scored.total,
          }).catch(onNodeFailure("node_complete_path_change_failed", { nodeId }, null))
        : null;

    // Sözlü raporu kayıt "completed" olmadan önce yazılır: arka plan notlamada
    // istemci 3 sn'de bir yokluyor; tamamlama ile gradeMeta yazımı arasına düşen yoklama raporsuz "bitti" alıyordu
    // (sonuç "Tam doğru —/3", soru başına geri bildirim yok, inceleme yalnız ipucu). Aşağıdaki yazımlar aynı değer.
    if (oralExtras) {
      const base = (teachingV2 ? shownPayload : attempt.payload) as Record<string, unknown> | null;
      // Yazım düşerse tamamlama sürer (rapor aşağıda yeniden yazılır), ama hata günlüğe iner (6 Kasım 2026).
      await awaitLoggedWrite(
        "node_complete_grade_meta_failed",
        { nodeId, attemptId: attempt.id },
        service
          .from("exam_prep_node_attempts")
          .update({ payload: { ...(base ?? {}), gradeMeta: oralExtras } })
          .eq("id", attempt.id),
      );
    }
    const { data: completed, error: completeError } = await service.rpc("complete_exam_prep_node", {
      p_user_id: userId,
      p_prep_id: prepId,
      p_node_id: nodeId,
      p_attempt_id: attempt.id,
      p_score: stored.score,
      p_total: stored.total,
      p_answers: answersForRpc,
    });
    if (completeError || !completed) return { ok: false, code: "completion_failed" };
    // İlerleme önbelleği (1 Aralık 2026): hazırlık sayfası, liste ve /ilerleme yeniden doğrulanır; asla atmaz.
    revalidatePrepProgress(prepId);
    // Ölçümsüz bitişte kayıttaki `0/1` istemciye gitmez: yanıt `total: 0` (yüzde yok).
    const reported = measured ? { score: completed.score, total: completed.total } : { score: 0, total: 0 };
    if (teachingV2 && parsed.data.completeRequestId) {
      await service
        .from("exam_prep_node_attempts")
        .update({
          complete_request_id: parsed.data.completeRequestId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", attempt.id)
        .is("complete_request_id", null);
    }

    if (!teachingV2 && oralExtras) {
      const payloadForEvidence = {
        ...((attempt.payload as object) ?? {}),
        gradeMeta: oralExtras,
      };
      await service
        .from("exam_prep_node_attempts")
        .update({ payload: payloadForEvidence })
        .eq("id", attempt.id);
      const drafts = extractMisconceptions({
        kind,
        payload: payloadForEvidence,
        answers: answersForRpc,
        topicLabel,
        language: prepLanguage(prep.learning_preferences),
      }).filter((draft) => draft.sourceKind === "oral");
      if (drafts.length && !restudy) {
        await rememberMisconceptions(
          service,
          drafts.map((d) => ({
            user_id: userId,
            exam_prep_id: prepId,
            node_id: nodeId,
            attempt_id: attempt.id,
            topic_label: d.topicLabel,
            claim: d.claim,
            corrected: d.corrected,
            wrong_type: d.wrongType,
            source_kind: d.sourceKind,
            question_preview: d.questionPreview,
          })),
        );
        // Faz 6: yeni sınav tuzağı çanda (etkinlik başına bir bildirim, 0 maliyet).
        deferTask(
          () =>
            notifyBlindSpots(service, {
              userId,
              prepId,
              attemptId: attempt.id,
              count: drafts.length,
              topicLabel: topicLabel || null,
            }),
          background,
        );
      }
    }

    let nextHref = completed.nextId
      ? `/deneme-sinavlari/${prepId}/dugum/${completed.nextId}`
      : `/deneme-sinavlari/${prepId}`;
    let learningTracking: unknown = null;
    let readyLessonId: string | null = null;
    /** Sonuçtan sonra "+%X kazandın" kartı (19 Ekim 2026); kanıt üreten etkinliklerde dolu. */
    let topicGain: { label: string; before: number; after: number } | null = null;

    if (teachingV2) {
      let payloadForEvidence: unknown = shownPayload;
      if (oralExtras) {
        payloadForEvidence = {
          ...shownPayload,
          gradeMeta: oralExtras,
        };
        await service
          .from("exam_prep_node_attempts")
          .update({ payload: payloadForEvidence })
          .eq("id", attempt.id);
      } else if (shownPayload.type === "cards" && shownPayload !== attempt.payload) {
        // Dondurulmamış eski kart kaydı: notlanan liste kayda geçer; sonuç sayfası ve inceleme aynı kartları okur.
        payloadForEvidence = freezeShownCards(shownPayload, []);
        await awaitLoggedWrite(
          "node_complete_cards_freeze_failed",
          { nodeId, attemptId: attempt.id },
          service.from("exam_prep_node_attempts").update({ payload: payloadForEvidence }).eq("id", attempt.id),
        );
      }

      const drafts = extractMisconceptions({
        kind,
        payload: payloadForEvidence,
        answers: answersForRpc,
        topicLabel: doneTopicLabel ?? topicLabel,
        language: prepLanguage(prep.learning_preferences),
      });
      const fresh = restudy ? [] : await unseenLessonReviews(service, userId, prepId, drafts);
      if (fresh.length) {
        await rememberMisconceptions(
          service,
          fresh.map((d) => ({
            user_id: userId,
            exam_prep_id: prepId,
            node_id: nodeId,
            attempt_id: attempt.id,
            // Yanılgının konusu hazırlığın konu adıyla (tek eşleştirici); eşleşmeyen ad olduğu gibi kalır.
            topic_label: canonicalTopicLabel(d.topicLabel),
            claim: d.claim,
            corrected: d.corrected,
            wrong_type: d.wrongType,
            source_kind: d.sourceKind,
            question_preview: d.questionPreview,
          })),
        );
        // Faz 6: yeni sınav tuzağı çanda (etkinlik başına bir bildirim, 0 maliyet).
        deferTask(
          () =>
            notifyBlindSpots(service, {
              userId,
              prepId,
              attemptId: attempt.id,
              count: fresh.length,
              topicLabel: canonicalTopicLabel(doneTopicLabel ?? topicLabel) || null,
            }),
          background,
        );
      }

      // Faz 4: kart düğümünün öz bildirimleri SM-2 ile kart tekrar kaydına (hata günlüğe iner, tamamlama sürer).
      // İki kart türü de yazılır: canlıda destelerin çoğu "Kartlarla tekrar" (spaced) adımı; yalnız "flashcards"
      // yazılınca o destelerin değerlendirmeleri sessizce düşüyordu (20 Kasım 2026).
      if (TEACHER_CARD_KINDS.has(kind)) {
        await recordNodeCardReviews(service, {
          examDate: prep.exam_date,
          userId,
          prepId,
          topicLabel: doneTopicLabel ?? topicLabel,
          payload: payloadForEvidence,
          answers: mergedAnswers,
        });
      }

      try {
        const tracked = await recordLearningTrackingAfterComplete(service, {
          userId,
          prepId,
          nodeId,
          attemptId: attempt.id,
          kind,
          payload: payloadForEvidence,
          answers: mergedAnswers,
          topicLabel: doneTopicLabel ?? topicLabel,
          sessionObjective: sessionMeta?.objective ?? null,
          ...(prep.learning_preferences?.curriculum ? { learningPreferences: prep.learning_preferences } : {}),
          targetScore:
            typeof prep.target_score === "number" ? prep.target_score : null,
          restudy,
        });
        learningTracking = tracked.tracking;
        readyLessonId = tracked.readyLessonId;
        topicGain = tracked.topicGain;
        // Faz 6: konu "Öğrendin" rozetine ulaştıysa çanda (konu başına bir kez).
        const learnedLabel = tracked.topicGain?.badge === "learned" ? tracked.topicGain.label : null;
        if (learnedLabel) deferTask(() => notifyTopicLearned(service, { userId, prepId, topicLabel: learnedLabel }), background);
        // Sonuç sayfası "+%X" aşamasını kayıttan okur (29 Ekim 2026); kazanç yoksa kayda bir şey yazılmaz.
        if (tracked.topicGain) {
          await awaitLoggedWrite(
            "node_complete_topic_gain_failed",
            { nodeId, attemptId: attempt.id },
            service
              .from("exam_prep_node_attempts")
              .update({ payload: { ...((payloadForEvidence as object) ?? {}), topicGain: tracked.topicGain } })
              .eq("id", attempt.id),
          );
        }
        if (tracked.nextNodeId) {
          nextHref = `/deneme-sinavlari/${prepId}/dugum/${tracked.nextNodeId}`;
        }
      } catch (error) {
        // Tracking is additive; completion already succeeded. Hata yutulmaz, günlüğe iner (6 Kasım 2026).
        logNodeFailure("node_complete_tracking_failed", { nodeId }, error);
      }

      if (attempt.client_request_id || parsed.data.clientRequestId) {
        const reqId = attempt.client_request_id ?? parsed.data.clientRequestId!;
        if (attempt.generation_id) {
          await upsertGenerationJob(service, {
            userId,
            prepId,
            nodeId,
            attemptId: attempt.id,
            clientRequestId: reqId,
            generationId: attempt.generation_id,
            status: "completed",
          });
        }
      }
    }

    // Havuz konu testi (3 Kasım 2026): cevap kazanım üzerinden Hakimiyet Haritası'na (item_responses + outcome_mastery).
    if (attempt.status !== "completed" && (kind !== "final_check" || (measured && !restudy))) {
      const poolAnswers = poolQuizAnswers(shownPayload, mergedAnswers).filter((answer) => !restudy || answer.correct);
      if (poolAnswers.length) {
        await recordPoolAnswers(service, {
          userId,
          prepId,
          since: new Date(Date.now() - 12 * 3600_000).toISOString(),
          answers: poolAnswers,
        }).catch(onNodeFailure("node_complete_pool_answers_failed", { nodeId }, 0));
      }
      // Havuz dışı konu testi soruları: konu → resmî ünite → kazanım; yalnız outcome_mastery (karantina tablosu değil).
      const ownAnswers = spansTopics
        ? []
        : nonPoolQuizAnswers(shownPayload, mergedAnswers).filter((answer) => !restudy || answer.correct);
      if (ownAnswers.length) {
        await recordAnswerEvidence(service, {
          userId,
          prepId,
          prefs: prep.learning_preferences,
          source: "konu_testi",
          answers: ownAnswers.map((a) => ({
            questionKey: `node:${attempt.id as string}:${a.index}`,
            topicLabel: doneTopicLabel ?? topicLabel,
            questionText: a.text,
            correct: a.correct,
          })),
        }).catch(onNodeFailure("node_complete_answer_evidence_failed", { nodeId }, 0));
      }
    }

    // Quiz / TF yanlışlarını Yanlışlar Defteri'ne yaz; streak gerçek çalışmayla artsın.
    try {
      const drafts = mistakeDraftsFromAttempt(
        attempt.id as string,
        shownPayload,
        mergedAnswers,
        doneTopicLabel ?? topicLabel,
      );
      if (drafts.length) {
        // Faz 2 (madde 3): sonuç okunur; düşen yazım günlüğe iner (recordMistakes kendi adımını da yazar).
        const saved = await recordMistakes(service, userId, drafts);
        if (!saved.ok) logNodeFailure("node_complete_mistakes_failed", { nodeId, savedCount: saved.savedCount }, new Error(saved.error ?? "mistakes_failed"));
      }
      await recordUserActivity(service, userId, `exam_prep_${kind}`);
    } catch (error) {
      // Notebook / streak must not roll back a completed node. Hata yutulmaz, günlüğe iner (6 Kasım 2026).
      logNodeFailure("node_complete_notebook_streak_failed", { nodeId }, error);
    }

    // Günü gelen tekrar (20 Ekim 2026, ürün sahibinin kararı): kaçırılan soru ve dersin sınav noktası
    // 1-3-7-14 gün sonra hazırlık sayfasında yeniden sorulur. Kayıt kopyadır, model çağrısı yok; yol,
    // önceden yazım ve tamamlama RPC'si değişmez. Anahtar (spaced_review) içeride; hata 0 döner.
    const reviewScheduled = await scheduleReviewsAfterComplete(service, {
      userId,
      prepId,
      nodeId,
      attemptId: attempt.id as string,
      kind,
      payload: shownPayload,
      answers: mergedAnswers,
      // Tekrar satırı da sorulan konuya (kimlikle); birden çok konuyu kapsayan içerikte konu yok.
      topicLabel: spansTopics ? null : (doneTopicLabel ?? topicLabel),
      topicId: spansTopics ? null : (tested?.id ?? (topic?.id as string | undefined) ?? null),
      oralReport: oralExtras ?? oralReviewFromPayload(attempt.payload),
    }).catch(onNodeFailure("node_complete_review_schedule_failed", { nodeId }, 0));

    let review = null;
    if (kind === "written_exam") {
      review = await writtenReviewForPayload(service, {
        userId,
        prepId,
        attemptId: attempt.id as string,
        nodeId,
        payload: attempt.payload,
        answers: answersForRpc,
        topicLabel,
        allowFill: true,
      }).catch(onNodeFailure("node_complete_written_review_failed", { nodeId }, null));
    }

    // Yıldızlar (17 Ekim 2026, kıyas ürünündeki gibi): sonuç ekranında "+N yıldız". Aynı deneme bir kez sayılır; kayıtlı
    // içeriğin tekrarı düğüm başına günde bir kez (`prepStarRef`, 30 Ekim 2026).
    const stars = await awardStars(service, {
      userId,
      source: "prep",
      ref: prepStarRef({ attemptId: attempt.id as string, nodeId, payload: attempt.payload, day: istanbulDay() }),
      // Yıldız doğru sayısından; ölçümsüz bitişte kayıttaki 0/1 ile yanıttaki 0/0 aynı yıldızı verir.
      amount: prepStars(kind, completed.score, completed.total),
    });

    // Öğrenme hafızası (5 Kasım 2026): yanlış türleri, zayıf kazanımlar ve açık yanılgılar kayıtlardan modelsiz
    // özetlenir; öğretmen sohbeti ve ders yazımı okur. Yanıttan sonra koşar, öğrenciyi bekletmez; düşerse uyarı.
    deferTask(() => refreshStudentMemory(service, userId), background);

    // Öğretim Hafızası (Hazırlık Motoru Aşama 3, gölge mod): bayrak `prep_spine_shadow` açıkken istasyonun ünitesine
    // sahip olduğu terimler, çapa örnek ve son cümle yazılır. Hiçbir üretici bu aşamada okumaz. Bayrak kapalıyken iş
    // planlanmaz (yanıt ve sonrası bugünkü gibi).
    const memoryUnit = spansTopics ? null : ((tested?.id as string | undefined) ?? null);
    const memoryTask =
      !restudy && memoryUnit && STATION_KINDS.has(kind) && (await isFeatureEnabled(service, PREP_SPINE_SHADOW_FLAG, userId))
        ? () => recordStationMemory(service, { prepId, userId, unitKey: memoryUnit, kind, payload: shownPayload })
        : null;
    // Hazırlık Motoru Aşama 5 (bayrak prep_engine_prefetch): istasyon bitince, öğretim hafızası yazıldıktan SONRA, yolun
    // bir sonraki adımı (ders, konu testi, doğru/yanlış, kartlar) kuyruğa yazılır; iş güncel bağlam paketiyle kredisiz
    // yazar, kredi öğrenci açınca düşer. Bayrak kapalıyken iş planlanmaz (bugünkü gibi).
    const nextStepTask =
      !restudy && (await isFeatureEnabled(service, NEXT_STEP_PREFETCH_FLAG, userId))
        ? () => queueNextStepPrefetch(service, { origin: context.options.origin, userId, prepId, completedNodeId: nodeId })
        : null;
    if (memoryTask && nextStepTask) {
      deferTask(async () => {
        await memoryTask().catch((error: unknown) => logNodeFailure("node_deferred_task_failed", {}, error));
        await nextStepTask();
      }, background);
    } else if (memoryTask) {
      deferTask(memoryTask, background);
    } else if (nextStepTask) {
      deferTask(nextStepTask, background);
    }

    // Tek hazırlık puanı (Hazırlık Motoru Aşama 6, gölge mod): bayrak `prep_engine_state` açıkken bitişten sonra
    // hazırlığın ünite puanları yeniden hesaplanır (yanılgı kapanışı da bu bitiş yolunda, kanıt yazımıyla birlikte).
    // Ekranlar eski ölçüyü gösterir; hiçbir şey okumaz. Bayrak kapalıyken iş planlanmaz.
    // Sıradaki adım kararı (Aşama 7, gölge mod): bayrak `prep_engine_decide` açıkken puanlardan sonra karar hesaplanıp
    // `prep_decisions`a yazılır; ekran bugünkü sırayı gösterir. İki bayrak ayrı; ikisi de kapalıyken iş planlanmaz.
    const stateOn = await isFeatureEnabled(service, PREP_ENGINE_STATE_FLAG, userId);
    const decideOn = await isFeatureEnabled(service, PREP_ENGINE_DECIDE_FLAG, userId);
    if (stateOn || decideOn) {
      const lastTestUnitId = DECISION_TEST_KINDS.has(kind) && !spansTopics ? ((tested?.id as string | undefined) ?? null) : null;
      deferTask(async () => {
        if (stateOn) await recomputePrepTopicStates(service, { userId, prepId });
        if (decideOn) await recordNextDecision(service, { userId, prepId, lastTestUnitId, trigger: "complete" });
      }, background);
    }

    // Sınıfla paylaşım ödülü (Faz 7, 20 Kasım 2026): klonlanan hazırlığın 1. konusunun konu testi bitince paylaşana
    // +50 kredi. Kurallar SQL'de (`claim_clone_referral_reward`); yanıttan sonra koşar, asla atmaz, tamamlamayı
    // bekletmez. Göç yokken atlanır. Yalnız konu testi: öbür türlerde iş planlanmaz.
    if (kind === "quiz" && attempt.status !== "completed") {
      const rewardTopicId = spansTopics ? null : (tested?.id ?? (topic?.id as string | undefined) ?? null);
      deferTask(() => rewardCloneReferral(service, { userId, prepId, kind, topicId: rewardTopicId }), background);
    }

    // K3 (bayrak referral_v2): davetli ilk dersini bitirince iki tarafa ödül. Bayrak kapalıyken iş planlanmaz.
    if (kind === "lesson" && attempt.status !== "completed" && (await rewardGatesActive(service, userId, "referral"))) {
      const referralDevice = await requestDeviceHash();
      deferTask(() => awardReferralLesson(service, { inviteeId: userId, deviceHash: referralDevice }), background);
    }

    const body: Record<string, unknown> = {
      ok: true,
      score: reported.score,
      total: reported.total,
      stars,
      retried: scored.retried,
      nextHref,
      ...(readyLessonId ? { readyLessonId } : {}),
      learningTracking,
      topicGain,
      // kıyas ürünü: iki sonuç aynı yönü gösterince "fazla zor / kolay gelebilir" (18 Ekim 2026).
      levelHint: await loadLevelHint(service, prepId).catch(() => null),
      pathChange,
      reviewScheduled,
      state: "completed",
      review,
      oralReview: oralExtras ?? oralReviewFromPayload(attempt.payload),
      ...(await readWalletBalance(service, userId)),
    };
    return { ok: true, body };
  };

  // G3 (bayrak moderation_v2): hazırlık yolundaki sözlünün cevapları hakem notlamadan önce denetlenir. Kriz ya da
  // zararlı istekte notlanmaz (kayıt açık kalır), güvenli cevap döner; adımın kredisi açılışta alınmıştı, ek kesinti yok.
  if (kind === "oral" && attempt.status !== "completed") {
    const oralText = Object.values(answersForClaim ?? {})
      .filter((value): value is string => typeof value === "string")
      .join("\n\n")
      .slice(0, 8000);
    const screen = oralText ? await screenStudentInput(service, { userId, text: oralText, scope: "oral" }) : { blocked: false as const };
    if (screen.blocked) return blockedInputResponse(screen);
  }

  // Çift notlandırma yok: tamamlama, kaydı `complete_request_id` ile sahiplenir. Sahiplenilmiş açık
  // kayıt "notlanıyor" demektir; ikinci istek yeniden notlamaz, yalnız "bekle" der.
  const claimId = parsed.data.completeRequestId ?? crypto.randomUUID();
  const claim =
    teachingV2 && attempt.status === "active"
      ? await claimCompletion(service, {
          attemptId: attempt.id as string,
          current: (attempt.complete_request_id as string | null) ?? null,
          updatedAt: (attempt.updated_at as string | null | undefined) ?? null,
          claimId,
          answers: answersForClaim,
        })
      : "unknown";
  if (claim === "busy") {
    return NextResponse.json({ ok: true, grading: true, state: "grading", attemptId: attempt.id });
  }
  const releaseClaim = () =>
    claim === "claimed" ? releaseCompletionClaim(service, attempt.id as string, claimId) : Promise.resolve();

  if (claim === "claimed" && kind === "oral" && parsed.data.gradingAsync === true &&
    oralNeedsJudge(attempt.payload) &&
    oralHasAnswerText(((attempt.payload as { questions?: unknown[] } | null)?.questions ?? []), answersForClaim)
  ) {
    const scheduled = scheduleAfter(async () => {
      const outcome = await runCompletion(true).catch((error: unknown) => {
        console.error("oral_grading_failed", {
          cause: error instanceof Error ? error.message.slice(0, 160) : "unknown",
        });
        return null;
      });
      if (!outcome?.ok) {
        // Sahiplik bırakılır: istemcinin yoklaması kaydı açık görüp bitirmeyi yeniden gönderir.
        await releaseClaim().catch(onNodeFailure("node_complete_release_claim_failed", { nodeId, attemptId: attempt.id }));
        return;
      }
      await storeCompletionResult(service, attempt.id as string, outcome.body).catch(
        onNodeFailure("node_complete_store_result_failed", { nodeId, attemptId: attempt.id }),
      );
    });
    if (scheduled) {
      return NextResponse.json({ ok: true, grading: true, state: "grading", attemptId: attempt.id });
    }
  }

  let outcome: CompletionOutcome;
  try {
    outcome = await runCompletion(false);
  } catch (error) {
    await releaseClaim().catch(onNodeFailure("node_complete_release_claim_failed", { nodeId, attemptId: attempt.id }));
    throw error;
  }
  if (!outcome.ok) {
    await releaseClaim().catch(onNodeFailure("node_complete_release_claim_failed", { nodeId, attemptId: attempt.id }));
    return errorResponse(503, outcome.code);
  }
  return NextResponse.json(outcome.body);
}
