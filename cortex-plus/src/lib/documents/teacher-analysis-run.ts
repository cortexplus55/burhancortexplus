import "server-only";
import { onVerifiedPages, priorPdfAnalysis } from "./analysis-revision";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateJson, isPremiumUser } from "@/lib/ai/generate";
import { planTier } from "@/lib/billing/entitlements";
import { billingExempt } from "@/lib/billing/free-preview";
import {
  coverageStatusLine,
  mergeCoverage,
  prepDocumentIds,
  priorityForTopic,
  type PrepDocumentRow,
} from "@/lib/learning/exam-coverage";
import {
  chunkPagesForAnalysis,
  detectMaterialLanguage,
  lessonDepth,
  mergeTeacherAnalyses,
  parseTeacherAnalysis,
  sanitizeAnalysisAgainstSource,
  selectAnalysisPages,
  teacherAnalysisPrompt,
  examPointsForTopic,
  teacherBriefForTopic,
  teacherBriefForTopicMap,
  type AnalysisPage,
  type CoverageItem,
  type TeacherAnalysis,
  type TeachingPriority,
} from "@/lib/learning/teacher-brain";

export type TeacherAnalysisRun = {
  ok: boolean;
  status: "ready" | "failed" | "skipped";
  analysis: TeacherAnalysis | null;
  topicMapBrief: string | null;
};

const EMPTY: TeacherAnalysisRun = {
  ok: false,
  status: "skipped",
  analysis: null,
  topicMapBrief: null,
};

function reportAnalysis(
  documentId: string,
  status: string,
  error?: string | null,
) {
  console.info(
    JSON.stringify({
      event: "teacher_analysis",
      documentId,
      status,
      error: error ?? null,
    }),
  );
}

async function save(
  service: SupabaseClient,
  documentId: string,
  row: {
    status: TeacherAnalysisRun["status"];
    analysis?: TeacherAnalysis | null;
    error?: string | null;
    chunkCount?: number;
  },
): Promise<boolean> {
  const { error } = await service.from("document_teacher_analyses").upsert(
    {
      document_id: documentId,
      status: row.status,
      analysis: row.analysis ?? null,
      error: row.error ?? null,
      chunk_count: row.chunkCount ?? 0,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "document_id" },
  );
  if (error) {
    reportAnalysis(documentId, "failed", "persist_failed");
    return false;
  }
  return true;
}

const ANALYSIS_CACHE_MS = 5 * 60 * 1000;
const analysisCache = new Map<string, { at: number; analysis: TeacherAnalysis | null }>();

function rememberAnalysis(documentId: string, analysis: TeacherAnalysis | null) {
  analysisCache.set(documentId, { at: Date.now(), analysis });
}

/**
 * Belge başına bir öğretmen analizi.
 *
 * Model susarsa, kredi yetmezse ya da kayıt yazılamazsa yükleme akışı
 * olduğu gibi sürer. Hazır kayıt varsa yeniden üretilmez — `force` bunun tek
 * istisnası: yönetici düğmesi (18 Ekim 2026, plan 4.4). Canlı bir belgenin
 * analizi eski 2 sayfalık sınırla yazılmış, 10 konunun 8'inde "Sınavda sorulur"
 * maddesi yoktu ve hazır kayıt yüzünden kendiliğinden düzelmiyordu.
 */
type AnalysisRunInput = { userId: string; fileName: string; mimeType?: string | null; force?: boolean };
const running = new Map<string, Promise<TeacherAnalysisRun>>();

export async function runTeacherAnalysis(
  service: SupabaseClient,
  documentId: string,
  input: AnalysisRunInput,
): Promise<TeacherAnalysisRun> {
  const key = JSON.stringify([input.userId, documentId]);
  const active = running.get(key);
  if (active) return active;
  const task = analyzeDocument(service, documentId, input);
  running.set(key, task);
  try { return await task; }
  finally { running.delete(key); }
}

