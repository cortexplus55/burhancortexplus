import { studyAvailabilitySchema } from "@/lib/learning/study-availability";
import { NextResponse, after } from "next/server";
import { DRAFT_OWNER_HEADER } from "@/lib/learning/exam-wizard-draft";
import { recordPendingMaterials } from "@/lib/learning/pending-materials";
import { requestPendingAdvance } from "@/lib/learning/pending-windows";
import { ensureTeacherAnalyses, loadPrepDocumentIds, TEACHER_ANALYSIS_WAIT_MS } from "@/lib/documents/teacher-analysis-run";
import { requestFirstLessonPrefetch } from "@/lib/learning/first-lesson-prefetch";
import { z } from "zod";
import { PREP_DOCUMENT_REQUEST_MAX } from "@/lib/learning/prep-topic-list";
import { creditRefusalResponse, errorResponse, withUser } from "@/lib/api/guards";
import { invalidInputResponse, lenientText } from "@/lib/api/input-fields";
import { tidyTitleSpacing } from "@/lib/text/title-spacing";
import { isFeatureEnabled, PDF_LEARNING_V2_FLAG } from "@/lib/admin/feature-flags";
import {
  daysUntilExam,
  mergeStudyPathTemplate,
  sessionMetaBySortOrder,
} from "@/lib/learning/exam-prep-plan";
import { insertExamPrepGraph } from "@/lib/learning/exam-prep-insert";
import { commitCredits, refundCredits, reserveCredits } from "@/lib/credits/service";
import { alignNewSessionSortOrders } from "@/lib/learning/exam-prep-reschedule-apply";
import {
  buildExamScheduleV2,
  prepDailyMinutes,
  prepStudyDays,
  scheduleSessionsToNodeDrafts,
  type ScheduleTopicInput,
} from "@/lib/learning/exam-schedule-v2";
import { ADDED_TOPIC_ID_PREFIX, addedTopicIdMap, applyStudentTopicList } from "@/lib/learning/apply-prep-topics";
import { remapTopicIds, topicIdMap, topicOnlyScheduleTopics } from "@/lib/learning/topic-only-schedule";
import { groundPrepTopics } from "@/lib/learning/ground-prep-topics";
import { missingColumn } from "@/lib/learning/missing-column";
import { orderedSourceDocumentIds } from "@/lib/learning/prep-source";
import { PREP_TOPIC_CAP } from "@/lib/learning/prep-topic-list";
import { loadScheduleTopics } from "@/lib/learning/prep-schedule-topics";
import { loadScheduleCheckpoints } from "@/lib/learning/schedule-checkpoints";
import { EXAM_PLACE_MAX, EXAM_TIME_PATTERN } from "@/lib/learning/exam-time";
import { orderTopicsForPath } from "@/lib/learning/topic-order";
import { documentRunningHeaders } from "@/lib/documents/clean-pages";
import { isRunningHeader } from "@/lib/documents/clean-text";
import { isJunkTopicTitle } from "@/lib/documents/topic-title";
import { getProgram } from "@/lib/curriculum/registry";
import { reportPrepError } from "@/lib/observability/prep-error";
import { queuePrepJob } from "@/lib/learning/prep-jobs";
import { PREP_SPINE_SHADOW_FLAG } from "@/lib/learning/spine/spine";
import type { OrderableUnit } from "@/lib/curriculum/official-plan-order";
import { planOfficialUnits } from "@/lib/curriculum/official-plan-priority";
import { subjectKeysForAlan } from "@/lib/curriculum/yks-alan";
import { buildSetupTree, officialUnitTopic, verifyPlannedUnits } from "@/lib/curriculum/official-setup";
import { applySetupWrites, runPrepSetupFinish, saveSetupFinish } from "@/lib/learning/prep-setup-finish";
import {
  splitSetupWrites,
  type PrepSetupFinish,
  type SetupNodeWrite,
  type SetupTopicWrite,
} from "@/lib/learning/prep-setup-split";
import { readExamGoal, readProgramGoal } from "@/lib/learning/target-plan";
import { linkScanResponsesToPrep, SCAN_LINK_MAX_TOKENS } from "@/lib/level-check/link-scan";


/** Kayıtta olmayan program başvurusu saklanmaz (eski istemci / bozuk istek). */
function withKnownCurriculum<T extends { curriculum?: { programId: string } } | undefined>(prefs: T) {
  if (!prefs) return {};
  if (prefs.curriculum && !getProgram(prefs.curriculum.programId)) {
    const { curriculum: _drop, ...rest } = prefs;
    void _drop;
    return rest;
  }
  return prefs;
}

