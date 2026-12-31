import { notFound, redirect } from "next/navigation";
import { staleNodeTarget } from "@/lib/learning/stale-node";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { uiV2 } from "@/lib/ui-v2/flags";
import "@/styles/ui-v2-ders.css";
import "@/styles/ui-v2-tekrar.css";
import "@/styles/ui-v2-studyo.css";
import "@/styles/ui-v2-sik.css";
import { ExamNodeSession } from "@/components/parity/exam-node-session";
import { poolSliceForTopic } from "@/lib/content-pool/serve";
import { poolLessonPreview, savedLessonPreview } from "@/lib/content-pool/lesson-preview";
import { parseLearningPreferences } from "@/lib/learning/exam-prep-ui-path";
import { shouldAutoOpenLesson } from "@/lib/learning/lesson-open";
import { readyLessonAfter } from "@/lib/learning/lesson-revisit";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import {
  examPrepLessonRewriteHref,
  examPrepRegenerateHref,
  examPrepLockedHref,
  needsExamIntro,
  opensSavedLesson,
} from "@/lib/learning/exam-prep-hrefs";
import { parseMood, type Familiarity } from "@/lib/learning/session-signals";
import { moodAskedSince } from "@/lib/learning/lesson-open";
import { isFeatureEnabled, PDF_LEARNING_V2_FLAG } from "@/lib/admin/feature-flags";
import { nextRestudyHref, parseRestudyToken } from "@/lib/learning/free-restudy";
import { REGENERATE_KINDS } from "@/lib/learning/regenerate-copy";
import { loadPreviousSets } from "@/lib/learning/regeneration-items";
import { loadRestudyNodes } from "@/lib/learning/restudy-nodes";
import { LEARNED_SKIP_KINDS, topicReviewStateForNode } from "@/lib/learning/learned-skip";
import { TARGETED_FIRST_KINDS } from "@/lib/learning/learned-skip-copy";
import { LearnedSkipBar, TargetedFirstBar } from "@/components/parity/learned-skip-bar";
import { createServiceClient } from "@/lib/supabase/server";
import { parseSessionMeta } from "@/lib/learning/teaching-standards";
import {
  MASTERY_ROW_COLUMNS,
  isMeasuredTopic,
  masteryByPlannedTopic,
  masterySnapshotFromRow,
  topicMasteryPercent,
} from "@/lib/learning/learning-tracking";
import { mayOpenPathStep } from "@/lib/learning/path-step-access";
import { activePathNodeId } from "@/lib/learning/path-active-server";
import { prepTopicMatch } from "@/lib/learning/prep-topic-lookup";
import { prepLanguage } from "@/lib/learning/teacher-brain";
import { prepSourceDocumentIds } from "@/lib/learning/prep-source";
import { parseTopicSourceRefs } from "@/lib/learning/topic-source-refs";
import { formatPageList } from "@/lib/learning/path-source-label";
import { loadTopicSupport } from "@/lib/learning/topic-support-load";
import { FIGURE_APPENDIX_LABEL } from "@/lib/documents/extract-image-text";
import { figureHintsFromRows, type FigureHint } from "@/lib/learning/figure-pages";
import { ALL_TOPICS_KINDS, ALL_TOPICS_LABEL } from "@/lib/learning/prep-wide-target";
import { headers } from "next/headers";
import { deferredReviewRef } from "@/lib/learning/mock-exam/deferred-review";
import { createTimer } from "@/lib/learning/mock-exam/timing";
import { handleNodeRequest } from "@/lib/learning/node/handler";
import { isDistinctStepLabel, pathStepLabel, type StepLabelNode } from "@/lib/learning/path-step-labels";

async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Konuya bağlı etkinlikler: "N kaynak" konunun kendi dosyalarını ve sayfalarını gösterir. Deneme,
 * son kontrol, zayıf nokta gibi bütün hazırlığı kapsayan işler bütün materyalleri gösterir.
 */
