/**
 * `action: "start"` (varsayılan): etkinliği açar. Sıra: aynı istek kimliği / açık kayıt → yerel oturum (odaklı pratik,
 * son kontrol, hazır olma, boşluk, tekrar) → konu yönlendirme → tekrarla/incele → hak ve sayaç → kaynak → kayıt ve
 * kredi → üretim (uzun adım istenirse yanıttan sonra, kalıcı iş).
 *
 * 3 Aralık 2026 (Merkezi Kredi): önceden yazım tümüyle kalktı (sıradakinin yazımı, ısınma, hazır/süren içeriğin
 * devralınması, konu testinin derse göre yenilenmesi). İçerik yalnız öğrenci `Aç ({X} Kredi)` deyince üretilir.
 */
import "server-only";
import { NextResponse } from "next/server";
import { lessonQuizContext, loadTopicLessons, type LessonQuizContext } from "@/lib/learning/lesson-quiz-context";
import { errorResponse } from "@/lib/api/guards";
import { notifyPathStepReady } from "@/lib/notifications/events";
import { getUserEntitlements, requireFeature } from "@/lib/billing/entitlements";
import { weakPracticeTitle } from "@/lib/learning/exam-prep-plan";
import { freeMeterRemaining, nodeFreeMeter } from "@/lib/billing/node-free-meter";
import type { FreeMeter } from "@/lib/billing/free-meters";
import { billingExempt } from "@/lib/billing/free-preview";
import { FREE_TOPIC_LIMIT_CODE, freeTopicGate } from "@/lib/billing/free-topic-gate";
import { firstLessonCycleFree } from "@/lib/billing/first-lesson-cycle";
import { FREE_LESSON_CODE, freeLessonRefused } from "@/lib/billing/free-lesson-gate";
import { SPEND_CAP_CODE, spendBreakerBlocks } from "@/lib/billing/spend-breaker";
import { gatePrepWide } from "@/lib/billing/free-topic-rule";
import { prepLanguage } from "@/lib/learning/teacher-brain";
import { isCreatingStale, shouldReuseExistingStart } from "@/lib/learning/attempt-lifecycle";
import { adaptiveFocusTopic } from "@/lib/learning/path-change";
import { PREP_WIDE_TARGET_KINDS } from "@/lib/learning/prep-wide-target";
import { retargetNodeTopic } from "@/lib/learning/prep-wide-target-server";
import { attemptStartResponse, findAttemptByClientRequest, findResumableAttempt } from "@/lib/learning/attempt-lifecycle-persist";
import { actionForKind, logNodeFailure, readWalletBalance, scheduleAfter } from "@/lib/learning/node/shared";
import { publicPayloadForUser } from "@/lib/learning/node/payload";
import type { NodeContext } from "./context";
import { openLocalSession } from "@/lib/learning/node/local-session";
import { reopenSavedAttempt } from "@/lib/learning/node/replay";
import { reopensSavedByDefault } from "@/lib/learning/free-restudy";
import { resolveStartSource } from "@/lib/learning/node/source";
import { reserveStartAttempt } from "@/lib/learning/node/reserve";
import { runStartGeneration } from "@/lib/learning/node/generation";
import { env } from "@/lib/env";
import { openRewriteLeadStream } from "@/lib/learning/node/rewrite-lead-stream";
import { servePoolOral, servePoolContent } from "@/lib/learning/node/pool-start";
import { serveOutcomeLesson } from "@/lib/learning/node/outcome-start";
import { gateFromRefusal } from "@/lib/entitlements/gate";

/** Öbür sekmenin açtığı kayıt bu kadar yeniyse bu sekme de onu açar (Paket J2 #9). */
const TWIN_RESUME_MS = 3 * 60_000;