const prefsSchema = z
  .object({
    style: z.enum(["examples", "theory", "mixed"]).optional(),
    pace: z.enum(["slow", "normal", "fast"]).optional(),
    notes: z.string().max(400).optional(),
    modality: z
      .enum(["reading", "listening", "watching", "practice", "auto"])
      .optional(),
    modalities: z.array(z.enum(["reading", "listening", "watching", "practice"])).max(4).optional(),
    language: z.enum(["tr", "en"]).optional(),
    examTermLanguage: z.literal("en").optional(),
    examGoal: z.object({
      exam: z.enum(["lgs", "kpss", "ales", "dgs", "yds", "tus", "dus"]),
      value: z.number(),
    }).optional(),
    programGoal: z.object({
      programId: z.string().min(1).max(64),
      targetRank: z.number().int().min(1).max(9_999_999),
    }).optional(),
    examTrack: z.enum(["tyt", "ayt", "yks", "kpss", "tus", "lgs", "ales", "uni", "dus", "yds", "dgs"]).optional(),
    studyBand: z.enum(["ortaokul", "lise", "sinav", "universite"]).optional(),
    examOccasion: z.enum(["okul", "vize", "genel"]).optional(),
    /** Sınavın saati ve yeri (30 Ekim 2026, isteğe bağlı): göç yok, bu jsonb alanında durur. */
    examTime: z.string().regex(EXAM_TIME_PATTERN).optional(),
    examPlace: z.string().trim().max(EXAM_PLACE_MAX).optional(),
    /** Resmî müfredat başvurusu (1 Kasım 2026): kotalar burada saklanmaz, kayıttan yeniden hesaplanır. */
    curriculum: z
      .object({
        programId: z.string().regex(/^[a-z0-9-]{3,60}$/),
        examKey: z.enum(["d1y1", "d1y2", "serbest"]),
        scenario: z.union([z.number().int().min(1).max(20), z.literal("karma")]).nullable(),
        /** YKS oturumu (sınıf düzeyine göre süzgeç); yoksa tüm YKS. */
        part: z.enum(["TYT", "AYT"]).nullable().optional(),
      })
      .optional(),
    /**
     * Resmî sınav kurulumu (1 Kasım 2026, ÖSYM/MEB kayıt defteri): çok dersli tek hazırlık. Her konu bir resmî
     * ünitedir; konunun kazanım kodları burada durur (ders anlatımı ve quiz dayanağı). Öz değerlendirme
     * (Biliyorum / Orta / Zayıf) ya da Hızlı Tarama tahmini yol sırasını belirler.
     */
    officialPlan: z
      .object({
        exam: z.enum(["yks", "lgs", "kpss", "ales", "dgs", "yds", "tus", "dus"]),
        alan: z.enum(["tyt", "say", "ea", "soz", "dil"]).nullable(),
        singleSubject: z.boolean(),
        units: z
          .array(
            z.object({
              topic: z.string().min(2).max(120),
              programId: z.string().regex(/^[a-z0-9-]{3,60}$/),
              part: z.enum(["TYT", "AYT"]).nullable(),
              unitId: z.string().regex(/^[a-z0-9-]{3,60}#\d{1,3}$/),
              codes: z.array(z.string().min(1).max(40)).min(1).max(300),
              rating: z.enum(["iyi", "orta", "zayif"]).nullable(),
              /** "self" = öğrencinin işareti, "scan" = ⚡ Hızlı Tarama tahmini (işaretsiz ünite). Sıra kuralı aynı. */
              ratingSource: z.enum(["self", "scan"]).nullable().optional(),
            }),
          )
          .min(1)
          .max(PREP_TOPIC_CAP),
      })
      .optional(),
  })
  .optional();

// Geçerli bir ünite başka sınava, alana veya oturuma ait olabilir.
// Öğrenci konu/kazanım çıkarabilir. Kalanların tamamı seçilen ağaçta olmalı.
function goalMatchesUnits(plan: NonNullable<z.infer<typeof prefsSchema>>["officialPlan"]) {
  if (!plan) return false;
  const allowed = plan.alan && new Set(subjectKeysForAlan(plan.alan));
  const outcomes = new Map<string, Set<string>>();
  for (const subject of buildSetupTree(plan.exam).subjects) {
    if (allowed && !allowed.has(subject.key)) continue;
    for (const unit of subject.units) {
      outcomes.set(subject.part + "|" + unit.id, new Set(unit.outcomes.map(item => item.code)));
    }
  }
  return plan.units.every(unit => {
    const codes = outcomes.get(unit.part + "|" + unit.unitId);
    return unit.unitId.startsWith(unit.programId + "#") && codes && unit.codes.every(code => codes.has(code));
  });
}

/** Resmî kurulum planı kayıtla doğrulanır; konu listesi planın konularıyla birebir aynı olmalı. */
function checkedOfficialPlan<
  T extends { officialPlan?: { units: (OrderableUnit & { unitId: string; codes: string[] })[] } },
>(
  prefs: T,
  topics: string[],
): T | null {
  if (!prefs.officialPlan) return prefs;
  const units = verifyPlannedUnits(prefs.officialPlan.units);
  if (units.length !== prefs.officialPlan.units.length) return null;
  if (units.length !== topics.length || units.some((u, i) => u.topic !== topics[i])) return null;
  // Eski istemciden gelen numaralı ünite adı ("· 2. Hikâye") yolda numarasız yazılır.
  const clean = units.map((u) => ({ ...u, topic: officialUnitTopic(u.unitId, u.topic) }));
  return { ...prefs, officialPlan: { ...prefs.officialPlan, units: clean } };
}

// Serbest metinler reddedilmez, kırpılır (Paket I #12): 43 karakterlik ders adı kurulumu 400 ile düşürüyordu.
const bodySchema = z.object({
  title: lenientText(120, 2),
  examType: lenientText(40, 2).default("okul"),
  targetScore: z.number().int().min(1).max(100).optional(),
  topics: z.array(lenientText(120)).min(1).max(PREP_TOPIC_CAP),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: lenientText(500, 0).optional(),
  documentId: z.string().uuid().optional(),
  documentIds: z.array(z.string().uuid()).max(PREP_DOCUMENT_REQUEST_MAX).optional(),
  /**
   * Hızlı başlatma (31 Ekim 2026): kurulum hazır olan materyalle kurulur; bunlar henüz okunmakta olan belgeler.
   * Hazırlığa bekleyen olarak yazılır, hazırlık sayfası okunup haritalanınca add-source ile ekler.
   */
  pendingDocumentIds: z.array(z.string().uuid()).max(PREP_DOCUMENT_REQUEST_MAX).optional(),
  availability: studyAvailabilitySchema.optional(),
  dailyMinutes: z.number().int().min(5).max(480).optional(),
  studyDays: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  hardTopics: z.array(lenientText(120)).max(PREP_TOPIC_CAP).optional(),
  learningPreferences: prefsSchema,
  /** Öğrenci konu oklarıyla sırayı değiştirdiyse otomatik önkoşul sırası yazılmaz. */
  topicOrderManual: z.boolean().optional(),
  /**
   * "Bu derse ne kadar aşinasın?" kurulumda bir kez (18 Ekim 2026, ürün sahibinin kararı). Bütün
   * konulara yazılır; önceden yazılan ders bu düzeyle yazılır, açılıştaki soru kalkar.
   */
  familiarity: z.enum(["new", "heard", "basics", "good", "confident"]).optional(),
  /**
   * Resmî kurulumun ⚡ Hızlı Tarama oturum belirteçleri (6 Kasım 2026): o oturumların yanıtları yeni hazırlığa
   * bağlanır, tahmini net onları sayar. Belirteç imzalı; başka öğrencinin ya da başka oturumun yanıtı bağlanmaz.
   */
  levelScanTokens: z.array(z.string().min(10).max(4000)).max(SCAN_LINK_MAX_TOKENS).optional(),
});

/** 400 cevabında öğrenciye söylenen alan adları. */
const CREATE_FIELD_LABELS: Record<string, string> = {
  title: "hazırlık adı",
  examType: "ders adı",
  targetScore: "hedef puan",
  topics: "konular",
  examDate: "sınav tarihi",
  note: "not",
  documentId: "belge",
  documentIds: "belgeler",
  pendingDocumentIds: "bekleyen belgeler",
  dailyMinutes: "günlük süre",
  studyDays: "çalışma günleri",
  hardTopics: "odak konular",
  learningPreferences: "çalışma tercihleri",
  familiarity: "aşinalık",
  levelScanTokens: "hızlı tarama",
};

/**
 * Konu haritası tek çağrısı 240 sn'ye kadar sürebiliyor (büyük belge, onarım turu); varsayılan işlev süresinde istek
 * yarıda kesiliyordu (Hazırlık Motoru Aşama 0, 12 Aralık 2026).
 */
export const maxDuration = 300;

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-create", limit: 12 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const owner = request.headers.get(DRAFT_OWNER_HEADER);
  if (owner !== null && owner !== userId) return errorResponse(409, "session_changed");

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInputResponse(parsed.error, CREATE_FIELD_LABELS);
  // Alan, puan türü ve yıl katalogla doğrulanmadan ücret ayırma veya kayıt yapma.
  if (parsed.data.learningPreferences?.programGoal &&
      (process.env.NEXT_PUBLIC_YKS_PROGRAM_GOAL !== "1" || !readProgramGoal(parsed.data.learningPreferences) ||
       parsed.data.examType !== "YKS" || !goalMatchesUnits(parsed.data.learningPreferences.officialPlan))) {
    return NextResponse.json({ error: "Bölüm hedefi bu planla eşleşmiyor. Hedefi yeniden seç veya kaldır." }, { status: 400 });
  }
  const examGoal = parsed.data.learningPreferences?.examGoal;
  if (examGoal && (process.env.NEXT_PUBLIC_YKS_PROGRAM_GOAL !== "1" ||
      parsed.data.examType !== examGoal.exam.toUpperCase() || !readExamGoal(parsed.data.learningPreferences) ||
      !goalMatchesUnits(parsed.data.learningPreferences?.officialPlan))) {
    return NextResponse.json({ error: "Sınav hedefi bu planla eşleşmiyor. Hedefi düzelt veya boş bırak." }, { status: 400 });
  }
  const learningPreferences = parsed.data.learningPreferences
    ? checkedOfficialPlan(parsed.data.learningPreferences, parsed.data.topics)
    : undefined;
  if (learningPreferences === null) {
    return NextResponse.json({ error: "Resmî konu listesi doğrulanamadı; sayfayı yenileyip tekrar dene." }, { status: 400 });
  }

  // Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): hazırlık sayısı sınırı yok (eski "ücretsiz hesap = tek hazırlık"
  // kalktı). Belgesiz ders yolu planı 2 Kredi (aşağıda); belgeli kurulumda belge ücreti iskeleti kapsar.

  const v2 = await isFeatureEnabled(service, PDF_LEARNING_V2_FLAG);
  if (learningPreferences?.officialPlan) {
    learningPreferences.officialPlan.units = await planOfficialUnits(
      service, userId, learningPreferences.officialPlan,
      { manualOrder: parsed.data.topicOrderManual === true, preferences: learningPreferences },
    );
  }
  const officialUnits = learningPreferences?.officialPlan?.units ?? null;
  const requestedTopics = officialUnits ? officialUnits.map((u) => u.topic) : parsed.data.topics;
  const knownTopics = officialUnits ? officialUnits.filter((u) => u.rating === "iyi").map((u) => u.topic) : [];
  let topics = parsed.data.note?.trim()
    ? [...requestedTopics, parsed.data.note.trim()]
    : [...requestedTopics];
  let topicNodeIds: (string | null)[] = topics.map(() => null);
  let scheduleTopics: ScheduleTopicInput[] = [];

  const documentIds = orderedSourceDocumentIds({
    documentId: parsed.data.documentId,
    documentIds: parsed.data.documentIds,
  });
  // Öğrencinin son listesi yolu kurar. Otomatik birleştirme konu silmez;
  // öğrenci kaldırdıysa o başlık burada yoktur. Belgede olmayan başlık
  // reddedilir. Hazır analiz yeniden üretilmez.
  if (documentIds.length) {
    const grounded = await groundPrepTopics(service, userId, documentIds, topics);
    if (!grounded.ok) {
      return NextResponse.json({ error: grounded.message }, { status: 400 });
    }
    if (v2) {
      // Ana ünite modeli (Faz 10, 20 Kasım 2026): yeni hazırlığın yolu ana ünitelerden; ince konular alt başlık.
      const loaded = await loadScheduleTopics(
        service,
        documentIds,
        parsed.data.hardTopics ?? [],
        userId,
        { mainUnits: true },
      );
      if (loaded.titles.length || grounded.matches.length) {
        const applied = applyStudentTopicList({
          requested: grounded.titles.map((title, index) => ({
            title,
            linkedTitle: grounded.matches[index]?.linkedTitle ?? null,
            pageNumbers: grounded.matches[index]?.pageNumbers ?? [],
            sourceRefs: grounded.matches[index]?.sourceRefs ?? [],
          })),
          loaded,
          hardTopics: parsed.data.hardTopics ?? [],
        });
        if (applied.titles.length) {
          const paired = applied.scheduleTopics.map((topic, index) => ({
            ...topic,
            title: applied.titles[index] ?? topic.title,
            nodeId: applied.nodeIds[index],
          }));
          // Haritadan gelen liste sihirbazda öğrencinin gördüğü sıradır ("Yol bu listeyle kurulur").
          const ordered = orderTopicsForPath(paired, {
            manualOrder: parsed.data.topicOrderManual === true || loaded.fromOutline === true,
          });
          topics = ordered.map((topic) => topic.title);
          topicNodeIds = ordered.map((topic) => topic.nodeId ?? null);
          scheduleTopics = ordered;
        }
      }
    }
    // Eski belgelerin saklı analizinde sayfa başlığı ("KPSS HUKUKUN TEMEL
    // KAVRAMLARI") ve test sorusu kökü konu olarak duruyor (2 Ekim 2026'da
    // KPSS hazırlığında 20 tane temizlendi). Yalnız belgeden gelen başlık
    // süzülür; öğrencinin elle yazdığı konuya dokunulmaz.
    const edges = (await Promise.all(documentIds.map((id) => documentRunningHeaders(service, id)))).flat();
    const keep = topics.map(
      (title, index) =>
        !isRunningHeader(title, edges) && !(topicNodeIds[index] && isJunkTopicTitle(title)),
    );
    if (keep.some((kept) => !kept) && keep.some(Boolean)) {
      topics = topics.filter((_, index) => keep[index]);
      topicNodeIds = topicNodeIds.filter((_, index) => keep[index]);
      if (scheduleTopics.length === keep.length) scheduleTopics = scheduleTopics.filter((_, index) => keep[index]);
    }
  }

  // Belgesiz hazırlık da konu konu kurulur (19 Ekim 2026): önceden takvim yalnız belgeden doluyordu,
  // belgesiz yol kalıp şablondan çıkıyordu (beş konu için konusuz tek "Giriş Dersi").
  const topicOnly = !documentIds.length && v2 && topics.length > 0;
  if (topicOnly) scheduleTopics = topicOnlyScheduleTopics(topics, parsed.data.hardTopics ?? [], knownTopics);

  const hardSet = new Set(
    (parsed.data.hardTopics ?? []).map((t) => t.trim().toLocaleLowerCase("tr")),
  );
  // Sihirbaz çalışma günü sormuyor (kıyas ürünü da sormuyor). Sorulmadıysa her gün sayılır: 19 Ekim 2026'da
  // 25 gün sonraki sınavın planı yalnız hafta içiyle 18 güne indi ve son güne on konu yığıldı.
  // Öğrenci günleri hazırlık ayarlarından daraltabilir; seçim kayda geçer.
  const studyDays = prepStudyDays(parsed.data.studyDays);
  const dailyMinutes = prepDailyMinutes(parsed.data.dailyMinutes);
  const bandGrade = {
    ortaokul: "7. sınıf",
    lise: "10. sınıf",
    sinav: "12. sınıf",
    universite: "Mezun",
  } as const;
  const studyBand = parsed.data.learningPreferences?.studyBand;
  if (studyBand) {
    const { data: profile } = await service.from("profiles").select("grade_level").eq("id", userId).maybeSingle();
    if (!profile?.grade_level) {
      await service.from("profiles").update({ grade_level: bandGrade[studyBand] }).eq("id", userId);
    }
  }

  let scheduleSummary: ReturnType<typeof buildExamScheduleV2> | null = null;
  let scheduleDrafts: ReturnType<typeof scheduleSessionsToNodeDrafts> | null = null;
  let v2Nodes:
    | {
        kind: import("@/lib/learning/exam-prep-plan").PlanNodeKind;
        title: string;
        day_index: number;
        sort_order: number;
        status: "ready" | "locked";
      }[]
    | undefined;

  if (v2 && scheduleTopics.length) {
    const modalities = parsed.data.learningPreferences?.modalities ?? [];
    const includeAudio = !(
      modalities.includes("reading") &&
      modalities.includes("practice") &&
      !modalities.includes("listening") &&
      !modalities.includes("watching")
    );
    // Ara sınavlar (vize, quiz): belgeden ve öğrencinin takviminden; okuma düşerse kontrol adımı konmaz.
    const checkpoints = await loadScheduleCheckpoints(service, {
      userId,
      documentIds,
      examDate: parsed.data.examDate,
    }).catch(() => []);
    scheduleSummary = buildExamScheduleV2({
      daysToExam: daysUntilExam(parsed.data.examDate),
      dailyMinutes,
      availability: parsed.data.availability,
      studyDays,
      topics: scheduleTopics,
      targetScore: parsed.data.targetScore,
      includeAudio,
      checkpoints,
    });
    scheduleDrafts = mergeStudyPathTemplate(
      scheduleSessionsToNodeDrafts(scheduleSummary.sessions),
      includeAudio ? undefined : { skipKinds: ["podcast", "oral"] },
    );
    v2Nodes = scheduleDrafts.map((d, index) => ({
      kind: d.kind,
      title: d.title,
      day_index: d.dayIndex,
      sort_order: d.sortOrder,
      status: (index === 0 ? "ready" : "locked") as "ready" | "locked",
    }));
  }

  // Belgesiz ders yolu planı (`ROADMAP_CREATE`, 2 Kredi): hiç belge (hazır ya da okunmakta) yokken. Yalnız iskelet
  // yazılır, hiçbir adım ön-üretilmez. Kurulum düşerse iade.
  const withoutDocuments = documentIds.length === 0 && !(parsed.data.pendingDocumentIds ?? []).length;
  let roadmapReservation: string | null = null;
  if (withoutDocuments) {
    const reservation = await reserveCredits(service, userId, "ROADMAP_CREATE", `roadmap:${userId}:${crypto.randomUUID()}`);
    if (!reservation.ok) return creditRefusalResponse(reservation);
    roadmapReservation = reservation.reservationId;
  }

  const result = await insertExamPrepGraph(service, {
    userId,
    // Otomatik başlık ortak temizleyiciden (1 Aralık 2026): "A , B" ve çift boşluk kayda girmez.
    title: tidyTitleSpacing(parsed.data.title),
    examType: parsed.data.examType,
    topics,
    examDate: parsed.data.examDate,
    targetScore: parsed.data.targetScore,
    documentId: documentIds[0] ?? null,
    nodes: v2Nodes,
  });

  if ("error" in result) {
    reportPrepError(new Error(result.error ?? "exam_prep_failed"), { step: "create", code: "exam_prep_insert_failed" });
    if (roadmapReservation) await refundCredits(service, roadmapReservation).catch(() => undefined);
    return errorResponse(500, result.error ?? "exam_prep_failed", roadmapReservation ? { refunded: true } : {});
  }
  if (roadmapReservation) {
    await commitCredits(service, roadmapReservation).catch((error: unknown) => {
      console.error("roadmap_credit_commit_failed", { cause: error instanceof Error ? error.message : "unknown" });
      reportPrepError(error, { step: "create", code: "roadmap_credit_commit_failed", prepId: result.prepId });
    });
  }

  // Belgesiz: takvimin geçici konu kimlikleri (topic:i) kayıtlı konuların kimliğine çevrilir; düğüm
  // rotası konuyu session_meta.topicId ile arıyor.
  if (topicOnly && scheduleSummary) {
    const { data: savedTopics } = await service
      .from("exam_prep_topics")
      .select("id, sort_order")
      .eq("exam_prep_id", result.prepId);
    const idFor = topicIdMap((savedTopics ?? []) as { id: string; sort_order: number }[]);
    scheduleSummary = remapTopicIds(scheduleSummary, idFor);
    scheduleDrafts = remapTopicIds(scheduleDrafts, idFor);
  }
  // Belgeli: öğrencinin elle eklediği konunun geçici kimliği (added:…) de kayıtlı konunun kimliğine çevrilir
  // (6 Kasım 2026; çevrilmeyince düğüm ilk konunun sayfalarından yazılıyordu).
  if (!topicOnly && scheduleSummary && scheduleTopics.some((topic) => String(topic.id ?? "").startsWith(ADDED_TOPIC_ID_PREFIX))) {
    const { data: savedTopics } = await service
      .from("exam_prep_topics")
      .select("id, sort_order")
      .eq("exam_prep_id", result.prepId);
    const idFor = addedTopicIdMap(scheduleTopics, (savedTopics ?? []) as { id: string; sort_order: number }[]);
    if (idFor.size) {
      scheduleSummary = remapTopicIds(scheduleSummary, idFor);
      scheduleDrafts = remapTopicIds(scheduleDrafts, idFor);
    }
  }

  await service
    .from("exam_preps")
    .update({
      daily_minutes: dailyMinutes,
      study_days: studyDays,
      hard_topics_self: parsed.data.hardTopics ?? [],
      learning_preferences: withKnownCurriculum(learningPreferences),
      ...(scheduleSummary
        ? {
            schedule_v2: {
              fits: scheduleSummary.fits,
              ...(scheduleSummary.availability ? {
                availability: scheduleSummary.availability,
                slots: scheduleSummary.slots,
                unscheduledCount: scheduleSummary.unscheduledCount,
              } : {}),
              availableMinutes: scheduleSummary.availableMinutes,
              requiredMinutes: scheduleSummary.requiredMinutes,
              cutTopicIds: scheduleSummary.cutTopicIds,
              optionsIfTight: scheduleSummary.optionsIfTight,
              studyDayDates: scheduleSummary.studyDayDates,
              orderedTopicIds: scheduleSummary.orderedTopicIds,
              summary: scheduleSummary.summary,
              // Ara sınavlar kayda geçer: yeniden planlama (`redistributeRemainingSchedule`) bunları korur.
              ...(scheduleSummary.checkpoints?.length ? { checkpoints: scheduleSummary.checkpoints } : {}),
              sessions: alignNewSessionSortOrders(
                scheduleSummary.sessions,
                scheduleDrafts ?? [],
                [],
              ),
            },
          }
        : {}),
    })
    .eq("id", result.prepId)
    .eq("user_id", userId);

  if (documentIds.length) {
    await service
      .from("exam_preps")
      .update({ source_document_ids: documentIds })
      .eq("id", result.prepId)
      .eq("user_id", userId);
  }

  const orderWrite = await service
    .from("exam_preps")
    .update({ topic_order_manual: parsed.data.topicOrderManual === true })
    .eq("id", result.prepId)
    .eq("user_id", userId);
  if (orderWrite.error && !missingColumn(orderWrite.error)) {
    console.error("topic order flag", orderWrite.error.message);
  }

  // Faz 2 (madde 7.4): ilk ekran 5 saniyenin altında. İstek yalnız yol haritasını (düğümler zaten yazıldı) ve
  // 1. ünitenin adımlarını + konusunu tek RPC ile yazar; kalan düğüm/konu yazımı, kaynak çelişkisi yargısı (model
  // çağrısı) ve uyarlanabilir plan anlık görüntüsü yanıttan sonra koşar. Kalan iş kayda yazılır (`setup_finish`):
  // arka plan işi yarıda kesilirse hazırlık sayfası açılınca kaldığı yerden sürer. Sütun yoksa (göç uygulanmadı)
  // kalan iş eskisi gibi istek içinde biter.
  const nodeWrites: SetupNodeWrite[] = scheduleSummary
    ? [...sessionMetaBySortOrder(scheduleDrafts ?? [])].map(([sort_order, meta]) => ({ sort_order, meta }))
    : [];
  const { data: prepTopics } = await service
    .from("exam_prep_topics")
    .select("id, label, sort_order")
    .eq("exam_prep_id", result.prepId)
    .order("sort_order");
  const topicWrites: SetupTopicWrite[] = (prepTopics ?? []).map((topic) => {
    const isHard = hardSet.has(String(topic.label).trim().toLocaleLowerCase("tr"));
    return {
      id: topic.id as string,
      document_topic_node_id: topicNodeIds[topic.sort_order as number] ?? null,
      // Self-report only — measured_level stays null until diagnostic. Zor diye işaretlenen
      // konu kurulumdaki düzeyden yüksek başlamaz (en çok "duymuştum").
      familiarity: isHard
        ? parsed.data.familiarity === "new"
          ? "new"
          : "heard"
        : (parsed.data.familiarity ?? null),
      measured_level: "unknown",
      diagnostic_status: "unmeasured",
      source_refs: scheduleTopics[topic.sort_order as number]?.sourceRefs ?? [],
      // Ana ünitenin alt başlıkları (Faz 10); eski modelde alan gönderilmez.
      ...(scheduleTopics[topic.sort_order as number]?.subtopics?.length
        ? { subtopics: [...scheduleTopics[topic.sort_order as number]!.subtopics!] }
        : {}),
    };
  });
  const setupSplit = splitSetupWrites(nodeWrites, topicWrites);
  await applySetupWrites(service, { prepId: result.prepId, userId, ...setupSplit.now });
  const setupFinish: PrepSetupFinish = {
    v: 1,
    startedAt: new Date().toISOString(),
    nodes: setupSplit.later.nodes,
    topics: setupSplit.later.topics,
    contradictions: {
      documentIds,
      topics: scheduleTopics.map((topic) => ({
        title: topic.title,
        sources: (topic.sourceRefs ?? []).map((source) => ({ documentId: source.documentId, pages: source.pages })),
      })),
    },
    masterPlan: Boolean(scheduleSummary),
  };
  const setupDeferred = await saveSetupFinish(service, { prepId: result.prepId, userId, finish: setupFinish });
  if (setupDeferred) {
    after(() => runPrepSetupFinish(service, { prepId: result.prepId, userId, finish: setupFinish, persisted: true }));
  } else {
    await runPrepSetupFinish(service, { prepId: result.prepId, userId, finish: setupFinish, persisted: false });
  }

  // Kurulumun Hızlı Tarama yanıtları bu hazırlığın netine sayılsın (yanıttan önce: hazırlık sayfası ilk açılışta görsün).
  if (parsed.data.levelScanTokens?.length) {
    await linkScanResponsesToPrep(service, { userId, prepId: result.prepId, tokens: parsed.data.levelScanTokens }).catch(
      (error) => console.warn("scan_link_failed", error instanceof Error ? error.message : String(error)),
    );
  }

  // Hızlı başlatma: henüz okunan belgeler hazırlığa bekleyen olarak bağlanır (kurulumun belgeleri hariç).
  const mapped = new Set([...(parsed.data.documentIds ?? []), ...(parsed.data.documentId ? [parsed.data.documentId] : [])]);
  const pendingIds = (parsed.data.pendingDocumentIds ?? []).filter((id) => !mapped.has(id));
  const pendingRecorded = pendingIds.length
    ? await recordPendingMaterials(service, { prepId: result.prepId, userId, documentIds: pendingIds })
    : 0;
  // Pencereli işleme (31 Ekim 2026): bekleyen belgelerin pencere işçisi hemen başlar; öğrenci hazırlık sayfasına
  // geçmeden ilk pencere okunmaya, haritalanmaya başlar (şerit de dürter; aynı anda tek işçi).
  if (pendingRecorded) {
    const origin = new URL(request.url).origin;
    after(() => requestPendingAdvance({ origin, userId, prepId: result.prepId }));
  }

  // Ders yolu yalnız iskelet (3 Aralık 2026, Merkezi Kredi): konular, adımlar ve her adımın kredi/tahmini süre bilgisi.
  // İçerik öğrenci `Aç ({X} Kredi)` deyince üretilir. Belgenin öğretmen analizi belge işlemenin parçasıdır (adım içeriği
  // değil, öğrenciden kredi düşmez): belge yüklenince başlamamışsa burada yanıttan sonra başlar; ders açılınca hazır olsun.
  // TEK istisna (10 Aralık 2026, T-2): hesabın İLK hazırlığıysa yolun ilk dersi analizden sonra önden yazılır (kredisiz;
  // açılınca 5 Kredi). Uygunluk (`decideFirstLessonPrefetch`) ve yazım ayrı fonksiyonda; ikinci hazırlıkta hiçbir şey olmaz.
  if (v2) {
    const prefetchOrigin = new URL(request.url).origin;
    after(async () => {
      // Hazırlık Motoru Aşama 1 (12 Aralık 2026): bayrak `prep_engine_jobs` açıksa iş kalıcı kuyruğa yazılır ve dakikalık
      // işçi aynı adımları koşar (yeniden deneme, kira). Bayrak kapalıysa ya da kuyruğa yazılamazsa aşağıdaki yol aynen.
      // Aşama 3 (gölge): Ders Omurgası işi; yalnız kuyruk ve `prep_spine_shadow` açıkken yazılır, iş analizi kendisi bekler.
      await queuePrepJob(service, { kind: "spine_build", prepId: result.prepId, userId, requireFlag: PREP_SPINE_SHADOW_FLAG });
      if (await queuePrepJob(service, { kind: "first_lesson", prepId: result.prepId, userId, payload: { origin: prefetchOrigin } })) return;
      const documentIds = await loadPrepDocumentIds(service, result.prepId).catch((error: unknown) => {
        reportPrepError(error, { step: "create", code: "prep_documents_read_failed", prepId: result.prepId });
        return [] as string[];
      });
      if (documentIds.length) {
        await Promise.race([
          ensureTeacherAnalyses(service, { userId, documentIds }).catch((error: unknown) =>
            reportPrepError(error, { step: "create", code: "teacher_analysis_failed", prepId: result.prepId }),
          ),
          new Promise((resolve) => setTimeout(resolve, TEACHER_ANALYSIS_WAIT_MS)),
        ]);
      }
      await requestFirstLessonPrefetch(service, { origin: prefetchOrigin, userId, prepId: result.prepId }).catch((error: unknown) =>
        reportPrepError(error, { step: "create", code: "first_lesson_request_failed", prepId: result.prepId }),
      );
    });
  }

  return NextResponse.json({
    ok: true,
    prepId: result.prepId,
    days: result.days,
    pendingMaterials: pendingRecorded,
    intakeMode: v2 && topicNodeIds.some(Boolean) ? "v2" : "legacy",
    schedule: scheduleSummary
      ? {
          fits: scheduleSummary.fits,
          summary: scheduleSummary.summary,
          optionsIfTight: scheduleSummary.optionsIfTight,
          cutTopicIds: scheduleSummary.cutTopicIds,
          sessionCount: scheduleSummary.sessions.length,
        }
      : null,
  });
}
