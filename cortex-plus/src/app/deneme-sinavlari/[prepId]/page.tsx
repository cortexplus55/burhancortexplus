import { matchingProgramme } from "@/lib/curriculum/university-courses";
import { practiceRoot } from "@/lib/learning/local-practice/gate";
import { generalLessonEntry } from "@/lib/learning/local-practice/server";
import { verifiedExamTopics } from "@/lib/learning/verified-exam-scope";
import { programPractice } from "@/lib/curriculum/program-practice";
import { readExamGoal, readProgramGoal } from "@/lib/learning/target-plan";
import { randomUUID } from "node:crypto";
import type { MasteryBadge } from "@/lib/learning/mastery-policy";
import { officialPlanNote, officialSourceNote, readCurriculumRef } from "@/lib/curriculum/registry";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { activePathNode } from "@/lib/learning/path-step-access";
import { reindexEvictedForPrep } from "@/lib/documents/vector-lifecycle";
import { embedTexts } from "@/lib/rag/pipeline";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { FirstLessonLevel } from "@/components/level-check/first-lesson-level";
import { firstLessonUnits } from "@/lib/level-check/first-lesson";
import { unitCheckOffer } from "@/lib/level-check/unit-offer";
import { MasteryAnalysis, PersonalPlanPanel } from "@/components/level-check/mastery-map";
import { loadMapInputs } from "@/lib/mastery-map/load";
import { prepNetEstimate } from "@/lib/mastery-map/net-load";
import { ExamPrepHome, type LearningTrackingView } from "@/components/parity/exam-prep-home";
import { requireStudentArea } from "@/lib/auth/session";
import { getSessionUserContext } from "@/lib/auth/session-context";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { loadOrBackfillTopics } from "@/lib/learning/exam-prep-topics";
import { topicProgress } from "@/lib/learning/exam-prep-progress";
import { ensurePathSkeletonNodes, ensurePrepNodes } from "@/lib/learning/exam-prep-insert";
import {
  daysUntilExam,
  type PlanNodeKind,
} from "@/lib/learning/exam-prep-plan";
import { pathCompletion } from "@/lib/learning/prep-metrics";
import { PREP_WIDE_TARGET_KINDS, prepWideTargetTopic, rankFinalStepTopics } from "@/lib/learning/prep-wide-target";
import {
  examPrepHomeHref,
  examPrepIntroHref,
  examPrepNodeHref,
  examPrepTopicHref,
} from "@/lib/learning/exam-prep-hrefs";
import {
  isFeatureEnabled,
  ADAPTIVE_LEARNING_FLAG,
  PDF_LEARNING_V2_FLAG,
} from "@/lib/admin/feature-flags";
import { createServiceClient } from "@/lib/supabase/server";
import { resumeStalePrepSetup } from "@/lib/learning/prep-setup-finish";
import { maybeRescheduleMissedDays } from "@/lib/learning/missed-day-reschedule";
import { pathSkipKindsForView } from "@/lib/billing/node-free-meter";
import {
  buildLearningIndicators,
  MASTERY_ROW_COLUMNS,
  masterySnapshotFromRow,
  withStepCoverage,
  freePathUnblockIds,
  masteryByPlannedTopic,
  topicMasteryView,
  type TopicMasterySnapshot,
} from "@/lib/learning/learning-tracking";
import { topicStepCounts, topicStepShares } from "@/lib/learning/topic-step-coverage";
import { countOpenMisconceptions, withOpenMisconceptions } from "@/lib/learning/misconception-store";
import { parseLearningPreferences } from "@/lib/learning/exam-prep-ui-path";
import { examTimeFromPreferences } from "@/lib/learning/exam-time";
import { istanbulDay } from "@/lib/istanbul-day";
import { daysBetween, isIsoDay } from "@/lib/learning/path-dates";
import { savedPlanPrice } from "@/lib/learning/saved-plan-price";
import { studyAvailabilitySchema } from "@/lib/learning/study-availability";
import { prepDailyMinutes, prepStudyDays } from "@/lib/learning/exam-schedule-v2";
import { shouldShowLevelNode } from "@/lib/learning/path-level";
import { materialKindLabel, prepSourceDocumentIds } from "@/lib/learning/prep-source";
import {
  formatContradictions,
  type TopicContradiction,
} from "@/lib/learning/source-contradictions";
import { attemptTopicFields, buildPrepProgressView, solvedQuestions } from "@/lib/learning/prep-progress-view";
import { loadPrepMockResults } from "@/lib/learning/prep-mock-results";
import { retentionFromTopics } from "@/lib/learning/prep-radar";
// Günü gelen tekrar (20 Ekim 2026): "Bugün N tekrar"; anahtar kapalıysa ya da tablo yoksa 0.
import { dueReviewCountForPrep } from "@/lib/learning/review-items-store";
import { countPendingMaterials } from "@/lib/learning/pending-materials";
import { coverageBadgeText, processedCoverage } from "@/lib/documents/page-coverage";
import { examDatePassed, examResultDue } from "@/lib/learning/exam-result";
import { EXPRESS_MODE_FLAG, expressWindow } from "@/lib/learning/express-mode";
import { loadExamBaseline } from "@/lib/learning/exam-result-load";
import { createReadinessToken } from "@/lib/learning/readiness-snapshot";
import { loadPrepRadio } from "@/lib/learning/prep-radio-server";
import { appOrigin } from "@/lib/app-url";
import { poolLessonPreview } from "@/lib/content-pool/lesson-preview";
import { loadPlusPrices } from "@/lib/billing/plan-prices";
import { campOffer } from "@/lib/camp/offer";
import { CampCard } from "@/components/camp/camp-card";
import { InstallAppCard } from "@/components/pwa/install-app-card";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bestAttemptPct } from "@/lib/learning/best-attempt";
import { tidyTitleSpacing } from "@/lib/text/title-spacing";
import { measuredAttemptFields, measuredAttemptScore, measuredPct } from "@/lib/learning/measured-score";

export const metadata = { title: "Sınav hazırlığı" };
export const dynamic = "force-dynamic";

async function loadTopicWarnings(
  supabase: SupabaseClient,
  prepId: string,
): Promise<Record<string, string>> {
  const { data, error } = await supabase
    .from("exam_prep_topics")
    .select("label, contradictions")
    .eq("exam_prep_id", prepId);
  if (error || !data) return {};
  const warnings: Record<string, string> = {};
  for (const row of data as { label?: string; contradictions?: unknown }[]) {
    const label = String(row.label ?? "").trim();
    const items = Array.isArray(row.contradictions)
      ? row.contradictions.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const concept = String((item as TopicContradiction).concept ?? "").trim();
          const claims = Array.isArray((item as TopicContradiction).claims)
            ? (item as TopicContradiction).claims.filter(
                (claim) => claim && typeof claim.value === "string",
              )
            : [];
          return concept && claims.length ? [{ concept, claims }] : [];
        })
      : [];
    const text = formatContradictions(items);
    if (label && text) warnings[label] = text;
  }
  return warnings;
}

