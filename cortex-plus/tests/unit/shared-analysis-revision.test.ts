import { describe, expect, it, vi } from "vitest";
import { makeFakeDb } from "./helpers/fake-supabase";
import { loadTeacherAnalysis, loadTeacherBrief, loadTopicTeaching, runTeacherAnalysis } from "@/lib/documents/teacher-analysis-run";
import { splitAnalysisRevision } from "@/lib/documents/analysis-revision";
import { parseTeacherAnalysis } from "@/lib/learning/teacher-brain";

const generateJson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/generate", () => ({generateJson, isPremiumUser:async () => true}));
vi.mock("@/lib/billing/entitlements", () => ({planTier:async () => "plus"}));
const input = {userId:"student",fileName:"Fizik.pdf",mimeType:"application/pdf"};
const original = [
  "Basınç, birim alana uygulanan dik kuvvettir. Temas alanı arttıkça aynı kuvvetin basıncı azalır.",
  "Sürat, alınan yolun zamana oranıdır. Bir araç eski örnekte düz bir yolda sabit süratle ilerliyor.",
  "Enerji, iş yapabilme yeteneğidir. Kinetik enerji hareket ile, potansiyel enerji konum ile ilgilidir.",
];
const changed = "Sürat, alınan yolun zamana oranıdır. Yeni örnekte çocuk bir parkurda koşarak yol alıyor.";
const labels = ["Basınç","Sürat","Enerji"];
function analysis(texts:string[],numbers:number[]) {
  return parseTeacherAnalysis({
    language:"tr", summary:texts.join(" "),
    objectives:numbers.map((n,i) => ({statement:texts[i],pageNumbers:[n]})),
    examFocus:{},misconceptions:[],
    topics:numbers.map((n,i) => ({title:labels[n-1],emphasis:"core",pageNumbers:[n],strategy:{},examPoints:[texts[i]]})),
  })!;
}

function fixture(modified:boolean) {
  const docs = ["old","new"].map((id,i) => ({
    id, user_id:input.userId, file_name:input.fileName, status:"completed", mime_type:input.mimeType,
    created_at:i, sha256:i && modified?"v2":"v1", source_page_count:3,
  }));
  return makeFakeDb({
    documents:docs,
    document_pages:docs.flatMap(d => original.map((text,i)=>({
      document_id:d.id,page_number:i+1,text_content:modified && d.id==="new" && i===1 ? changed : text, extraction_ok:true,
    }))),
    document_teacher_analyses:[{document_id:"old",status:"ready",analysis:analysis(original,[1,2,3])}],
  });
}