export async function startAction(context: NodeContext): Promise<NextResponse> {
  const { userId, service, requestStarted, parsed, prepId, nodeId, lessonFormat, teachingV2, prep, node, kind, oralCount, requestedTopic, oralTopicIds, oralMultiTopic, oralSameTopic, difficulty, voiceMode, mood, lessonReviewCards } = context;
  let { sessionMeta, topic, topicDocumentId, topicNodeId, topicSourceRefs, topicLabel, topicWiden, title } = context;

  // İlk doz bedava (31 Ekim 2026, Paket J1 #3): ücretsiz hesapta 1. konu tam açık; öbür konular ve final adımları
  // Plus ekranı (kazanımlarıyla). Önceden yazım da kilitli konulara harcanmaz. Kurallar `free-topic-gate.ts`'te.
  const firstTopicLock = await freeTopicGate(service, {
    userId,
    prepId,
    nodeId,
    nodeTopicId: (node.session_meta as { topicId?: string } | null)?.topicId ?? null,
    prepWide: gatePrepWide(kind, node.session_meta, topicLabel),
    requestedTopicLabel: requestedTopic || null,
  }).catch(() => null);
  if (firstTopicLock) {
    return NextResponse.json(
      { error: "Bu konu Plus'ta.", code: FREE_TOPIC_LIMIT_CODE, firstTopic: firstTopicLock, gate: gateFromRefusal(FREE_TOPIC_LIMIT_CODE) },
      { status: 402 },
    );
  }

  // Stage 8: same clientRequestId → reuse attempt (no second charge / content).
  const clientRequestId = teachingV2 ? parsed.data.clientRequestId : undefined;
  const existingForKey =
    teachingV2 && clientRequestId
      ? await findAttemptByClientRequest(service, {
          userId,
          nodeId,
          clientRequestId,
        })
      : null;

  if (teachingV2 && existingForKey) {
    const reuse = shouldReuseExistingStart({
      status: existingForKey.status,
      hasPayload: Boolean(existingForKey.payload),
    });
    if (reuse === "return_ready" && existingForKey.payload) {
      return NextResponse.json({
        ...attemptStartResponse(existingForKey, {
          kind,
          title,
          topicLabel,
          publicPayload: await publicPayloadForUser(service, userId, existingForKey.payload as Record<string, unknown>, lessonReviewCards, kind, prepLanguage(prep.learning_preferences), lessonFormat),
          resumed: true,
        }),
        ...(await readWalletBalance(service, userId)),
      });
    }
    if (reuse === "reject_failed") {
      // Client must mint a new request id after a failed generation.
      return errorResponse(409, "generation_failed_retry");
    }
    if (
      reuse === "resume_creating" &&
      existingForKey.payload &&
      !isCreatingStale(existingForKey.updated_at)
    ) {
      // Rare: payload landed but status not flipped — treat as ready.
      return NextResponse.json({
        ...attemptStartResponse(
          { ...existingForKey, status: "active" },
          {
            kind,
            title,
            topicLabel,
            publicPayload: await publicPayloadForUser(service, userId, existingForKey.payload as Record<string, unknown>, lessonReviewCards, kind, prepLanguage(prep.learning_preferences), lessonFormat),
            resumed: true,
          },
        ),
        ...(await readWalletBalance(service, userId)),
      });
    }
    if (reuse === "resume_creating" && !isCreatingStale(existingForKey.updated_at)) {
      // Uzun adımın kalıcı işi sürüyor (öğrenci sayfadan çıkıp döndü): aynı işe bağlanır, ikinci üretim yok.
      if (parsed.data.background === true) return backgroundPending(existingForKey.id, clientRequestId, { kind, title, topicLabel });
      return errorResponse(409, "generation_in_progress");
    }
  }

  // Without a client key, prefer resuming an active attempt over a new charge.
  if (teachingV2 && !clientRequestId) {
    const resumable = await findResumableAttempt(service, {
      userId,
      prepId,
      nodeId,
    });
    if (resumable?.payload) {
      return NextResponse.json({
        ...attemptStartResponse(resumable, {
          kind,
          title,
          topicLabel,
          publicPayload: await publicPayloadForUser(service, userId, resumable.payload as Record<string, unknown>, lessonReviewCards, kind, prepLanguage(prep.learning_preferences), lessonFormat),
          resumed: true,
        }),
        ...(await readWalletBalance(service, userId)),
      });
    }
  }

  // Çift sekme (31 Ekim 2026, Paket J2 #9): öbür sekmenin yazımını bekleyen sekme (`twin`, "hazırlanıyor"da kalmış)
  // öbür sekme bitince aynı kaydı açar (kayıt açık ve son 3 dakikada güncellenmiş): ikinci üretim ve ikinci kredi
  // yok. "Dersi tekrarla" ve "incele" kendi yolundan gider.
  if (parsed.data.twin === true && teachingV2 && clientRequestId && !existingForKey && parsed.data.replay !== true && parsed.data.review !== true) {
    const twin = await findResumableAttempt(service, { userId, prepId, nodeId });
    const fresh = twin?.updated_at ? Date.now() - Date.parse(twin.updated_at as string) < TWIN_RESUME_MS : false;
    if (twin?.payload && fresh) {
      return NextResponse.json({
        ...attemptStartResponse(twin, {
          kind,
          title,
          topicLabel,
          publicPayload: await publicPayloadForUser(service, userId, twin.payload as Record<string, unknown>, lessonReviewCards, kind, prepLanguage(prep.learning_preferences), lessonFormat),
          resumed: true,
        }),
        ...(await readWalletBalance(service, userId)),
      });
    }
  }

  const local = await openLocalSession(context, { topic, clientRequestId, title, topicLabel });
  if (local instanceof Response) return local;
  let practiceTopics = local.practiceTopics;
  const finalFill = local.finalFill;
  title = local.title;
  topicLabel = local.topicLabel;

  // Hazırlık geneli düğüm ve `?konu=` (20 Ekim 2026, prep-wide-target.ts): düğümün devraldığı 1.
  // konu yerine öğrencinin zayıf konusu ya da seçtiği konu; istem, kaynak ve kanıt aynı konuyu
  // söyler. Konu kaydı bulunamazsa düğüm devraldığı konuyla açılır — istek düşmez.
  let retargetedTopic: string | null = null;
  if (teachingV2 && !oralMultiTopic && !oralSameTopic) {
    const retarget = await retargetNodeTopic(service, {
      userId,
      prepId,
      kind,
      requestedTopic,
      requestedTopicId: oralTopicIds[0] ?? null,
      adaptiveFocus: adaptiveFocusTopic(kind, node.session_meta, topicLabel),
      practiceTopics,
      inheritedTopicTitle: sessionMeta?.topicTitle ?? null,
      currentTopicId: topic?.id ?? null,
    }).catch(() => null);
    if (retarget) {
      topic = retarget.topic;
      topicSourceRefs = retarget.topic.source_refs ?? null;
      topicDocumentId = retarget.topicDocumentId;
      topicNodeId = retarget.topicNodeId;
      topicLabel = retarget.topic.label;
      retargetedTopic = retarget.topic.label;
      // Devralınan hedef ve ünite 1. konunundu; kaynak aramasına ve isteme girmesin.
      sessionMeta = {
        ...(sessionMeta ?? {}),
        topicId: retarget.metaTopicId,
        topicTitle: retarget.topic.label,
        objective: undefined,
        unitTitle: undefined,
        sourcePages: retarget.sourcePages.length ? retarget.sourcePages : undefined,
      };
      topicWiden = kind === "oral" && parsed.data.oralScope === "all";
      if (kind === "gaps" || kind === "focused" || kind === "final_check") {
        practiceTopics = [retarget.topic.label];
        if (kind === "gaps" || kind === "focused") title = weakPracticeTitle(kind, practiceTopics);
      }
    }
  }

  const voiceSession = voiceMode && (kind === "qa" || kind === "oral");
  // Kayıtlı içeriği yeniden açmak ("Tekrar incele", "Dersi tekrarla") Plus ve hak kapılarından ÖNCE (8 Kasım 2026):
  // Plus'tan ücretsize dönen öğrenci, Plus'tayken ürettiği podcast ve sözlüyü açamıyordu ("Plus gerekli"); kendi
  // içeriği kredisiz ve model çağrısız açılır. Yeni üretim aşağıdaki kapılardan geçer; kayıt yoksa bu adım boş döner.
  // Faz 4 (%100 ücretsiz yeniden çalışma): bitmiş adım açık bayrak olmadan açılsa da önce kaydı açılır; yeni üretim
  // yalnız açık istekle ("Yeni 8 Kart Üret (8 Kredi)", "Farklı anlat") ya da başka konu seçilince.
  const implicitRestudy = reopensSavedByDefault({
    kind,
    nodeStatus: node.status as string | null,
    regenerate: parsed.data.regenerate === true,
    rewrite: parsed.data.rewrite === true,
    requestedTopic,
    voiceSession,
  });
  if (parsed.data.review === true || parsed.data.replay === true || implicitRestudy) {
    const reopenedEarly = await reopenSavedAttempt(context, {
      topic,
      topicLabel,
      title,
      clientRequestId,
      voiceSession,
      implicit: implicitRestudy && parsed.data.review !== true && parsed.data.replay !== true,
    });
    if (reopenedEarly) return reopenedEarly;
  }
  const entitlements = await getUserEntitlements(service, userId);
  const premium = entitlements.isPremium;
  if (kind === "podcast" && !requireFeature(entitlements, "podcast")) {
    return errorResponse(402, "premium_required");
  }
  // Ücretsiz katman sayıya dayalı (24 Ekim 2026): konunun dersi açıldıysa ardındaki test/kartlar derse dahil;
  // podcast, sözlü, yazılı deneme Plus'ta. Ders sayacının hakkı yok (11 Kasım 2026 akşamı): ilk dersin döngüsü
  // dışında ders sayacına düşen iş Plus'a yönlenir (aşağıdaki kapı). Abone ve kurucu (önizleme kapalı) sayaçsız.
  // Hazırlık geneli adımın kendi konusu yok: devraldığı 1. konu ya da yöneldiği zayıf konu sayacı
  // belirlemez, hazırlıkta herhangi bir ders açıldıysa derse dahil (`topicId: null`). Öğrenci konu
  // seçtiyse (`?konu=`) ya da uyarlamalı odaklı pratikse o konunun dersine bakılır.
  const prepWideStep =
    PREP_WIDE_TARGET_KINDS.has(kind) && !requestedTopic && !adaptiveFocusTopic(kind, node.session_meta, topicLabel);
  const meterless = premium || (await billingExempt(service, userId).catch(() => false));
  // Havuz içeriği (2 Kasım 2026): resmî kurulumdaki ünitenin doğrulanmış anlatımı, kartları ve soruları 0 kredi;
  // ders sayacına düşmez. Havuzda yoksa aşağıdaki bugünkü üretim yolu (fiyatıyla) çalışır.
  // "Farklı anlat" (3 Kasım 2026): öğrenci yeni anlatım istedi; havuzdaki aynı ders yeniden açılmaz, aşağıdaki ücretli
  // üretim yolu (belgeli dersle aynı kredi kuralı) havuz anlatımını "farklı anlat" girdisi olarak kullanır.
  const rewriteLesson = kind === "lesson" && parsed.data.rewrite === true;
  if (parsed.data.replay !== true && parsed.data.review !== true && !rewriteLesson) {
    // Paket 3b: tek kazanımlı konuda kazanım dersi (havuzdan 0 kredi ya da stream-first üretip havuza yazar).
    const outcome = await serveOutcomeLesson(context, { topic, topicLabel, title, clientRequestId, voiceSession }).catch(() => null);
    if (outcome) return outcome;
    const pooled = await servePoolContent(context, { topic, topicLabel, title, clientRequestId, voiceSession });
    if (pooled) return pooled;
  }
  const nodeMeter = meterless
    ? null
    : await nodeFreeMeter(service, { userId, prepId, kind, topicId: prepWideStep ? null : (topic?.id ?? null) });
  if (nodeMeter === "plus") {
    return errorResponse(402, "premium_required");
  }
  // İlk dersin temel döngüsü (11 Kasım 2026, ürün sahibinin kararı): ilk hazırlığın 1. konusunda adımın İLK açılışı
  // (konu anlatımı, kartlar, doğru/yanlış, konu testi, soru-cevap) SQL'in "derse dahil" sayacıyla ayrılır (günde 40,
  // kötüye kullanım sınırı; dolarsa `free_included_limit`). Kural `first-lesson-cycle.ts`. "Farklı anlat" ve verilmiş
  // içeriği yeniden yazdırmak bu döngüye girmez: ders sayacına düşer, yani aşağıdaki kapıda Plus'a yönlenir.
  const firstLessonFree =
    nodeMeter === "lesson" &&
    !rewriteLesson &&
    (await firstLessonCycleFree(service, {
      userId,
      prepId,
      nodeId,
      kind,
      sessionMeta: node.session_meta,
      topicLabel: context.topicLabel,
      requestedTopicLabel: requestedTopic || null,
    }).catch(() => false));
  // Harcama sigortası "derse dahil" işi durdurmaz (ucuz yardım); bu adım ise ders fiyatında üretimdir: sigorta
  // atmışsa bugünkü gibi durur.
  if (firstLessonFree && (await spendBreakerBlocks(service, userId, { meter: "lesson" }))) {
    return errorResponse(402, SPEND_CAP_CODE);
  }
  const freeMeter: FreeMeter | null = firstLessonFree ? "included" : nodeMeter;

  // Ücretsiz hesap = tek ders (11 Kasım 2026 akşamı, ürün sahibinin kararı): ilk dersin döngüsü dışında ders sayacına
  // düşen üretim ("Farklı anlat", verilmiş adımın yeniden yazımı, ilk olmayan hazırlığın dersi, dersi açılmamış
  // konunun testi) ücretsiz hesapta açılmaz. Kaynak okuma, kayıt, kredi ayırma ve model çağrısından ÖNCE reddedilir;
  // cüzdan bakiyesi (davet hediyesi) işi karşılıyorsa onunla açılır.
  // Kayıtlı içeriği yeniden açmak ("Tekrar incele", "Dersi tekrarla") yukarıda, kapılardan önce döndü.
  if (freeMeter === "lesson" && (await freeLessonRefused(service, userId, actionForKind(kind), { metered: true }))) {
    return errorResponse(402, FREE_LESSON_CODE);
  }

  // Konu testi konunun kaydedilmiş dersini bilir (20 Ekim 2026): yazar dersin sorularını ve terimlerini görür.
  const topicLessons = kind === "quiz" && teachingV2 && topic?.id ? await loadTopicLessons(service, topic.id) : null;
  const quizLesson: LessonQuizContext | null = topicLessons ? lessonQuizContext(topicLessons.lessons, topicLessons.missing) : null;

  const sourced = await resolveStartSource(context, {
    sessionMeta,
    topic,
    topicDocumentId,
    topicNodeId,
    topicSourceRefs,
    topicLabel,
    topicWiden,
    voiceSession,
  });
  if (sourced instanceof Response) return sourced;

  // Belgesiz sözlü (t260u): doğrulanmış havuz bölümlerinden anında; model yok, kredi yok. Plus kapısı yukarıda.
  if (kind === "oral" && !voiceSession && sourced.oralPoolDrafts.length) {
    const pooledOral = await servePoolOral(context, { topic, topicLabel, title, clientRequestId }, sourced.oralPoolDrafts).catch(() => null);
    if (pooledOral) return pooledOral;
  }

  // Belgesiz "Farklı anlat" girişi kredi ayırmayla paralel açılır (3 Kasım 2026): ilk metin ayırma + kayıt beklemez.
  // Yayım yine ayrılmış kayda yapılır; ayırma düşerse çağrı kesilir.
  const earlyLead =
    kind === "lesson" && sourced.alternativeOf && parsed.data.lessonStream === true && teachingV2 && !voiceSession && env.OPENAI_API_KEY
      ? openRewriteLeadStream({ topicLabel, basis: sourced.alternativeOf, requestStarted })
      : null;
  const reserved = await reserveStartAttempt(context, { topic, topicLabel, title, existingForKey, clientRequestId });
  if (reserved instanceof Response) {
    earlyLead?.abort();
    return reserved;
  }

  const generate = () =>
    runStartGeneration(
      context,
      {
        sessionMeta,
        topic,
        topicLabel,
        topicWiden,
        title,
        voiceSession,
        premium,
        freeMeter,
        practiceTopics,
        finalFill,
        retargetedTopic,
        quizLesson,
      },
      sourced,
      reserved,
      earlyLead,
    );

  // Uzun adımın kalıcı arka plan işi (3 Aralık 2026): kayıt "hazırlanıyor" açıldı, üretim yanıttan sonra sunucuda
  // sürer (`after()`); öğrenci başka konuya ya da sohbete geçebilir, istemci kaydı `resume` ile yoklar. Kredi üretimle
  // birlikte düşer; üretim düşerse motor iade eder, kayıt "failed" olur ("Kredin iade edildi"). İş kurulamazsa
  // (istek dışı çağrı) yanıt bugünkü gibi üretimi bekler.
  if (
    parsed.data.background === true &&
    BACKGROUND_KINDS.has(kind) &&
    teachingV2 &&
    !voiceSession &&
    reserved.creatingAttemptId &&
    reserved.clientRequestId
  ) {
    const attemptId = reserved.creatingAttemptId;
    const scheduled = scheduleAfter(() =>
      generate().then(
        async (response) => {
          // Bitince çanda "Hazır · Aç (0 Kredi)" (içerik kayıtlı; açmak kredi harcamaz). Düşerse motor iade etti.
          if (response.status >= 400) return;
          await notifyPathStepReady(service, { userId, prepId, nodeId, attemptId, label: title, topicLabel }).catch((error: unknown) =>
            logNodeFailure("node_background_notify_failed", { nodeId, kind }, error),
          );
        },
        (error: unknown) => logNodeFailure("node_background_generation_failed", { nodeId, kind }, error),
      ),
    );
    if (scheduled) return backgroundPending(attemptId, reserved.clientRequestId, { kind, title, topicLabel });
  }

  return generate();
}

/** Kalıcı arka plan işine bağlanan uzun adımlar (podcast; yazılı deneme ve video kendi kalıcı işlerinde). */
const BACKGROUND_KINDS: ReadonlySet<string> = new Set(["podcast"]);

/** 202: kalıcı iş sürüyor; istemci `resume` (`attemptId`) ile yoklar. */
function backgroundPending(
  attemptId: string,
  clientRequestId: string | undefined,
  meta: { kind: string; title: string; topicLabel: string },
): NextResponse {
  return NextResponse.json(
    { ok: true, pending: true, background: true, attemptId, clientRequestId: clientRequestId ?? null, ...meta },
    { status: 202 },
  );
}