async function analyzeDocument(
  service: SupabaseClient,
  documentId: string,
  input: AnalysisRunInput,
): Promise<TeacherAnalysisRun> {
  try {
    if (input.force) analysisCache.delete(documentId);
    const existingResult = await service
      .from("document_teacher_analyses")
      .select("status, analysis")
      .eq("document_id", documentId)
      .maybeSingle();
    if (existingResult.error) {
      reportAnalysis(documentId, "failed", "store_unavailable");
      return { ...EMPTY, status: "failed" };
    }
    const existing = existingResult.data;
    if (existing?.status === "ready" && !input.force) {
      const stored = parseTeacherAnalysis(existing.analysis);
      if (stored) {
        rememberAnalysis(documentId, stored);
        reportAnalysis(documentId, "ready", "reused");
        return {
          ok: true,
          status: "ready",
          analysis: stored,
          topicMapBrief: teacherBriefForTopicMap(stored),
        };
      }
    }

    const { data: pageRows, error: pageError } = await service
      .from("document_pages")
      .select("page_number, text_content, extraction_ok")
      .eq("document_id", documentId)
      .order("page_number", { ascending: true });
    if (pageError) {
      await save(service, documentId, { status: "failed", error: "page_load_failed" });
      reportAnalysis(documentId, "failed", "page_load_failed");
      return { ...EMPTY, status: "failed" };
    }

    let tier: "free" | "plus" | "sigma" = "plus";
    try {
      tier = await planTier(service, input.userId);
      // Kurucu/yönetici (ücretsiz önizleme kapalıysa) belgenin tamamını okutur.
      if (tier === "free" && (await billingExempt(service, input.userId))) tier = "plus";
    } catch {
      tier = "plus";
    }
    const pages = selectAnalysisPages(
      (pageRows ?? []).map((row) => ({
        pageNumber: row.page_number as number,
        text: (row.text_content as string | null) ?? "",
      })),
      { mimeType: input.mimeType, tier },
    );
    let revision = !input.force && input.mimeType === "application/pdf" && !pageRows?.some(p => p.extraction_ok === false)
      ? await priorPdfAnalysis(service, { documentId, userId: input.userId, fileName: input.fileName, pages })
      : null;
    let chunks = chunkPagesForAnalysis(revision?.refresh ?? pages);
    if (revision?.refresh.length && !chunks.length) {
      revision = null;
      chunks = chunkPagesForAnalysis(pages);
    }
    if (!revision && !chunks.length) {
      await save(service, documentId, { status: "skipped", error: "too_short" });
      reportAnalysis(documentId, "skipped", "too_short");
      return EMPTY;
    }

    // Analiz belge işlemenin parçası: öğrenciden kredi düşmez (18 Ekim 2026; konu haritası ve
    // ücretsizde belge işleme gibi, `chargeCredits: false`). Eskiden "çalışma planı" kredisi
    // düşüyor, hak yetmeyince analiz sessizce atlanıyordu.
    const source = pages.map((page) => page.text).join("\n");
    const language = detectMaterialLanguage(source);
    const nonce = existing?.status === "failed" ? Date.now().toString(36) : "v1";
    const isPremium = chunks.length ? await isPremiumUser(service, input.userId) : false;
    const parts: TeacherAnalysis[] = [];

    for (const [index, chunk] of chunks.entries()) {
      const prompt = teacherAnalysisPrompt({
        fileName: input.fileName,
        pages: chunk,
        language,
        part: index + 1,
        parts: chunks.length,
      });
      try {
        const outcome = await generateJson({
          service,
          userId: input.userId,
          actionCode: "STUDY_PLAN_GENERATE",
          chargeCredits: false,
          isPremium,
          verificationMode: "schema",
          maxDraftAttempts: 1,
          idempotencyKey: `teacher-brain:${documentId}:${nonce}:${index}`,
          schemaHint: prompt.schemaHint,
          userPrompt: prompt.userPrompt,
          parse: (raw) => parseTeacherAnalysis(raw, language),
        });
        if (outcome.ok && outcome.data) {
          const part = revision ? onVerifiedPages(outcome.data, new Set(chunk.map(p => p.pageNumber))) : outcome.data;
          if (part.topics.length && part.objectives.length) parts.push(part);
        }
      } catch (error) {
        console.error("teacher analysis chunk failed", {
          name: error instanceof Error ? error.name : "UnknownError",
        });
      }
    }

    // Yarım güncelleme eski kanıtı yeniymiş gibi göstermesin. Sadece yeni sürümün
    // etkilenen bütün parçaları okunabildiğinde doğrulanmış eski maddeler eklenir.
    const merged = revision && parts.length !== chunks.length ? null
      : mergeTeacherAnalyses(revision ? [...parts, revision.keep] : parts);
    if (!merged) {
      await save(service, documentId, {
        status: "failed",
        error: "analysis_unavailable",
        chunkCount: chunks.length,
      });
      reportAnalysis(documentId, "failed", "analysis_unavailable");
      return { ...EMPTY, status: "failed" };
    }
    const checked = sanitizeAnalysisAgainstSource(merged, source);
    const wrote = await save(service, documentId, {
      status: "ready",
      analysis: checked.analysis,
      error: null,
      chunkCount: chunks.length,
    });
    if (!wrote) {
      return {
        ok: false,
        status: "failed",
        analysis: checked.analysis,
        topicMapBrief: teacherBriefForTopicMap(checked.analysis),
      };
    }
    rememberAnalysis(documentId, checked.analysis);
    reportAnalysis(documentId, "ready", null);
    return {
      ok: true,
      status: "ready",
      analysis: checked.analysis,
      topicMapBrief: teacherBriefForTopicMap(checked.analysis),
    };
  } catch {
    reportAnalysis(documentId, "failed", "crashed");
    return { ...EMPTY, status: "failed" };
  }
}