describe("8.8 · öğretmen analizini sürüme bağlama", () => {
  it("aynı dosyada kopya belgeye okuma aktarılır ve yeniden analiz çağrısı çıkmaz", async () => {
    generateJson.mockReset();
    const db=fixture(false);
    db.db.tables.documents[0].file_name = "Eski ad.pdf";
    const result = await runTeacherAnalysis(db.client,"new",input);
    expect(result.status).toBe("ready");
    expect(generateJson).not.toHaveBeenCalled();
    expect(db.db.tables.document_teacher_analyses.map(row=>row.document_id)).toEqual(["old","new"]);
  });

  it("üç tüketicide tek analiz, bir sayfa değiştiğinde yalnız o sayfa, eski kayıt bozulmadan", async () => {
    generateJson.mockReset().mockResolvedValue({ok:true,data:analysis([changed],[2])});
    const {client,db,reservations}=fixture(true);
    const tasks = await Promise.all(Array.from({length:3},()=>runTeacherAnalysis(client,"new",input)));
    expect(tasks.every(t=>t.ok)).toBe(true);
    expect(generateJson).toHaveBeenCalledOnce();
    const request=generateJson.mock.calls[0]![0];
    expect(request.userPrompt).toContain("--- Sayfa 2");
    expect(request.userPrompt).not.toContain("--- Sayfa 1");
    expect(request.userPrompt).not.toContain("--- Sayfa 3");
    expect(request.chargeCredits).toBe(false);
    expect(reservations()).toEqual([]);
    const [summary, cards, podcast]=await Promise.all([
      loadTeacherAnalysis(client,"new"),loadTopicTeaching(client,["new"],"Sürat",[2]),loadTeacherBrief(client,"new","Sürat"),
    ]);
    expect(summary?.topics).toHaveLength(3);
    expect(JSON.stringify(summary)).not.toContain("eski örnekte");
    expect(cards.brief).toContain(changed);
    expect(podcast).toContain(changed);
    expect(generateJson).toHaveBeenCalledOnce();
    const version=db.tables.document_teacher_analyses.find(row=>row.document_id==="new")!;
    expect(version.analysis.topics).toContainEqual(expect.objectContaining({title:"Sürat",pageNumbers:[2]}));
    expect(JSON.stringify(db.tables.document_teacher_analyses[0].analysis)).toContain("eski örnekte");
  });

  it("başka hesaptan veya eksik OCR'dan analiz taşınmaz", async () => {
    for(const reason of ["foreign","broken"]) {
      const {client,db} = fixture(true);
      if (reason==="foreign") db.tables.documents[0].user_id="someone";
      else db.tables.document_pages[0].extraction_ok=false;
      generateJson.mockReset().mockResolvedValue({ok:true,data:analysis([original[0],changed,original[2]],[1,2,3])});
      await runTeacherAnalysis(client,"new",input);
      const prompt=generateJson.mock.calls[0]![0].userPrompt;
      expect(prompt).toContain("--- Sayfa 1");
      expect(prompt).toContain("--- Sayfa 2");
      expect(prompt).toContain("--- Sayfa 3");
    }
  });

  it("değişikliğin kapsadığı ortak sayfalar da birlikte yenilenir", () => {
    const prior=analysis(original,[1,2,3]);
    prior.topics[0].pageNumbers=[1,2];
    const planned=splitAnalysisRevision(prior,original.map((text,i)=>({text,pageNumber:i+1})),[2]);
    expect(planned?.refresh.map(p=>p.pageNumber)).toEqual([1,2]);
    expect(planned?.keep.topics.map(t=>t.title)).toEqual(["Enerji"]);
  });

  it("yeni parça yüklenemezse eski sonuç yeni sürüme aitmiş gibi kaydedilmez", async () => {
    generateJson.mockReset().mockResolvedValue({ok:true,data:analysis([original[0]],[1])});
    const {client,db} = fixture(true);
    expect((await runTeacherAnalysis(client,"new",input)).status).toBe("failed");
    expect(db.tables.document_teacher_analyses.find(r=>r.document_id==="new")?.analysis).toBeNull();
  });
});

describe("8.8 · aynı başlık ve aynı sayfa farklı sürüm olabilir", () => {
  it("karta ve podcast'e bağlı dosya yoksa eski dosyanın ikinci sayfasını bu dosya gibi göstermez", async () => {
    const {client} = makeFakeDb({
      document_teacher_analyses: [
        {document_id:"legacy-88",status:"ready",analysis:analysis(original,[1,2,3])},
        {document_id:"rev-88",status:"ready",analysis:analysis([changed],[2])},
      ],
    });
    const missing = await loadTopicTeaching(client,["missing-88","legacy-88"],"Sürat",[2],"missing-88");
    expect(missing.examPoints).toEqual([]);
    expect(missing.brief).toBe("");
    const active = await loadTopicTeaching(client,["legacy-88","rev-88"],"Sürat",[2],"rev-88");
    expect(active.examPoints).toEqual([changed]);
    expect((await loadTeacherAnalysis(client,"legacy-88"))?.topics[1].examPoints).toEqual([original[1]]);
  });

  it("özet bağlı konu düğümünün sürümünü izler, başka hesabın ve eski sürümün notunu taşımaz", async () => {
    const {loadCramSheet} = await import("@/lib/learning/cram-sheet-load");
    const {client,db} = makeFakeDb({
      exam_preps:[{id:"prep",user_id:"a",document_id:"old",source_document_ids:["new","foreign"]}],
      exam_prep_topics:[{id:"t",label:"Sürat",exam_prep_id:"prep",document_topic_node_id:"n"}],
      document_topic_nodes:[{id:"n",document_id:"new"}],
      documents:["old","new","foreign"].map(id=>({id,user_id:id==="foreign"?"b":"a",deleted_at:null})),
      document_teacher_analyses:["foreign","old","new"].map((id,i)=>({
        document_id:id,status:"ready",analysis:analysis([["Başka hesabın örneğinde uçak yol alıyor.",original[1],changed][i]],[2]),
      })),
    });
    const sheet = async () => JSON.stringify(await loadCramSheet(client,{prepId:"prep",userId:"a",targetScore:null}));
    expect(await sheet()).toContain("parkurda");
    db.tables.document_topic_nodes[0].document_id="foreign";
    expect(await sheet()).not.toMatch(/Başka hesabın|eski örnekte|parkurda/);
    db.tables.document_topic_nodes[0].document_id="old";
    expect(await sheet()).toContain("eski örnekte");
  });
});