/** Ana select'in sütunları (göçten önce de var olanlar). */
const PREP_COLUMNS =
  "id, title, exam_type, study_plan_id, exam_date, created_at, active_topic_id, intro_completed_at, intro_deferred_at, schedule_v2, learning_tracking, target_score, daily_minutes, study_days, hard_topics_self, learning_preferences";

type PrepSourceRow = { document_id?: string | null; source_document_ids?: unknown } | null;
type PrepShareRow = { visibility?: string | null; view_count?: number | null; forked_from?: string | null } | null;

export default async function ExamPrepDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string }>;
  searchParams: Promise<{ kilitli?: string; hatirlatma?: string }>;
}) {
  const { prepId } = await params;
  // Kilitli adımın adresi açıldıysa o adım seçili gelir (düğüm sayfası buraya yönlendirir).
  const { kilitli, hatirlatma } = await searchParams;
  const { supabase, user } = await requireStudentArea();
  const service = createServiceClient();

  // Dalga 1 (6 Kasım 2026, hız paketi): kabuk, anahtar, hazırlık ve profil birbirini beklemez.
  // Hazırlık tek select'le okunur: kaynak belge (document_id, source_document_ids) ve paylaşım
  // (visibility, view_count, forked_from) sütunları canlıda var. Birleşik okuma hata verirse
  // (sütun yok: göçten önceki veritabanı) eski üç okumaya düşülür: önce ana select, sonra kaynak
  // (yoksa yalnız document_id) ve paylaşım ayrı ayrı; eksik sütun sayfayı 404'e düşürmez.
  // Faz 2 (madde 2): oturum bağlamı bu istekte bir kez okunur; profil, plan ve kampanya aynı sözden.
  const sessionContext = getSessionUserContext(user.id, { client: supabase });
  const [shell, trackingV2, mergedPrep, { data: profile }] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    isFeatureEnabled(service, PDF_LEARNING_V2_FLAG),
    supabase
      .from("exam_preps")
      .select(
        "id, title, exam_type, study_plan_id, exam_date, created_at, active_topic_id, intro_completed_at, intro_deferred_at, schedule_v2, learning_tracking, target_score, daily_minutes, study_days, hard_topics_self, learning_preferences, document_id, source_document_ids, visibility, view_count, forked_from",
      )
      .eq("id", prepId)
      .eq("user_id", user.id)
      .maybeSingle(),
    // Faz 2: okul bilgisi oturum bağlamının profilinden (kabukla aynı istek içi okuma).
    sessionContext.then((context) => ({ data: context.profile })),
  ]);

  let prepRead = mergedPrep.data;
  let prepSource: PrepSourceRow = mergedPrep.data;
  let shareRow: PrepShareRow = mergedPrep.data;
  if (mergedPrep.error) {
    const { data: basePrep } = await supabase
      .from("exam_preps")
      .select(PREP_COLUMNS)
      .eq("id", prepId)
      .eq("user_id", user.id)
      .maybeSingle();
    // Ek sütunlar yalnız kaynak/paylaşım okumalarından gelir; hazırlık nesnesinde boş durur.
    prepRead = basePrep
      ? { ...basePrep, document_id: null, source_document_ids: null, visibility: null, view_count: null, forked_from: null }
      : null;
    if (basePrep) {
      const [richSource, shareRead] = await Promise.all([
        supabase.from("exam_preps").select("document_id, source_document_ids").eq("id", prepId).maybeSingle(),
        supabase.from("exam_preps").select("visibility, view_count, forked_from").eq("id", prepId).maybeSingle(),
      ]);
      prepSource = richSource.error
        ? (
            await supabase
              .from("exam_preps")
              .select("document_id")
              .eq("id", prepId)
              .maybeSingle()
          ).data
        : richSource.data;
      shareRow = shareRead.data;
    }
  }

  const prep = prepRead;
  if (!prep) notFound();

  // Synthetic local mode only. Stop before background setup, scheduling and both legacy backfills.
  if (prep.exam_type === "local_general" && prep.exam_date === null && prep.target_score === null) {
    if (!practiceRoot()) notFound();
    const lesson = await generalLessonEntry(service, user.id, prepId, prep.document_id).catch(() => null);
    return (
      <ParitySorShell {...shell} chrome="focus" backHref="/ogretmen">
        <div className="cp-exam-page cp-exam-node">
          <article className="cp-exam-setup-card">
            <p className="cp-lesson-kicker">Sınavsız öğren</p>
            <h1>{lesson?.title ?? "Ders yolu şu an açılamıyor"}</h1>
            {lesson && <p className="text-sm text-[var(--cp-muted)]">{lesson.file} · s. {lesson.page}</p>}
            {lesson ? <a className="cp-exam-continue cp-exam-continue--primary min-h-11" href={lesson.href}>Derse başla</a> :
              <a className="cp-exam-continue min-h-11" href={"/deneme-sinavlari/" + prepId}>Yeniden dene</a>}
          </article>
        </div>
      </ParitySorShell>
    );
  }

  // Hiçbir adım önceden yazılmaz (3 Aralık 2026, Merkezi Kredi): eski "Sıradaki hazır değilse arka planda yazılır"
  // (18 Ekim 2026) kalktı; içerik öğrenci `Aç ({X} Kredi)` deyince üretilir.
  // Faz 2 (madde 7.4): kurulumun arka plan yarısı yarıda kesildiyse (fonksiyonun ömrü bitti) burada kaldığı yerden
  // sürer. Yanıttan sonra; iş yoksa tek satır okuma.
  after(() => resumeStalePrepSetup(service, { prepId, userId: user.id }).catch(() => "failed" as const));
  // Soğuk bellek (5 Kasım 2026): bu hazırlığın gömmeleri tahliye edildiyse arka planda yeniden indekslenir (yalnız gömme çağrısı).
  after(() => reindexEvictedForPrep(service, prepId, embedTexts).catch(() => 0));
  // Kaçırılan günler (8 Kasım 2026): bitmemiş adımın günü geçtiyse kalan plan bugünden sınava yeniden dağıtılır.
  // Yanıttan sonra; bir sonraki açılışta görünür. Bu iş yalnız deneme notlanınca çalışıyordu.
  after(() =>
    maybeRescheduleMissedDays(service, user.id, { prepId, reason: "missed_day" }).catch(() => undefined),
  );

  const rawSourceIds = prepSource?.source_document_ids;
  const sourceIds = prepSourceDocumentIds({
    documentId: (prepSource?.document_id as string | null) ?? null,
    sourceDocumentIds: Array.isArray(rawSourceIds)
      ? rawSourceIds.filter((id): id is string => typeof id === "string")
      : [],
  });
  const forkedFrom = shareRow?.forked_from ?? null;

  // Dalga 2: hazırlığa bağlı okumalar aynı anda. Yol düğümlerinin yazımı (ensure*) kendi sırasıyla ve
  // sunucu anahtarıyla (6 Kasım 2026): öğrenci rolünün yol tablolarına yazma izni kapandı. Hazırlık
  // yukarıda sahibine göre okundu. Düğüm okuması yazımdan sonra.
  const [
    { data: sourceRows },
    creatorLabel,
    prepTopics,
    { data: nodeRows },
    skipKinds,
    { data: masteryRows },
    openCount,
    [{ data: pathAttemptRows }, { data: gapRows }, { data: openMissRows }],
    topicWarnings,
    allMockResults,
  ] = await Promise.all([
    sourceIds.length
      ? supabase
          .from("documents")
          // `*`: hızlı başlatmanın part_of sütunu göçten önce de okunur.
          .select("*")
          .in("id", sourceIds)
          .eq("user_id", user.id)
          .is("deleted_at", null)
      : Promise.resolve({ data: [] as { id: string; file_name: string; mime_type: string | null; page_count: number | null }[] }),
    // Okuldan katılınan hazırlıkta "Oluşturan" asıl sahibin ilk adı. Başkasının
    // profili RLS'e takıldığı için servis anahtarıyla, yalnız ad okunur.
    (async () => {
      if (!forkedFrom) return "Sen";
      const { data: source } = await service.from("exam_preps").select("user_id").eq("id", forkedFrom).maybeSingle();
      const { data: owner } = source?.user_id
        ? await service.from("profiles").select("full_name").eq("id", source.user_id as string).maybeSingle()
        : { data: null };
      return String(owner?.full_name ?? "").trim().split(/\s+/)[0] || "Okul arkadaşın";
    })(),
    loadOrBackfillTopics(supabase, prep.id, prep.study_plan_id),
    (async () => {
      await ensurePrepNodes(service, prep);
      await ensurePathSkeletonNodes(service, prep.id);
      return supabase
        .from("exam_prep_nodes")
        .select("id, kind, title, day_index, sort_order, status, session_meta")
        .eq("exam_prep_id", prepId)
        .order("sort_order");
    })(),
    pathSkipKindsForView(service, user.id, supabase),
    trackingV2
      ? supabase
          .from("exam_prep_topic_mastery")
          .select(MASTERY_ROW_COLUMNS)
          .eq("exam_prep_id", prepId)
      : Promise.resolve({ data: null }),
    // Yalnız çözülmemiş yanılgılar (20 Ekim 2026); sütun yoksa hepsi açık sayılır.
    trackingV2 ? countOpenMisconceptions(supabase, { prepId }) : Promise.resolve(0),
    // İlerleme sekmesi (kıyas ürünü düzeni): haftalık tablo, tempo, denemeler ve
    // bilgi eksikleri gerçek kayıtlardan. Tahmin uydurulmuyor; kayıt yoksa
    // bölüm "ilk derslerinden sonra görünür" diyor.
    Promise.all([
      // `payload` cevap anahtarı taşır: yalnız sunucu anahtarıyla okunur (göç 20261119150000), sahiplik süzgeciyle.
      service
        .from("exam_prep_node_attempts")
        // Açık (bitmemiş) kayıt da okunur (3 Aralık 2026): etkin adım daha önce açıldıysa "Devam et · 0 Kredi" (ek sorgu yok).
        .select("node_id, score, total, created_at, payload, topic_id, status")
        .eq("exam_prep_id", prepId)
        .eq("user_id", user.id)
        .in("status", ["completed", "active"])
        .order("created_at", { ascending: false })
        .limit(500),
      withOpenMisconceptions((onlyOpen) => {
        const query = supabase
          .from("exam_prep_misconceptions")
          .select("claim, topic_label, question_preview, source_kind")
          .eq("exam_prep_id", prepId);
        return (onlyOpen ? query.is("resolved_at", null) : query)
          .order("created_at", { ascending: false })
          .limit(5);
      }),
      // Final adımlarının konusu için açık yanlışların konusu (Paket I #8, `finalStepTopic`).
      trackingV2
        ? withOpenMisconceptions((onlyOpen) => {
            const query = supabase.from("exam_prep_misconceptions").select("topic_label").eq("exam_prep_id", prepId);
            return (onlyOpen ? query.is("resolved_at", null) : query).limit(300);
          })
        : Promise.resolve({ data: [] as { topic_label: string | null }[] }),
    ]),
    loadTopicWarnings(supabase, prepId),
    // Notlanmış denemeler kendi kaydından (10 Kasım 2026): yol adımı kilitliyken çözülen deneme de İlerleme'de görünür.
    loadPrepMockResults(supabase, user.id, prepId),
  ]);

  // Bitmiş kayıtlar (puan, tarih, ilerleme) ve açılmış ama bitmemiş adımlar ayrı.
  const attemptRows = (pathAttemptRows ?? []).filter((row) => (row as { status?: unknown }).status !== "active");
  const openedNodeIds = [
    ...new Set(
      (pathAttemptRows ?? [])
        .filter((row) => (row as { status?: unknown }).status === "active" && typeof row.node_id === "string")
        .map((row) => row.node_id as string),
    ),
  ];
  const sourceById = new Map((sourceRows ?? []).map((row) => [row.id as string, row]));
  const parentOf = (row: unknown) =>
    typeof (row as { part_of?: unknown }).part_of === "string" ? (row as { part_of: string }).part_of : null;
  // Pencereli işleme (31 Ekim 2026): büyük kitabın parçaları (baş kopyası + pencereler) tek kaynak olarak görünür;
  // sayfa sayısı hazırlıktaki parçaların toplamı.
  const pagesByParent = new Map<string, number>();
  for (const row of sourceRows ?? []) {
    const parent = parentOf(row);
    if (parent) pagesByParent.set(parent, (pagesByParent.get(parent) ?? 0) + (typeof row.page_count === "number" ? row.page_count : 0));
  }
  const shownParents = new Set<string>();
  const materials = sourceIds.flatMap((id) => {
    const row = sourceById.get(id);
    if (!row) return [];
    // Hızlı başlatmanın baş kopyası (document-head.ts): ana belge de hazırlıktaysa bir kez görünür; bağlantı ana belgeye.
    const parent = parentOf(row);
    if (parent && sourceById.has(parent)) return [];
    if (parent && shownParents.has(parent)) return [];
    if (parent) shownParents.add(parent);
    return [
      {
        id,
        name: (row.file_name as string) || "Belge",
        kindLabel: materialKindLabel({
          mimeType: row.mime_type as string | null,
          pageCount: parent ? pagesByParent.get(parent) ?? null : typeof row.page_count === "number" ? row.page_count : null,
        }),
        href: `/dokumanlar/${parent ?? id}`,
        // Faz 2 (madde 5): kısmen işlenen belge kaynak kartında rozetle görünür (baş kopyası ana belgenin parçasıdır).
        coverageNote: parent ? null : materialCoverageNote(row),
      },
    ];
  });
  const sourceDoc = prepSource?.document_id
    ? sourceById.get(prepSource.document_id as string) ?? null
    : materials[0]
      ? { id: materials[0].id, file_name: materials[0].name }
      : null;

  const topicsMeter = topicProgress(prepTopics);

  const nodeList = (nodeRows ?? []).map((row) => ({
    id: row.id as string,
    kind: row.kind as PlanNodeKind,
    title: row.title as string,
    dayIndex: row.day_index as number,
    sortOrder: row.sort_order as number,
    status: row.status as "locked" | "ready" | "done" | "skipped",
    sessionMeta:
      row.session_meta && typeof row.session_meta === "object"
        ? (row.session_meta as {
            objective?: string;
            sourcePages?: number[];
            durationMinutes?: number;
            activityMinutes?: number;
            role?: string;
            calendarDate?: string;
            topicId?: string;
            topicTitle?: string;
          })
        : null,
  }));

  // Eskiden ücretsiz hesapta paket kilitli adım "Sıradaki" olmazdı: açamaz (24 Ekim 2026, `pathSkipKinds`). Düzeltmeden
  // önce Plus adımında takılmış yol bir kez açılır (`freePathUnblockIds`, tamamlama fonksiyonunun kuralı).
  const unblock = freePathUnblockIds(nodeList, skipKinds);
  const opened = new Set(unblock);
  const nodes = nodeList.map((node) =>
    opened.has(node.id) && node.status === "locked" ? { ...node, status: "ready" as const } : node,
  );
  // kıyas ürünü: yeni hazırlıkta "Devam et" ilk dersi doğrudan açar (3 Ekim 2026).
  // Eskiden önce "Konu seç", sonra zorunlu 8 soruluk tanı geliyordu. Etkin
  // konu yoksa ilk konu etkin olur; tanı yolun başında isteğe bağlı düğümdür.
  let activeTopicId = (prep.active_topic_id as string | null) ?? null;
  const needsActiveTopic = !activeTopicId && prepTopics.length > 0;
  if (needsActiveTopic) activeTopicId = prepTopics[0].id;

  // Etkin konunun adı konu listesinden (ayrı okuma yok); listede yoksa (eski kayıt) bir kez okunur.
  const listedActiveTopic = activeTopicId ? prepTopics.find((topic) => topic.id === activeTopicId) : undefined;
  // Deneme puanı ilerleme kayıtlarından: adımın en yüksek bitişi (29 Kasım 2026: serbest tekrarın düşük puanı
  // deneme puanını düşürmez, `bestAttemptPct`).
  const mockNode = trackingV2 ? nodes.find((n) => n.kind === "written_exam" && n.status === "done") : undefined;
  const listedMockRows = mockNode ? (attemptRows ?? []).filter((row) => row.node_id === mockNode.id) : [];
  const listedMockPct = bestAttemptPct(listedMockRows);
  const listedMockAttempt =
    mockNode && listedMockPct != null ? { score: listedMockPct, total: 100 } : undefined;

  // Dalga 3: yazımlar ve (gerekirse) yedek okumalar aynı anda.
  const [, , activeTopicRead, mockAttempt] = await Promise.all([
    unblock.length
      ? service
          .from("exam_prep_nodes")
          .update({ status: "ready" })
          .eq("exam_prep_id", prep.id)
          .eq("status", "locked")
          .in("id", unblock)
          .then(({ error: unblockError }) => {
            if (unblockError) console.warn("free_path_unblock_failed", { code: unblockError.code });
          })
      : Promise.resolve(),
    needsActiveTopic
      ? service.from("exam_preps").update({ active_topic_id: activeTopicId }).eq("id", prep.id).eq("user_id", user.id)
      : Promise.resolve(),
    activeTopicId && !listedActiveTopic
      ? supabase
          .from("exam_prep_topics")
          .select("label")
          .eq("id", activeTopicId)
          .maybeSingle()
          .then(({ data }) => data as { label?: string | null } | null)
      : Promise.resolve(null),
    mockNode && !listedMockAttempt
      ? supabase
          .from("exam_prep_node_attempts")
          .select("score, total")
          .eq("node_id", mockNode.id)
          .eq("status", "completed")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
          .then(({ data }) => data as { score?: number | null; total?: number | null } | null)
      : Promise.resolve(listedMockAttempt ?? null),
  ]);

  // Tamamlama tek işlevden (Paket I #7, prep-metrics.ts): "Hazırsın" karar ekranı adım sayılmaz.
  const progress = pathCompletion(nodes, skipKinds);
  // Sıralı yol (3 Aralık 2026): "Sıradaki" yolun etkin adımıdır (sırayla ilk bitmemiş ve atlanmamış adım); ileri
  // atlama yok. Öğrenci etkin adımı `Aç ({X} Kredi)` ya da `Atla (0 Kredi)` ile geçer.
  const ready = activePathNode(nodes);
  const hasTopic = Boolean(activeTopicId);
  const needsIntro = false;

  let learningTrackingView = null as LearningTrackingView | null;
  let masterySnapshots: TopicMasterySnapshot[] = [];

  let openMisconceptions = 0;
  let openMisconceptionsKnown = true;

  if (trackingV2) {
    openMisconceptions = openCount ?? 0;
    openMisconceptionsKnown = openCount != null;

    // Konu Hâkimiyeti = adım kapsamı × ipucusuz doğruluk (29 Kasım 2026, P0): kapsam yolun taze düğümlerinden.
    const stepShares = topicStepShares(
      topicStepCounts(
        nodes,
        prepTopics.map((topic) => ({ id: topic.id, label: topic.label, documentTopicNodeId: topic.documentTopicNodeId ?? null })),
        { skipKinds },
      ),
    );
    masterySnapshots = withStepCoverage(
      ((masteryRows ?? []) as Record<string, unknown>[]).map(masterySnapshotFromRow),
      stepShares,
    );
    const topics = masterySnapshots;

    // Planlanan konular konu listesinden (ayrı exam_prep_topics okuması yok).
    const plannedTopicKeys = prepTopics
      .map((t) => String(t.label ?? "").trim())
      .filter(Boolean);

    const mockResults = allMockResults.filter(row => !row.practiceOnly);
    let mockScorePct: number | null = null;
    if (mockAttempt?.total) {
      mockScorePct = Math.round(
        (Number(mockAttempt.score ?? 0) / Number(mockAttempt.total)) * 100,
      );
    } else if (mockResults[0]) {
      // Yol adımı bitmemiş olsa da (kilitliyken çözülen deneme) en son notlanan denemenin puanı sayılır.
      mockScorePct = mockResults[0].pct;
    }

    const indicators = buildLearningIndicators({
      nodes,
      topics,
      plannedTopicKeys,
      verifiedExamTopics: verifiedExamTopics(prep.learning_preferences),
      // Genel Hazırlık = konu hâkimiyetlerinin ortalaması (29 Kasım 2026, P0): tek adım %99'a sıçratmaz.
      topicStepCoverage: stepShares,
      skipKinds,
      mockScorePct,
      targetScore: typeof prep.target_score === "number" ? prep.target_score : null,
      openMisconceptions,
      openMisconceptionsKnown,
    });

    learningTrackingView = {
      programProgressPct: indicators.programProgress.pct,
      programLabel: indicators.programProgress.label,
      topicMasteryPct: indicators.topicMastery.pct,
      topicMasteryLabel: indicators.topicMastery.label,
      measuredTopicCount: indicators.topicMastery.measuredCount,
      unmeasuredTopicCount: indicators.topicMastery.unmeasuredCount,
      examReadinessPct: indicators.examReadiness.pct,
      examReadinessLabel: indicators.examReadiness.label,
      claimFullyReady: indicators.examReadiness.claimFullyReady,
      coveragePct: indicators.examReadiness.components.coveragePct,
      measuredSuccessPct: indicators.examReadiness.components.measuredSuccessPct,
      mockPct: indicators.examReadiness.components.mockPct,
      retentionPct: retentionFromTopics(topics),
    };
  }

  // kıyas ürünü yolun üstünde son biten etkinliği yüzdesiyle gösteriyor ("30% · PODCAST · Sonuçları gör").
  const lastAttempt = (attemptRows ?? []).find((row) => typeof row.node_id === "string");
  // Ölçümsüz bitiş (çözülen soru 0) yüzde yazmaz; kayıttaki `0/1` "%0", eski `1/1` "%100" okunmaz (1 Aralık 2026).
  const lastScore = lastAttempt ? measuredAttemptScore(lastAttempt) : null;
  const lastResult = lastAttempt
    ? {
        nodeId: lastAttempt.node_id as string,
        pct: lastScore ? measuredPct(lastScore.score, lastScore.total) : null,
      }
    : null;
  // kıyas ürünü yolda biten her adımın yüzdesini yazıyor ("30% Podcast"): adımın son bitişi. Tek
  // öğeli bitiş (sorusuz podcast 1/1) puan sayılmaz, yüzde yazılmaz.
  // Biten adımın bitiş günü (30 Ekim 2026): yol "Yarın" değil "Tamamlandı · 29 Eki" yazar. Kayıtlar
  // yeniden eskiye sıralı; adımın son bitişi alınır.
  const nodeDoneOn: Record<string, string> = {};
  for (const row of attemptRows ?? []) {
    const id = typeof row.node_id === "string" ? row.node_id : null;
    if (!id || id in nodeDoneOn || typeof row.created_at !== "string") continue;
    const at = new Date(row.created_at);
    if (!Number.isNaN(at.getTime())) nodeDoneOn[id] = istanbulDay(at);
  }
  // Serbest tekrar adımın yüzdesini düşürmez (29 Kasım 2026): adımın en yüksek bitişi yazılır (`bestAttemptPct`).
  const attemptsByNode = new Map<string, { score?: unknown; total?: unknown }[]>();
  for (const row of attemptRows ?? []) {
    const id = typeof row.node_id === "string" ? row.node_id : null;
    if (!id) continue;
    attemptsByNode.set(id, [...(attemptsByNode.get(id) ?? []), row]);
  }
  const nodeScores: Record<string, number> = {};
  for (const [id, rows] of attemptsByNode) {
    const best = bestAttemptPct(rows, 2);
    if (best != null) nodeScores[id] = best;
  }
  const topicLabels = prepTopics.map((topic) => topic.label);
  // Konunun yüzdesi, durumu ve "N çözüldü" kanıttan ve tek eşleştiriciyle (30 Ekim 2026, `masteryByPlannedTopic`):
  // hâkimiyet satırı konuya adıyla bağlanır, ad varyantı aynı konuya toplanır. Önceden yalnız birebir anahtar
  // okunuyor, "çözüldü" ise düğümün başlığına göre etkinlik kayıtlarından sayılıyordu (kanıt değil).
  const targetScore = typeof prep.target_score === "number" ? prep.target_score : null;
  const masteryByTopic = masteryByPlannedTopic(topicLabels, masterySnapshots);
  const masteryViews = new Map(
    topicLabels.map((label) => {
      const snapshot = masteryByTopic.get(label);
      return [label, snapshot ? topicMasteryView(snapshot, targetScore) : null] as const;
    }),
  );
  // Yol bölümü yalnız ölçülmüş konunun yüzdesini yazar (Paket I #7): ölçülmemiş konu (3 cevaptan az) sayı göstermez.
  const topicPercents: Record<string, number> = {};
  const topicBadges: Record<string, MasteryBadge> = {};
  for (const label of topicLabels) {
    const view = masteryViews.get(label);
    if (!view || view.state === "unmeasured") continue;
    topicPercents[label.trim().toLocaleLowerCase("tr-TR")] = view.percent;
    topicBadges[label.trim().toLocaleLowerCase("tr-TR")] = view.badge;
  }
  const progressView = buildPrepProgressView({
    nodes,
    skipKinds,
    attempts: (attemptRows ?? []).map((row) => ({
      nodeId: row.node_id as string,
      // Ölçümsüz bitiş doğruluğa ve tahmin kapısına girmez (puanı yok); tamamlanma sayımı düğümden.
      ...measuredAttemptFields(row),
      createdAt: row.created_at as string,
      solved: solvedQuestions(row.payload),
      ...attemptTopicFields(row),
    })),
    topicLabels,
    topicRefs: prepTopics.map((topic) => ({
      id: topic.id,
      label: topic.label,
      documentTopicNodeId: topic.documentTopicNodeId ?? null,
    })),
    topicMastery: topicLabels.map((label) => {
      const view = masteryViews.get(label);
      return {
        label,
        confidence: view && view.state !== "unmeasured" ? view.percent : 0,
        state: view?.state ?? "unmeasured",
        badge: view?.badge ?? "unmeasured",
        // Kanıt yalnız ölçüm açıkken var; kapalı eski yolda "çözüldü" kayıtlardan sayılır.
        ...(trackingV2 ? { solved: view?.solved ?? 0 } : {}),
      };
    }),
    gaps: (gapRows ?? []).map((row) => ({
      claim: String(row.claim ?? ""),
      topicLabel: (row.topic_label as string | null) ?? null,
      detail: (row.question_preview as string | null) ?? null,
      sourceKind: (row as { source_kind?: string | null }).source_kind ?? null,
    })),
    examDate: (prep.exam_date as string | null) ?? null,
    targetScore: typeof prep.target_score === "number" ? prep.target_score : null,
    dailyMinutes: typeof prep.daily_minutes === "number" ? prep.daily_minutes : null,
    measuredReadinessPct: learningTrackingView?.examReadinessPct ?? null,
    mockResults: allMockResults,
  });

  // Yol kartında final adımının konusu (30 Ekim 2026, Paket I #8): açılışta sunucunun seçeceği konuyla aynı
  // seçici (`finalStepTopic`). Önceden kart devralınan 1. konuyu yazıyor, oturum başka konuyu soruyordu.
  // Yalnız görünüm: kayıt değişmez; açılışta rota konuyu kayda yazar.
  const finalRanked = trackingV2
    ? rankFinalStepTopics({
        plannedTopics: topicLabels,
        mastery: masterySnapshots,
        openMisses: ((openMissRows ?? []) as { topic_label?: string | null }[]).map((row) => ({
          topicLabel: row.topic_label ?? null,
        })),
        targetScore: typeof prep.target_score === "number" ? prep.target_score : null,
      }).map((row) => row.label)
    : null;
  const homeNodes = finalRanked
    ? nodes.map((node) => {
        const meta = (node.sessionMeta ?? {}) as Record<string, unknown>;
        const ownTopic = meta.adaptive === "low" || typeof meta.checkpoint === "string";
        if (node.status === "done" || ownTopic || !PREP_WIDE_TARGET_KINDS.has(node.kind)) return node;
        const target = prepWideTargetTopic({
          kind: node.kind,
          requestedTopic: "",
          adaptiveFocus: null,
          practiceTopics: finalRanked,
          mastery: masterySnapshots,
          plannedTopics: topicLabels,
        });
        return target ? { ...node, sessionMeta: { ...(node.sessionMeta ?? {}), topicTitle: target } } : node;
      })
    : nodes;

  const startHref = !hasTopic
    ? examPrepTopicHref(prepId)
    : needsIntro
      ? examPrepIntroHref(prepId)
      : ready
        ? examPrepNodeHref(prepId, ready.id)
        : examPrepHomeHref(prepId);

  // Etkin konunun adı konu listesinden; listede yoksa dalga 3'teki tek okumadan.
  const topicLabel: string | null = activeTopicId
    ? (listedActiveTopic?.label ?? activeTopicRead?.label ?? null)
    : null;

  // Eski hatırlatmaya basıldığında başka cihazda bitirilmiş adımı yeniden açma.
  if (hatirlatma === "1" && ready && !examDatePassed(prep.exam_date as string | null, istanbulDay())) {
    redirect(startHref);
  }

  const scheduleV2 =
    prep.schedule_v2 && typeof prep.schedule_v2 === "object"
      ? (prep.schedule_v2 as {
          summary?: string;
          availability?: unknown;
          unscheduledCount?: number;
          requiredMinutes?: number;
          fits?: boolean;
          optionsIfTight?: string[];
        })
      : null;

  const settings = trackingV2
    ? {
        examDate: (prep.exam_date as string | null) ?? null,
        dailyMinutes: prepDailyMinutes(prep.daily_minutes),
        studyDays: prepStudyDays(prep.study_days),
        hardTopics: Array.isArray(prep.hard_topics_self)
          ? (prep.hard_topics_self as string[])
          : [],
        // Konu seçenekleri konu listesinden (ayrı exam_prep_topics okuması yok).
        topicOptions: prepTopics
          .map((t) => String(t.label ?? "").trim())
          .filter(Boolean),
        preferences: parseLearningPreferences(prep.learning_preferences),
        availability: studyAvailabilitySchema.safeParse(scheduleV2?.availability).data ?? null,
        unscheduledCount: scheduleV2?.unscheduledCount,
        scheduleFits:
          typeof scheduleV2?.fits === "boolean" ? scheduleV2.fits : null,
        optionsIfTight: Array.isArray(scheduleV2?.optionsIfTight)
          ? scheduleV2!.optionsIfTight!
          : [],
      }
    : null;

  // Sınıfla paylaşım (Faz 7, 20 Kasım 2026): bağlantıyı sayfa değil üst simgelerdeki düğme ister
  // (`/api/learning/exam-prep/share-code`: paylaşım kodu, göç yoksa imzalı sınıf daveti; ikisi de mutlak adres).
  // Sınav günü geçince not sorusu / başarı kartı; not göçsüz `learning_preferences`'ta.
  const resultPrefs = parseLearningPreferences(prep.learning_preferences);
  const resultNow = new Date();
  const examTime = examTimeFromPreferences(prep.learning_preferences).time;
  const resultToday = istanbulDay(resultNow);
  const examPassed = examDatePassed(prep.exam_date as string | null, resultToday);
  // Kaydedilmiş notun başlangıcı boşsa (eski kural ya da sonradan gelen kayıt) okurken yeniden hesaplanır (Paket J takip #2).
  const storedResult = resultPrefs.examResult;
  // K034 · Bayrağı yalnız sınavın son tekrar aralığında oku.
  const expressWin = expressWindow(prep.exam_date as string | null, resultNow, prep.learning_preferences);
  const expressTopics = expressWin ? prepTopics.flatMap(topic => {
    const view = masteryViews.get(topic.label);
    return view && view.state !== "unmeasured" && view.badge !== "learned"
      ? [{ title: topic.label, score: view.percent }] : [];
  }).sort((a, b) => a.score - b.score).slice(0, 3) : [];

  // Sınav Radyosu (Faz 7, 20 Kasım 2026): sesi tamamen önbellekte olan kayıtlı podcast'ler, konu ve yol sırasıyla.
  // Dalga 4 ile aynı anda okunur; düşerse boş liste (düğme yok). Hiçbir şey üretilmez, kredi düşmez.
  const radioRead = loadPrepRadio(service, {
    prepId,
    userId: user.id,
    topicLabels: [
      ...prepTopics.map((topic) => String(topic.label ?? "")),
      ...nodes.map((node) => String((node.sessionMeta as { topicTitle?: string } | undefined)?.topicTitle ?? "")),
    ],
  });

  // Dalga 4: kilit + havuz önizlemesi, sınav sonrası başlangıç, ünite kontrolü, hakimiyet haritası ve kamp kartı
  // birbirini beklemez (kilit, dalga 3'teki yol açma yazımından sonra okunur).
  // Faz 2: bekleyen materyal ve tekrar sayıları da bu turda (eskiden sayfanın sonunda iki ayrı sıralı turdu).
  const firstTopicId = ready?.sessionMeta?.topicId ?? activeTopicId;
  const firstTopic = firstTopicId && ready?.kind === "lesson" && trackingV2 && !examPassed &&
    scheduleV2?.requiredMinutes && !openedNodeIds.length && !attemptRows.length &&
    !nodes.some(n => n.status === "done" || n.status === "skipped")
    ? prepTopics.find(t => t.id === firstTopicId || t.documentTopicNodeId === firstTopicId) : null;
  const goal = process.env.NEXT_PUBLIC_YKS_PROGRAM_GOAL === "1" ? readProgramGoal(prep.learning_preferences) : null;
  const [{ previewNode, lessonPreview }, lateBaseline, unitCheck, { mapUnits, prepNet }, camp, pendingMaterials, dueReviews, expressOn, firstPrice, practice] =
    await Promise.all([
      (async () => {
        // Merkezi Kredi (3 Aralık 2026): ücretsiz hesabın konu kilidi kalktı; yolda kilitli (🔒) adım yok.
        // Anında havuz dersi (3 Kasım 2026): sıradaki açık ders düğümünün havuzdaki ilk ekranı.
        const previewNode = ready && ready.kind === "lesson" ? ready : null;
        const previewTopic = previewNode
          ? String((previewNode.sessionMeta as { topicTitle?: string } | undefined)?.topicTitle ?? "").trim()
          : "";
        // Konusu düğümde yazılı değilse (açılışta etkin konuya bağlanır) önizleme yok; yanlış konu metni gösterilmez.
        const lessonPreview = previewNode && previewTopic
          ? await poolLessonPreview(service, { prefs: prep.learning_preferences, topicLabel: previewTopic, title: previewNode.title ?? previewTopic }).catch(() => null)
          : null;
        return { previewNode, lessonPreview };
      })(),
      examPassed && storedResult && storedResult.baselinePct == null
        ? loadExamBaseline(service, { prepId: prep.id as string, userId: user.id })
        : Promise.resolve(null),
      // Plan PR 3: etkin ünite için Ünite Seviye Kontrolü (havuzda ≥3 doğrulanmış soru varsa; tablolar yoksa gösterilmez).
      unitCheckOffer(service, {
        userId: user.id,
        prepId: prep.id as string,
        prefs: prep.learning_preferences,
        topicLabel,
      }),
      // Plan PR 4: resmî kurulumdan hazırlıkta Hakimiyet Haritası + Kişisel Program (tablolar yoksa gösterilmez).
      (async () => {
        const mapUnits = await loadMapInputs(service, { userId: user.id, prefs: prep.learning_preferences });
        const prepNet = mapUnits?.length
          ? await prepNetEstimate(service, { userId: user.id, prepId: prep.id as string, prefs: prep.learning_preferences, mapUnits })
          : null;
        return { mapUnits, prepNet };
      })(),
      // Paket 5: sınava ≤ 7 gün — ücretsiz hesapta mevcut Plus Haftalık'a sakin yönlendirme (Plus'ta gizli).
      prep.exam_date && !examPassed
        ? Promise.all([
            // Faz 2 (madde 2): yalnız gösterim (kampanya şeridi): plan oturum bağlamından, ayrı okuma yok.
            sessionContext.then((context) => context.entitlements),
            loadPlusPrices(service),
          ])
            .then(([ent, prices]) =>
              // Hesap bağlamının bayrağı da şart (8 Kasım 2026): yetkiler kurucuyu ücretsiz sayıyordu, kurucuya Plus satılıyordu.
              campOffer({
                daysLeft: daysUntilExam(prep.exam_date as string),
                examPassed,
                showsUpgradeChrome: ent.showsUpgradeChrome && (shell.account?.showsUpgradeChrome ?? false),
                weeklyKurus: prices.plusWeekly,
              }),
            )
            .catch(() => null)
        : Promise.resolve(null),
      countPendingMaterials(service, { prepId, userId: user.id }),
      dueReviewCountForPrep(service, {
        userId: user.id,
        prepId,
        examDate: (prep.exam_date as string | null) ?? null,
      }),
      // K5 Ekspres mod (bayrak express_mode, öğrencinin hesabında): yalnız pencerede okunur; pencere dışında sorgu yok
      // (sayfanın sorgu bütçesi değişmez).
      expressWin ? isFeatureEnabled(service, EXPRESS_MODE_FLAG, user.id).catch(() => false) : Promise.resolve(false),
      firstTopic ? savedPlanPrice(service, {
        userId: user.id, prepId, topicId: firstTopic.id, preferences: prep.learning_preferences,
        topicLabel: ready?.sessionMeta?.topicTitle?.trim() || firstTopic.label,
      }).catch(() => null) : Promise.resolve(null),
      goal && prep.exam_date && !examPassed ? (async () => {
        if (!await isFeatureEnabled(service, ADAPTIVE_LEARNING_FLAG, user.id)) return [];
        const { data } = await service.from("exam_preps").select("topic_order_manual")
          .eq("user_id", user.id).eq("id", prepId).maybeSingle();
        if (data?.topic_order_manual !== false) return [];
        return programPractice(service, { userId: user.id, prepId, preferences: prep.learning_preferences,
          daysToExam: daysUntilExam(prep.exam_date as string) });
      })().catch(() => []) : [],
    ]);
  const radioItems = await radioRead;
  const pathNodes = firstPrice == null ? homeNodes : homeNodes.map(node =>
    node.id === ready?.id ? { ...node, firstLessonCredits: firstPrice } : node);

  const examResultView = examPassed
    ? {
        prepId: prep.id as string,
        due: examResultDue({
          examDate: prep.exam_date as string | null,
          today: resultToday,
          result: resultPrefs.examResult ?? null,
          snoozedUntil: resultPrefs.examResultSnoozedUntil ?? null,
          feedbackAt: resultPrefs.examFeedbackAt ?? null,
        }),
        // Faz 7 (20 Kasım 2026): "Sınav öncesi hazırlık puanın %X idi" — sayfanın gösterdiği "Hazırlık" puanı; kayıt
        // tarayıcının yazdığı sayıyı değil sunucunun imzaladığı anlık görüntüyü okur.
        readinessPct: progressView.scorePct,
        readinessToken: createReadinessToken({ prepId: prep.id as string, userId: user.id, pct: progressView.scorePct }),
        stored: storedResult
          ? {
              score: storedResult.score,
              baselinePct: storedResult.baselinePct ?? lateBaseline?.pct ?? null,
              baselineSource: storedResult.baselinePct != null ? storedResult.baselineSource : (lateBaseline?.source ?? null),
            }
          : null,
        landingUrl: `${appOrigin()}/`,
      }
    : null;

  const afterFirst = examPassed || storedResult ? [] : firstLessonUnits(
    nodes.filter(n => n.kind === "lesson" && n.status === "done").length,
    prep.learning_preferences, mapUnits,
  );
  return (
    <ParitySorShell {...shell} chrome="focus" backHref="/deneme-sinavlari" minimalTop>
      {afterFirst.length ? <FirstLessonLevel key={prep.id as string} prepId={prep.id as string} units={afterFirst} /> : null}
      {/* 29 Kasım 2026: ilk ekran hazırlığın başlığı, özeti ve çalışma yolu. Ünite seviye kontrolü, hakimiyet haritası,
          pekiştirme önerisi ve kişisel program önce yolun üstünde birkaç ekran yer kaplıyordu; kendi sekmelerinde.
          Kamp teklifi yolun sonunda. */}
      <ExamPrepHome
        studyOwnerId={user.id}
        analysis={
          mapUnits?.length ? (
            <MasteryAnalysis
              prepId={prep.id as string}
              units={mapUnits}
              net={prepNet ?? undefined}
              unitCheck={unitCheck ? { unitId: unitCheck.unitId, unitTitle: unitCheck.unitTitle } : null}
            />
          ) : null
        }
        program={
          mapUnits?.length ? (
            <PersonalPlanPanel
              units={mapUnits}
              daysLeft={prep.exam_date ? (examPassed ? 0 : daysUntilExam(prep.exam_date as string)) : null}
              dailyMinutes={typeof prep.daily_minutes === "number" ? prepDailyMinutes(prep.daily_minutes) : null}
            />
          ) : null
        }
        pathFooter={camp ? <CampCard offer={camp} /> : null}
        prepId={prep.id}
        officialNote={officialPlanNote(prep.learning_preferences) ?? officialSourceNote(readCurriculumRef(prep.learning_preferences))}
        programGoal={goal}
        examGoal={process.env.NEXT_PUBLIC_YKS_PROGRAM_GOAL === "1" ? readExamGoal(prep.learning_preferences) : null}
        programPractice={practice}
        shareTools={{}}
        examResult={examResultView}
        // Başlık ortak temizleyiciden (1 Aralık 2026): kayıtlı eski adlarda "A , B" kalmışsa düzgün yazılır.
        title={tidyTitleSpacing(String(prep.title ?? prep.exam_type))}
        examType={prep.exam_type}
        examDate={prep.exam_date}
        daysLabel={prep.exam_date ? `${daysUntilExam(prep.exam_date)} gün kaldı` : ""}
        progressPct={progress.pct}
        nodes={pathNodes}
        renderId={randomUUID()}
        // İlerleme önbelleği (1 Aralık 2026): bu çizimden sonra biten etkinlik sayfayı açılışta sunucudan yeniletir.
        renderedAt={Date.now()}
        // Yol bölümlerinin "N adım" sayısı üst sayaçla aynı işlevden (Plus türleri ücretsiz hesapta sayılmaz).
        pathSkipKinds={[...skipKinds]}
        lessonPreview={lessonPreview && previewNode ? { nodeId: previewNode.id, preview: lessonPreview } : null}
        hasTopic={hasTopic}
        activeTopicLabel={topicLabel}
        needsIntro={needsIntro}
        introPending={shouldShowLevelNode(
          prep.intro_completed_at as string | null,
          nodes,
          prep.intro_deferred_at as string | null,
        )}
        createdAt={(prep.created_at as string | null) ?? null}
        examTime={examTimeFromPreferences(prep.learning_preferences).time}
        examPlace={examTimeFromPreferences(prep.learning_preferences).place}
        nodeDoneOn={nodeDoneOn}
        startHref={startHref}
        canShare={Boolean(profile?.school_id)}
        initialShared={shareRow?.visibility === "school"}
        scheduleSummary={scheduleV2?.summary ?? null}
        // Planın süresi, kurulumda takvime kaydedilen ihtiyaç. Günlük bütçeyi gün sayısıyla çarpmıyoruz.
        initialPlan={trackingV2 && !examPassed && isIsoDay(prep.exam_date) && typeof prep.daily_minutes === "number" &&
          typeof scheduleV2?.requiredMinutes === "number" ? {
            requiredMinutes: scheduleV2.requiredMinutes,
            dailyMinutes: prep.daily_minutes,
            // daysUntilExam takvim kurmak için en az 1 döndürür. Bugünkü sınavı yarın gibi göstermeyelim.
            daysLeft: daysBetween(resultToday, prep.exam_date),
          } : null}
        learningTracking={learningTrackingView}
        uiV2={trackingV2}
        openMisconceptions={openMisconceptions}
        settings={settings}
        documentId={sourceDoc?.id ?? null}
        documentName={sourceDoc?.file_name ?? null}
        topicsDone={topicsMeter.done}
        topicCount={topicsMeter.total}
        programme={matchingProgramme(prep.exam_type, topicLabels, prep.learning_preferences)}
        topicLabels={prepTopics.map((topic) => topic.label)}
        topicOptions={prepTopics
          .filter((topic) => topic.id && topic.label)
          .map((topic) => ({ id: topic.id, label: topic.label, documentTopicNodeId: topic.documentTopicNodeId ?? null }))}
        materials={materials}
        readinessClaim={learningTrackingView?.claimFullyReady ?? null}
        topicWarnings={topicWarnings}
        progressView={progressView}
        targetScore={typeof prep.target_score === "number" ? prep.target_score : null}
        creatorLabel={creatorLabel}
        schoolName={(profile as { school_name?: string | null } | null)?.school_name ?? null}
        joinedFromSchool={Boolean(forkedFrom)}
        joinCount={Number((shareRow as { view_count?: number } | null)?.view_count ?? 0)}
        lastResult={lastResult}
        nodeScores={nodeScores}
        topicPercents={topicPercents}
        topicBadges={topicBadges}
        lockedPickId={typeof kilitli === "string" ? kilitli : null}
        openedNodeIds={openedNodeIds}
        pendingMaterials={pendingMaterials}
        dueReviews={dueReviews}
        radioItems={radioItems}
        express={
          expressWin && expressOn
            ? {
                days: expressWin.days, examDay: expressWin.examDay, active: Boolean(resultPrefs.expressMode),
                review: {
                  due: dueReviews,
                  weak: expressTopics.map(topic => topic.title),
                  startsAt: examTime ? Date.parse(`${prep.exam_date}T${examTime}:00+03:00`) : null,
                  checkedAt: resultNow.getTime(),
                  examDate: String(prep.exam_date),
                },
              }
            : null
        }
      />
      {/* "Telefonuna Uygulama Gibi Ekle" (20 Kasım 2026, Faz 8): sahibinin hazırlık sayfası = ilk hazırlık kurulmuş.
          Telefon, kurulu değil, 30 günde bir: kararı kart verir; alt çubuğun ve "Devam et" kartının üstünde. */}
      <InstallAppCard milestone="prep_created" placement="dock" />
    </ParitySorShell>
  );
}

function materialCoverageNote(row: Record<string, unknown>): string | null {
  const coverage = processedCoverage({
    pageCount: row.page_count,
    sourcePageCount: row.source_page_count,
    rangeStart: row.page_range_start,
  });
  return coverage ? coverageBadgeText(coverage) : null;
}
