import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pageChanges } from "./revision";
import { parseTeacherAnalysis, type AnalysisPage, type TeacherAnalysis } from "@/lib/learning/teacher-brain";

type RevisionInput = { userId:string; fileName:string; documentId:string; pages:AnalysisPage[] };
type AnalysisRevision = {
  keep: TeacherAnalysis;
  refresh: AnalysisPage[];
};

/** Eski sürümden yalnız eksiksiz doğrulanmış sayfa bağı olan maddeler taşınır. */
export function onVerifiedPages(analysis: TeacherAnalysis, verified: Set<number>) {
  const keep = (item: { pageNumbers:number[] }) =>
    item.pageNumbers.length > 0 && item.pageNumbers.every(n => verified.has(n));
  return {
    ...analysis,
    objectives: analysis.objectives.filter(keep),
    topics: analysis.topics.filter(keep),
    misconceptions: analysis.misconceptions.filter(keep),
    examFocus: {
      ...analysis.examFocus,
      keyFormulas: analysis.examFocus.keyFormulas.filter(keep),
      keyDefinitions: analysis.examFocus.keyDefinitions.filter(keep),
    },
  };
}

/**
 * Bir konunun birkaç sayfası varsa tamamını birlikte yenile. Ortak sayfadaki
 * ikinci konu da etkilenebilir. Eski genel özetin yeni belgeye taşınması yasak.
 */
export function splitAnalysisRevision(
  previous: TeacherAnalysis, pages: AnalysisPage[], changedPages: number[],
): AnalysisRevision | null {
  const touched = new Set(changedPages);
  if (!touched.size) return { keep: previous, refresh: [] };
  if (previous.topics.some(topic => !topic.pageNumbers.length)) return null;
  let size = -1;
  while (size !== touched.size) {
    size = touched.size;
    for (const topic of previous.topics) {
      if (topic.pageNumbers.some(n => touched.has(n))) {
        for (const number of topic.pageNumbers) touched.add(number);
      }
    }
  }
  const unchanged = new Set(pages.map(page => page.pageNumber).filter(n => !touched.has(n)));
  const keep = onVerifiedPages(previous, unchanged);
  if (!keep.topics.length || !keep.objectives.length) return null;
  keep.summary = keep.objectives.map(o => o.statement).join(" ").slice(0,600);
  keep.examFocus.questionTypes = [];
  return { keep, refresh: pages.filter(page => touched.has(page.pageNumber)) };
}

/**
 * Yalnız aynı öğrencinin bitmiş PDF sürümünü kullan. Kapsam, toplam sayfa
 * veya OCR bütünlüğü belirsizse kısmi analize geçme. Yeni kayıt her zaman
 * yeni document_id ile yazılır. Var olan ders ve alıntılar yerinde kalır.
 */
export async function priorPdfAnalysis(
  service: SupabaseClient, input: RevisionInput,
): Promise<AnalysisRevision | null> {
  try {
    if (!input.pages.length || input.pages.length >= 1000 ||
      input.pages.some((page,i) => page.pageNumber !== i + 1 || !page.text.trim())) return null;
    const { data: current, error } = await service.from("documents")
      .select("id,file_name,source_page_count,sha256")
      .eq("id", input.documentId).eq("user_id",input.userId).is("deleted_at",null).maybeSingle();
    if (error || !current?.sha256 || current.source_page_count !== input.pages.length ||
      current.file_name !== input.fileName) return null;
    const previous = () => service.from("documents")
      .select("id,sha256").eq("user_id", input.userId).neq("id", input.documentId)
      .eq("source_page_count", input.pages.length).eq("status", "completed")
      .eq("mime_type", "application/pdf").is("deleted_at", null).is("part_of", null)
      .order("created_at", { ascending:false }).limit(1);
    // Aynı dosyanın adı değişebilir. Farklı içerikteyse yalnız aynı ad ve
    // sayfa sayısına sahip en yakın sürüm karşılaştırma adayıdır.
    const identical = await previous().eq("sha256", current.sha256).maybeSingle();
    const prior = identical.data ? identical : await previous().eq("file_name", input.fileName).maybeSingle();
    if (prior.error || !prior.data?.sha256) return null;
    const previousId = String(prior.data.id);
    const saved = await service.from("document_teacher_analyses").select("analysis,status")
      .eq("document_id",previousId).eq("status","ready").maybeSingle();
    const analysis = saved.error ? null : parseTeacherAnalysis(saved.data?.analysis);
    if (!analysis || analysis.topics.some(topic => topic.pageNumbers.some(n => n > input.pages.length))) return null;
    if (current.sha256 === prior.data.sha256) return { keep: analysis, refresh: [] };
    const old = await service.from("document_pages").select("page_number,text_content,extraction_ok")
      .eq("document_id",previousId).order("page_number",{ascending:true});
    if (old.error || old.data?.length !== input.pages.length || old.data.some(p => p.extraction_ok === false)) return null;
    const diff = pageChanges(
      old.data.map(p => ({...p,clean_text:null})),
      input.pages.map(p => ({page_number:p.pageNumber,text_content:p.text,clean_text:null})),
      input.pages.length,input.pages.length,
    );
    // Farklı dosyada yalnız görsel değişmiş olabilir. Metin eşitliğinden tam eşitlik çıkarma.
    if (diff.partial || !diff.same || !diff.pages.length || diff.pages.some(d => d.state !== "changed")) return null;
    return splitAnalysisRevision(analysis,input.pages,diff.pages.map(d => d.number));
  } catch {
    return null;
  }
}