const TOPIC_SCOPED_KINDS = new Set<PlanNodeKind>(["lesson", "podcast", "qa", "quiz", "true_false", "spaced"]);

/** Faz 5 tekrar ekranları: konu testi, doğru/yanlış, kartlar. */
const TEKRAR_KINDS: ReadonlySet<string> = new Set(["quiz", "true_false", "flashcards", "spaced"]);
/** Faz 8 (`ui.v2.studyo`): yoldaki podcast ve sözlü adımı stüdyo görünümüyle. */
const STUDYO_KINDS: ReadonlySet<string> = new Set(["podcast", "oral"]);

export const metadata = { title: "Ders" };

export default async function ExamNodePage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string; nodeId: string }>;
  searchParams: Promise<{ konu?: string; tekrar?: string; incele?: string; farkli?: string; yeni?: string; yeniden?: string; set?: string; ac?: string }>;
}) {
  const { prepId, nodeId } = await params;
  const { konu, tekrar, incele, farkli, yeni, yeniden, set, ac } = await searchParams;
  const requestedTopic = typeof konu === "string" ? konu.trim().slice(0, 400) : "";
  // Açılış kritik yolu (3 Kasım 2026): canlıda havuz dersi tıklamadan ilk metne 3,1–4,9 sn. Sorgular sıralıydı
  // (~12 gidiş-dönüş) ve kayıtlı oturum ayrı bir istemci POST'uyla ("resume") okunuyordu. Şimdi bağımsız okumalar
  // iki dalgada paralel, kayıt sunucu çiziminde okunur. Süreler `node_page_timing` log satırında.
  const timer = createTimer();
  const { supabase, user } = await requireStudentArea();
  timer.mark("auth");
  const service = createServiceClient();
  const [shell, resumeEnabled, { data: prep }, { data: node }] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    isFeatureEnabled(service, PDF_LEARNING_V2_FLAG),
    supabase
      .from("exam_preps")
      .select("id, title, exam_type, active_topic_id, intro_completed_at, intro_deferred_at, document_id, learning_preferences, target_score")
      .eq("id", prepId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("exam_prep_nodes")
      .select("id, kind, title, status, session_meta")
      .eq("id", nodeId)
      .eq("exam_prep_id", prepId)
      .maybeSingle(),
  ]);
  timer.mark("prep_node");

  if (!prep) notFound();
  // Silinmiş adım (15 Kasım 2026, H1): plan arkada yeniden dağıtılınca eski bağlantı 404 veriyordu; tıklama anındaki
  // güncel sıradaki adıma (yoksa hazırlık sayfasına) yönlenir.
  if (!node) {
    const target = await staleNodeTarget(service, { prepId, userId: user.id });
    console.info("stale_node_redirect", { prepId, toHome: !target.includes("/dugum/") });
    redirect(target);
  }
  // Sıralı yol (3 Aralık 2026): kilitli adım yalnız yolun etkin adımıysa (eski kayıt) açılır ve ready olur; sırası
  // gelmemiş adım hazırlık sayfasına döner ("Önceki adım Aç ya da Atla ile geçilince açılır"). Gizli adım açılmaz.
  // Etkin adım yalnız kilitli satırda sorulur. Bitirme fonksiyonu kilitli satırı reddeder.
  const lockedActive =
    node.status === "locked" &&
    mayOpenPathStep({ id: node.id as string, status: "locked" }, await activePathNodeId(service, prepId));
  if (node.status === "hidden" || (node.status === "locked" && !lockedActive)) redirect(examPrepLockedHref(prepId, nodeId));
  // Yazılı deneme tek motor: kurulum → practice_exams.
  if (node.kind === "written_exam") {
    redirect(`/deneme-sinavlari/${prepId}/deneme/kurulum`);
  }
  if (lockedActive) {
    await service
      .from("exam_prep_nodes")
      .update({ status: "ready" })
      .eq("id", nodeId)
      .eq("exam_prep_id", prepId)
      .eq("status", "locked");
  }

  const sessionMeta = parseSessionMeta(node.session_meta);
  const topicId = sessionMeta?.topicId ?? prep.active_topic_id;
  // Belgeli hazırlıkta düğüm belgedeki konu düğümünü tutar (`prepTopicMatch`); yalnız `id` ile
  // arama kurulumdaki aşinalığı bulmuyor, her açılışta yeniden soruyordu (18 Ekim 2026).
  const topicMatch = topicId ? prepTopicMatch(topicId) : null;
  // Kayıtlı oturum sunucuda (salt okuma, istemcinin "resume" POST'uyla aynı işlev): açık kayıt varsa ilk çizimle
  // açılır. Kilit kararı aşağıda; kilitliyse yanıt istemciye gitmez.
  const origin = await requestOrigin();
  const readResume = (): Promise<Record<string, unknown> | null> => resumeEnabled
    ? handleNodeRequest({ userId: user.id, service }, { prepId, nodeId, action: "resume", lessonFormat: 3 }, { origin })
        .then(async (res) => (res.ok ? ((await res.json()) as Record<string, unknown>) : null))
        .catch(() => null)
    : Promise.resolve(null);

  // Merkezi Kredi (3 Aralık 2026): ücretsiz hesabın "1. konu açık, gerisi Plus" kilidi kalktı; adımı açan tek koşul
  // kredinin yetmesi (`start.ts`, 402 `INSUFFICIENT_CREDITS`).
  const wave = await Promise.all([
    // Kardeş adımlar (1 Aralık 2026): tanı kararı durumu, ayırt edici adım adı (`pathStepLabel`) türü ve konuyu okur.
    supabase.from("exam_prep_nodes").select("id, kind, title, status, sort_order, session_meta").eq("exam_prep_id", prepId),
    topicMatch
      ? supabase
          .from("exam_prep_topics")
          .select("id, label, familiarity, source_refs")
          .eq("exam_prep_id", prepId)
          .or(topicMatch)
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    resumeEnabled
      ? supabase
          .from("exam_prep_node_attempts")
          .select("id")
          .eq("user_id", user.id)
          .eq("exam_prep_id", prepId)
          .eq("node_id", nodeId)
          .eq("status", "active")
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("study_session_moods")
      .select("mood")
      .eq("user_id", user.id)
      .gte("created_at", moodAskedSince())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("exam_preps").select("source_document_ids").eq("id", prepId).maybeSingle(),
  ] as const);
  timer.mark("wave");

  const [{ data: nodeRows }, { data: topic }, activeRead, { data: moodToday }, { data: sourceIdRow }] = wave;
  // Tanı zorunlu kapı değil (3 Ekim 2026, kıyas ürünü): öğrenci bir etkinliği
  // açtıysa ölçüm ertelenir; seviye tespiti yolun başında düğüm olarak kalır.
  if (needsExamIntro(prep.intro_completed_at, nodeRows ?? [], prep.intro_deferred_at)) {
    await service
      .from("exam_preps")
      .update({ intro_deferred_at: new Date().toISOString() })
      .eq("id", prepId)
      .eq("user_id", user.id);
  }

  // Etiket, düğümün kendi konusundan gelir.
  //
  // Burada yalnızca prep.active_topic_id okunuyordu; üretimi yapan node route
  // ise session_meta.topicTitle'ı tercih ediyor. Öğrenci aktif konu dışında bir
  // düğüm açtığında kurulum ekranı "Üs Kavramı ve Tanımı" derken üretilen ders
  // "Aynı Tabanlı İfadelerde Çarpma ve Bölme" çıkıyordu. İki taraf da aynı
  // önceliği kullanmalı.
  let topicLabel: string | null = sessionMeta?.topicTitle?.trim() || null;
  let topicFamiliarity: Familiarity | null = null;
  let topicSourceRefs: unknown = null;
  let topicRowId: string | null = null;

  if (topicMatch) {
    topicLabel = topicLabel ?? topic?.label ?? null;
    topicSourceRefs = topic?.source_refs ?? null;
    topicRowId = (topic?.id as string | undefined) ?? null;
    // Bu konuya daha önce girildiyse beyan edilen seviye varsayılan olur.
    topicFamiliarity = (topic?.familiarity as Familiarity | null) ?? null;
  }
  if (requestedTopic) topicLabel = requestedTopic;
  // Bütün konuları kapsayan adımın (son kontrol, Hazırsın) başlığı devraldığı 1. konu değil (Paket I #8).
  else if (ALL_TOPICS_KINDS.has(node.kind as PlanNodeKind)) topicLabel = ALL_TOPICS_LABEL;

  // Açık oturum var mı? Yoksa istemci "kaldığın yer" sorgusunu atlar (20 Ekim 2026: yeni derste her
  // açılışta ~5 sn "Kaldığın yer açılıyor" yazıyordu). Yazılı denemede tamamlanmış kağıt incelemesi
  // aynı sorgudan geldiği için orada hep sorulur; okuma düşerse sorulur.
  let openAttempt = true;
  if (resumeEnabled) {
    openAttempt = Boolean(activeRead.error) || Boolean(activeRead.data);
  }
  // Sunucuda okunan kayıt yalnız açık oturum ya da notlanma beklemesi varsa istemciye gider; yoksa istemci eski
  // yoldan kendisi sorar (okuma düştüyse). Yeni açılan adımda (açık kayıt yok) "Kaldığın yer" hiç görünmez.
  // Kayıt okuması kaynak okumalarıyla paralel; yalnız açık kayıt varken (yeni adım yavaşlamaz).
  const resumeBodyPromise = openAttempt ? readResume() : Promise.resolve(null);
  // "Önceki setler" (3 Aralık 2026, kural D): bitmiş adımın eski setleri, 0 Kredi; okuma öbür okumalarla paralel.
  const previousSetsPromise =
    node.status === "done" && REGENERATE_KINDS.has(String(node.kind))
      ? loadPreviousSets(service, { userId: user.id, prepId, nodeId })
      : Promise.resolve([]);
  // Ruh hali günde bir kez (19 Ekim 2026): bugün verildiyse kart atlanır, o cevap kullanılır.
  const todayMood = moodToday?.mood ? parseMood(moodToday.mood) : null;

  // Üretim ekranı "senin notundan çıkıyor" diyebilsin diye kaynak dosya adı.
  // Hazırlık bir belgeye bağlı değilse gösterilmez — olmayan bir güvence
  // vermemek için.
  let oralTopics: { id: string; label: string; pct: number; measured?: boolean }[] = [];
  if (node.kind === "oral") {
    const [{ data: topicRows }, { data: masteryRows }] = await Promise.all([
      supabase.from("exam_prep_topics").select("id, label, sort_order, status").eq("exam_prep_id", prepId).order("sort_order"),
      supabase
        .from("exam_prep_topic_mastery")
        .select(MASTERY_ROW_COLUMNS)
        .eq("user_id", user.id)
        .eq("exam_prep_id", prepId),
    ]);
    // Ölçülmemiş konu seçicide "Ölçülmedi" yazar, "%0" değil (Paket I #7). Hâkimiyet konuya tek eşleştiriciyle
    // bağlanır (`masteryByPlannedTopic`, 30 Ekim 2026): İlerleme ve yol ile aynı sayı.
    const byTopic = masteryByPlannedTopic(
      (topicRows ?? []).map((topic) => String(topic.label ?? "")),
      ((masteryRows ?? []) as Record<string, unknown>[]).map(masterySnapshotFromRow),
    );
    oralTopics = (topicRows ?? []).map((topic) => {
      const snapshot = byTopic.get(String(topic.label ?? ""));
      return {
        id: topic.id,
        label: topic.label,
        pct: snapshot ? topicMasteryPercent(snapshot) : 0,
        measured: isMeasuredTopic(snapshot),
      };
    });
  }

  // "N kaynak": konuya bağlı etkinlikte konunun dosyaları ve sayfaları, öbürlerinde hazırlığın bütün
  // materyalleri. 19 Ekim 2026'ya kadar her derste yedi dosyanın yedisi "bu çalışma şu
  // materyallerden üretildi" diye listeleniyordu; ders yalnız PDF'in iki sayfasından yazılmıştı.
  // source_document_ids ayrı okunur — kolon yoksa tek belgeye düşülür (hazırlık sayfasıyla aynı).
  const rawSourceIds = (sourceIdRow as { source_document_ids?: unknown } | null)?.source_document_ids;
  const sourceIds = prepSourceDocumentIds({
    documentId: (prep.document_id as string | null) ?? null,
    sourceDocumentIds: Array.isArray(rawSourceIds)
      ? rawSourceIds.filter((id): id is string => typeof id === "string")
      : [],
  });
  const { data: sourceRows } = sourceIds.length
    ? await supabase
        .from("documents")
        .select("id, file_name")
        .in("id", sourceIds)
        .eq("user_id", user.id)
        .is("deleted_at", null)
    : { data: [] as { id: string; file_name: string }[] };
  const sourceById = new Map((sourceRows ?? []).map((row) => [row.id as string, row]));
  const topicPages = new Map<string, number[]>();
  if (TOPIC_SCOPED_KINDS.has(node.kind as PlanNodeKind)) {
    for (const ref of parseTopicSourceRefs(topicSourceRefs)) {
      if (!sourceIds.includes(ref.documentId)) continue;
      topicPages.set(ref.documentId, [...(topicPages.get(ref.documentId) ?? []), ...ref.pages]);
    }
  }
  // Konunun yardımcı kaynakları (defter, test, kart fotoğrafı): derse giren her dosya listede olsun.
  const support =
    TOPIC_SCOPED_KINDS.has(node.kind as PlanNodeKind) && topicRowId
      ? await loadTopicSupport(service, { userId: user.id, prepId, topicId: topicRowId })
      : [];
  const supportByDoc = new Map<string, string[]>();
  const supportPagesByDoc = new Map<string, Set<number>>();
  for (const excerpt of support) {
    const where = excerpt.part ? `parça ${excerpt.part}` : excerpt.pageCount > 1 ? `s.${excerpt.page}` : "";
    supportByDoc.set(excerpt.documentId, [...(supportByDoc.get(excerpt.documentId) ?? []), where]);
    if (Number.isInteger(excerpt.page) && excerpt.page > 0) {
      const set = supportPagesByDoc.get(excerpt.documentId) ?? new Set<number>();
      set.add(excerpt.page);
      supportPagesByDoc.set(excerpt.documentId, set);
    }
  }
  const shownSourceIds = topicPages.size
    ? sourceIds.filter((id) => topicPages.has(id) || supportByDoc.has(id))
    : sourceIds;
  // Şekil okunmuş sayfalar (29 Ekim 2026): dersin adımı bu sayfadaysa belgedeki şema derse gömülür.
  // Sorgu eke bakar, karar kodda (Paket H): ekte sayfanın metninde geçmeyen, veri taşıyan satır
  // yoksa sayfa şekil sayfası değildir — eski kayıtlardaki sahte ekler (içindekiler) böylece elenir.
  // Belge kümesi aynen shownSourceIds; anahtar document_id (görsel belgenin 1. sayfası PDF'inkiyle
  // karışmaz). Konuya bağlı etkinlikte yalnız konunun (ve yardımcı kaynağın) sayfaları.
  const figureHintsByDoc = new Map<string, FigureHint[]>();
  if (shownSourceIds.length) {
    const { data: figureRows } = await supabase
      .from("document_pages")
      .select("document_id, page_number, text_content")
      .in("document_id", shownSourceIds)
      .ilike("text_content", `%${FIGURE_APPENDIX_LABEL}%`)
      .limit(300);
    for (const [id, hints] of figureHintsFromRows(figureRows ?? [])) {
      const own = topicPages.get(id);
      const extra = supportPagesByDoc.get(id);
      const scope = own?.length || extra?.size ? new Set<number>([...(own ?? []), ...(extra ?? [])]) : null;
      const kept = scope ? hints.filter((hint) => scope.has(hint.page)) : hints;
      if (kept.length) figureHintsByDoc.set(id, kept);
    }
  }
  const sources = shownSourceIds.flatMap((id) => {
    const row = sourceById.get(id);
    const own = formatPageList(topicPages.get(id) ?? []);
    const extra = [...new Set((supportByDoc.get(id) ?? []).filter(Boolean))];
    const extraText = extra.length ? `ek: ${extra.join(", ")}` : supportByDoc.has(id) ? "ek kaynak" : "";
    const pages = [own ? `s.${own}` : "", extraText].filter(Boolean).join(" · ");
    const figureHints = figureHintsByDoc.get(id);
    const ownPages = new Set(topicPages.get(id) ?? []);
    const supportOnly = topicPages.size ? (figureHints ?? []).map((hint) => hint.page).filter((page) => !ownPages.has(page)) : [];
    // "Kaynak notu gör" (29 Kasım 2026): konunun kendi sayfaları, sonra yardımcı sayfalar; belge başına en çok 12.
    const pageList = [
      ...new Set([...[...ownPages].sort((a, b) => a - b), ...[...(supportPagesByDoc.get(id) ?? [])].sort((a, b) => a - b)]),
    ].slice(0, 12);
    return row
      ? [
          {
            id,
            name: (row.file_name as string) || "Belge",
            href: `/dokumanlar/${id}`,
            ...(pages ? { pages } : {}),
            ...(figureHints?.length
              ? { figurePages: figureHints.map((hint) => hint.page), figureHints }
              : {}),
            ...(supportOnly.length ? { figureSupportOnly: supportOnly } : {}),
            ...(pageList.length ? { pageList } : {}),
          },
        ]
      : [];
  });
  const sourceName =
    (prep.document_id ? sourceById.get(prep.document_id as string)?.file_name : null) ??
    sources[0]?.name ??
    null;

  timer.mark("sources");
  const [resumeBody, previousSets] = await Promise.all([resumeBodyPromise, previousSetsPromise]);
  timer.mark("resume");
  // "Önceki setler"den açılan set: yalnız listede olan (bu öğrencinin, bu adımın) kimlik; sunucu ayrıca sınar.
  const reviewAttemptId = incele === "1" && typeof set === "string" && previousSets.some((row) => row.id === set) ? set : null;
  const modalities = parseLearningPreferences(prep.learning_preferences).modalities;
  const initialResume =
    openAttempt && resumeBody && resumeBody.ok === true && (resumeBody.resumed === true || resumeBody.grading === true)
      ? resumeBody
      : null;
  if (openAttempt && resumeBody && resumeBody.ok === true && resumeBody.resumed === false && resumeBody.grading !== true) {
    openAttempt = false;
  }
  // Doğrudan açılış (3 Kasım 2026, canlı ölçüm): belgesiz hazırlıkta havuzda dersi olan konu ve "Farklı anlat"
  // "Önerilen ders / Ders oluştur" kartı göstermeden açılır. Havuz denetimi bellekte (müfredat eşlemesi), sorgu yok.
  const lessonReviewSaved = opensSavedLesson({ kind: node.kind as string, status: node.status as string, query: { incele, tekrar, farkli, konu, yeni } });
  // Faz 4 "Yolu Yeniden Çalış (Ücretsiz)": turun sıradaki adımı (belirteç adreste; tur bittiyse karne).
  const restudyNextHref = parseRestudyToken(yeniden)
    ? nextRestudyHref({
        prepId,
        token: String(yeniden),
        currentNodeId: nodeId,
        // Yönlendiriciyle aynı liste (kayıtlı gövde dahil): aynı tohum aynı sırayı verir.
        nodes: await loadRestudyNodes(service, { prepId, userId: user.id }),
      })
    : null;
  // Faz 4 madde 3.4: konusu "Öğrendin" olan tekrar adımı 0 kredi ile atlanabilir; Zayıf / Gelişiyor / tuzak konuda
  // zayıf nokta ve odaklı pratik önce ücretsiz hedefli tekrarı önerir. Açık deneme sürerken gösterilmez.
  const reviewState =
    LEARNED_SKIP_KINDS.has(String(node.kind)) && node.status !== "done" && !openAttempt
      ? await topicReviewStateForNode(service, {
          userId: user.id,
          prepId,
          topicLabel: String(topicLabel ?? ""),
          targetScore: typeof prep.target_score === "number" ? prep.target_score : null,
        })
      : { learned: false, targeted: false };
  const learnedSkip = reviewState.learned;
  const targetedFirst = !learnedSkip && reviewState.targeted && TARGETED_FIRST_KINDS.has(String(node.kind));
  const autoOpenLesson = shouldAutoOpenLesson({
    kind: node.kind as string,
    reviewSaved: lessonReviewSaved,
    replay: tekrar === "1",
    rewrite: farkli === "1",
    hasDocuments: sourceIds.length > 0,
    poolReady: Boolean(poolSliceForTopic(prep.learning_preferences, topicLabel)),
  });
  // Önizleme loading sınırındakiyle aynı havuz ilk ekranı (250 ms sınırlı okuma; yetişmezse istemci belleği).
  const previewTitle = (node as { title?: string | null }).title ?? topicLabel ?? "";
  // Ayırt edici adım adı (1 Aralık 2026): yol, "Sıradaki" kartı ve Sınavlar kartıyla aynı işlevden (`pathStepLabel`).
  const siblingSteps: StepLabelNode[] = ((nodeRows ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id ?? ""),
    kind: String(row.kind ?? ""),
    title: typeof row.title === "string" ? row.title : null,
    sortOrder: Number(row.sort_order ?? 0),
    sessionMeta: row.session_meta && typeof row.session_meta === "object" ? (row.session_meta as StepLabelNode["sessionMeta"]) : null,
  }));
  const ownStep: StepLabelNode = siblingSteps.find((step) => step.id === node.id) ?? {
    id: node.id as string,
    kind: String(node.kind),
    title: (node as { title?: string | null }).title ?? null,
    sessionMeta: node.session_meta && typeof node.session_meta === "object" ? (node.session_meta as StepLabelNode["sessionMeta"]) : null,
  };
  const stepLabelText = pathStepLabel(ownStep, siblingSteps);
  const stepLabel = isDistinctStepLabel(String(node.kind), stepLabelText) ? stepLabelText : null;
  const readyLessonId = node.kind === "lesson" && node.status === "done" ? readyLessonAfter(
    (nodeRows ?? []).map(row => ({
      id: String(row.id), kind: String(row.kind), status: String(row.status), sortOrder: Number(row.sort_order),
    })), nodeId,
  ) : null;
  // "Tekrar İncele (Kredisiz)" (3 Kasım 2026): kayıtlı dersin ilk ekranı sunucu çiziminde; tam kayıt arkadan gelir.
  const initialLessonPreview = autoOpenLesson && farkli !== "1"
    ? await poolLessonPreview(service, { prefs: prep.learning_preferences, topicLabel, title: previewTitle }).catch(() => null)
    : lessonReviewSaved && node.kind === "lesson"
      ? await savedLessonPreview(service, { userId: user.id, prepId: prep.id as string, nodeId: node.id as string, title: previewTitle }).catch(() => null)
      : null;
  timer.log("node_page");
  const serverRenderMs = timer.totalMs();
  // Yeni görünüm bayrakları (Faz 4B `ui.v2.ders`, Faz 5 `ui.v2.tekrar`): KAPALIYKEN sarmalayıcı çizilmez (DOM ve görünüm
  // eskisiyle aynı).
  const uiKeys = [
    ...(node.kind === "lesson" && (await uiV2("ders", user.id)) ? ["ders"] : []),
    ...(TEKRAR_KINDS.has(String(node.kind)) && (await uiV2("tekrar", user.id)) ? ["tekrar"] : []),
    ...(STUDYO_KINDS.has(String(node.kind)) && (await uiV2("studyo", user.id)) ? ["studyo"] : []),
    // P10: cevap şıkları tek bileşen (ders içi test, konu testi, ikiz soru).
    ...((await uiV2("sik", user.id)) ? ["sik"] : []),
  ];

  const session = (
      <ExamNodeSession
        sampleOwner={node.kind === "lesson" && !requestedTopic && farkli !== "1" ? user.id : undefined}
        reviewOffer={
          learnedSkip ? <LearnedSkipBar prepId={prep.id as string} nodeId={node.id as string} /> :
          targetedFirst ? <TargetedFirstBar prepId={prep.id as string} /> : null
        }
        prepId={prep.id}
        nodeId={node.id}
        kind={node.kind as PlanNodeKind}
        prepTitle={prep.title ?? "Sınav hazırlığı"}
        topicLabel={topicLabel}
        requestedTopic={requestedTopic || null}
        // İstemciye konunun gerçek kimliği (30 Ekim 2026): düğüm belge konu düğümünü taşıyor, "Şimdi dinle" bu
        // ham kimlikle 404 alıyordu (canlıda 1.851 konulu adımın 1.830ı).
        topicId={topicRowId ?? topicId ?? null}
        initialFamiliarity={topicFamiliarity}
        todayMood={todayMood}
        replayLesson={tekrar === "1"}
        // Bitmiş ders düz adresle açılınca kayıtlı hâli (30 Ekim 2026, `opensSavedLesson`); yeni yazım "Farklı anlat"la.
        reviewSaved={lessonReviewSaved}
        autoOpenLesson={autoOpenLesson}
        // Ertelenen soru ücretsizdir. Tek kullanımlık açılış parametresi olmadan da yeni test kurulumu gösterme.
        autoStart={ac === "1" || deferredReviewRef(String(node.kind), node.session_meta) !== null}
        initialLessonPreview={initialLessonPreview}
        rewriteHref={node.kind === "lesson" ? examPrepLessonRewriteHref(prepId, nodeId) : null}
        rewriteLesson={node.kind === "lesson" && farkli === "1"}
        resumeEnabled={resumeEnabled}
        openAttempt={openAttempt}
        initialResume={initialResume}
        serverRenderMs={serverRenderMs}
        sourceName={sourceName}
        sources={sources}
        oralTopics={oralTopics}
        language={prepLanguage(prep.learning_preferences)}
        listenFirst={modalities?.length === 1 && modalities[0] === "listening"}
        subject={(prep.exam_type as string | null) ?? null}
        unitTitle={sessionMeta?.unitTitle ?? null}
        stepLabel={stepLabel}
        readyLessonId={readyLessonId}
        activityMinutes={sessionMeta?.activityMinutes ?? null}
        nodeDone={node.status === "done"}
        regenerate={yeni === "1" && node.status === "done"}
        // "Yeni Sorularla Üret · X Kredi" (3 Aralık 2026, kural D): her yeni set üretilebilen türde; ders "Farklı Anlat".
        regenerateHref={REGENERATE_KINDS.has(node.kind as string) && node.kind !== "lesson" ? examPrepRegenerateHref(prepId, nodeId) : null}
        previousSets={previousSets}
        reviewAttemptId={reviewAttemptId}
        restudyNextHref={restudyNextHref}
      />
  );
  return (
    <ParitySorShell {...shell} chrome="session">
      {uiKeys.length ? (
        <div className="cx-ui-scope" data-ui={uiKeys.join(" ")}>
          {session}
        </div>
      ) : (
        session
      )}
    </ParitySorShell>
  );
}