export async function loadTeacherAnalysis(
  service: SupabaseClient,
  documentId: string | null | undefined,
): Promise<TeacherAnalysis | null> {
  if (!documentId) return null;
  const cached = analysisCache.get(documentId);
  if (cached?.analysis && Date.now() - cached.at < ANALYSIS_CACHE_MS) return cached.analysis;
  try {
    const { data, error } = await service
      .from("document_teacher_analyses")
      .select("status, analysis")
      .eq("document_id", documentId)
      .maybeSingle();
    if (error || data?.status !== "ready") return null;
    const parsed = parseTeacherAnalysis(data.analysis);
    if (parsed) rememberAnalysis(documentId, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export async function loadPrepDocumentIds(
  service: SupabaseClient,
  prepId: string,
): Promise<string[]> {
  const { data } = await service
    .from("exam_preps")
    .select("user_id, document_id")
    .eq("id", prepId)
    .maybeSingle();
  const ownerId = (data?.user_id as string | null | undefined) ?? null;
  const ids = prepDocumentIds(data as PrepDocumentRow | null);
  const extra = await service
    .from("exam_preps")
    .select("source_document_ids")
    .eq("id", prepId)
    .maybeSingle();
  if (!extra.error) {
    ids.push(
      ...prepDocumentIds({
        source_document_ids: (extra.data?.source_document_ids as string[] | null) ?? null,
      }),
    );
  }
  const { data: topicRows, error: topicError } = await service
    .from("exam_prep_topics")
    .select("document_topic_node_id")
    .eq("exam_prep_id", prepId);
  const nodeIds = topicError
    ? []
    : (topicRows ?? [])
        .map((row) => row.document_topic_node_id as string | null)
        .filter((id): id is string => Boolean(id));
  if (nodeIds.length) {
    const { data: nodes } = await service
      .from("document_topic_nodes")
      .select("document_id")
      .in("id", nodeIds);
    for (const node of nodes ?? []) {
      if (node.document_id) ids.push(node.document_id as string);
    }
  }
  return ownedByPrepOwner(service, ownerId, [...new Set(ids)]);
}

/**
 * Hazırlığın belge listesi yalnız hazırlığın SAHİBİNİN belgeleri (6 Kasım 2026, 360° denetim).
 * Belge kimlikleri hazırlık satırından ve konu düğümlerinden okunuyor; o alanlar bir dönem
 * tarayıcıdan yazılabiliyordu. Bütün okuyucular (sohbet, ders, podcast, video, deneme) bu
 * listeyi servis anahtarıyla kullandığı için başka öğrencinin belgesi buradan asla dönmez.
 * Sahibi okunamazsa ya da süzme sorgusu düşerse boş liste: belge sızdırmaktansa belgesiz.
 */
export async function ownedByPrepOwner(
  service: SupabaseClient,
  ownerId: string | null,
  ids: string[],
): Promise<string[]> {
  if (!ids.length) return [];
  if (!ownerId) return [];
  const owned = new Set<string>();
  // Belge sayısında sınır yok (31 Ekim 2026): kimlikler adres uzunluğu aşılmasın diye 150'şerlik dilimle.
  for (let start = 0; start < ids.length; start += 150) {
    const slice = ids.slice(start, start + 150);
    const { data, error } = await service.from("documents").select("id").in("id", slice).eq("user_id", ownerId);
    if (error) return [];
    for (const row of data ?? []) owned.add(row.id as string);
  }
  return ids.filter((id) => owned.has(id));
}

export type TopicTeaching = {
  brief: string;
  priority: TeachingPriority | null;
  checklist: CoverageItem[];
  depth: ReturnType<typeof lessonDepth>;
  /** "Sınavda sorulur" maddeleri: yazar, denetçi ve video ayrıca okur (18 Ekim 2026). */
  examPoints: string[];
};

/**
 * Saklı analizlerden konu notu. Hazır satır yoksa boş döner; modeli yeniden
 * çağırmaz, başarısız kaydı da döngüye sokmaz. Başlık tutmazsa konu sayfalarıyla eşleşir.
 */
export async function loadTopicTeaching(
  service: SupabaseClient,
  documentIds: string[],
  topicTitle: string,
  pages: number[] = [],
  boundDocumentId?: string | null,
): Promise<TopicTeaching> {
  const groups: { documentId: string; analysis: TeacherAnalysis }[] = [];
  // Başlık ve sayfa numarası tek başına sürümü belirlemez. Bağlı belge
  // okunamazsa aynı adlı eski bir dosyanın notunu yeni sayfaya taşıma.
  for (const documentId of new Set(documentIds)) {
    if (boundDocumentId && boundDocumentId !== documentId) continue;
    const analysis = await loadTeacherAnalysis(service, documentId);
    if (analysis) groups.push({ documentId, analysis });
  }
  const priority = priorityForTopic(groups, topicTitle);
  const owner =
    groups.find((group) => priorityForTopic([group], topicTitle)) ??
    groups.find((group) => examPointsForTopic(group.analysis, topicTitle, pages).length > 0);
  const brief = owner ? teacherBriefForTopic(owner.analysis, topicTitle, pages) : "";
  return {
    brief,
    priority,
    checklist: mergeCoverage(groups),
    depth: lessonDepth(priority),
    examPoints: owner ? examPointsForTopic(owner.analysis, topicTitle, pages) : [],
  };
}

/** Analizin süresi: yeni hazırlığın ilk önceden yazımı bunu bekler, sonra notsuz yazar. */
export const TEACHER_ANALYSIS_WAIT_MS = 45_000;

/**
 * Hazırlığın belgelerinin öğretmen analizi hazır olsun (18 Ekim 2026). 7 Ekim'den beri (#146,
 * tek seferde konu haritası) belge işleme analizi çalıştırmıyordu: "öğretmen gözü" yeni
 * hazırlıklarda boştu. Hazır kayıt yeniden üretilmez; öğrenciden kredi düşmez (belge işleme gibi).
 */
export async function ensureTeacherAnalyses(
  service: SupabaseClient,
  input: { userId: string; documentIds: string[] },
): Promise<void> {
  // 31 Ekim 2026: önce yalnız ilk 6 belge ve sırayla analiz ediliyordu; belge sayısında ürün sınırı kalkınca
  // (100 fotoğraf) yedinci belgeden sonrası "Sınavda sorulur" notsuz kalırdı. Hepsi, en çok dördü aynı anda.
  const ids = [...new Set(input.documentIds)];
  let next = 0;
  const lane = async () => {
    while (next < ids.length) {
      const documentId = ids[next]!;
      next += 1;
      const { data: row } = await service
        .from("document_teacher_analyses")
        .select("status")
        .eq("document_id", documentId)
        .maybeSingle();
      if (row?.status === "ready") continue;
      const { data: doc } = await service
        .from("documents")
        .select("file_name, mime_type")
        .eq("id", documentId)
        .maybeSingle();
      await runTeacherAnalysis(service, documentId, {
        userId: input.userId,
        fileName: (doc?.file_name as string | null) ?? "belge",
        mimeType: (doc?.mime_type as string | null) ?? null,
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(TEACHER_ANALYSIS_LANES, ids.length) }, lane));
}

/** Aynı anda çalışan öğretmen analizi (belge başına bir model çağrısı). */
const TEACHER_ANALYSIS_LANES = 4;

export function taughtCoverageLine(
  checklist: CoverageItem[],
  taughtTopicTitles: string[],
): string {
  return coverageStatusLine(checklist, taughtTopicTitles);
}

export async function loadTeacherBrief(
  service: SupabaseClient,
  documentId: string | null | undefined,
  topicTitle: string,
): Promise<string> {
  const analysis = await loadTeacherAnalysis(service, documentId);
  if (!analysis) return "";
  return teacherBriefForTopic(analysis, topicTitle);
}

export type { AnalysisPage };
