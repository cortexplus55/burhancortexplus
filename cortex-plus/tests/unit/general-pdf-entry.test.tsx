import { readFile } from "node:fs/promises";
import { type ReactNode, isValidElement } from "react";
import { describe, expect, it, vi } from "vitest";
import ExamCreatePage, { generateMetadata } from "@/app/deneme-sinavlari/olustur/page";
import { POST } from "@/app/api/documents/preflight/route";
import { TeacherPdfStudy } from "@/components/parity/teacher-pdf-study";
import { FIRST_STEP_UPLOAD_HREF, firstStepPlan } from "@/lib/student/first-step";
import { loadTeacherDocument } from "@/lib/tutor/teacher-document";
import { makeFakeDb } from "./helpers/fake-supabase";

const { auth, from } = vi.hoisted(()=>({auth:vi.fn(), from:vi.fn()}));
vi.mock("@/lib/api/guards",()=>({
  withUser:auth, errorResponse:(status:number,code:string)=>Response.json({code},{status}),
}));
vi.mock("@/lib/documents/document-limits",()=>({getDocumentLimits:async()=>({unlimited:true})}));
vi.mock("@/lib/auth/roles",()=>({AdminCheckError:class extends Error {}}));
vi.mock("@/lib/credits/tariff",()=>({creditTariff:async()=>"v2"}));
vi.mock("@/lib/credits/spendable-server",()=>({spendableCredits:async()=>100}));
vi.mock("@/lib/auth/session",()=>({requireStudentArea:async()=>({supabase:{from},user:{id:"student"}})}));
vi.mock("@/lib/student/parity-shell-props",()=>({loadParityShellProps:async()=>({})}));
vi.mock("@/components/parity/sor-shell",()=>({ParitySorShell:()=>null}));
vi.mock("@/components/parity/exam-create-entry",()=>({ExamCreateEntry:()=>null}));
vi.mock("@/lib/ui-v2/flags",()=>({uiV2:async()=>false}));
vi.mock("@/lib/ui-v2/scope",()=>({UiScope:()=>null}));

const id = "55555555-5555-4555-8555-555555555555";
function descendants(node: ReactNode): ReactNode[] {
  if (Array.isArray(node)) return node.flatMap(descendants);
  if (!isValidElement<{children?:ReactNode}>(node)) return [];
  return [node,...descendants(node.props.children)];
}

describe("K051 · tarihsiz yönlendirme ve kaynak sahipliği",()=>{
  it("Öğretmen → Notunu yükle, yerel pilot olmadan da iki yolu sunar ve tarihli taslak açmaz", async()=>{
    const url = new URL(FIRST_STEP_UPLOAD_HREF, "http://localhost");
    expect(url.pathname).toBe("/deneme-sinavlari/olustur");
    const searchParams = Promise.resolve(Object.fromEntries(url.searchParams));
    expect(await generateMetadata({searchParams})).toEqual({title:"Çalışma biçimini seç"});
    const page = await ExamCreatePage({searchParams});
    const links = descendants(page).flatMap(el => isValidElement<{href:string}>(el) && el.type === "a" ? [el.props.href] : []);
    expect(links).toEqual(["?mod=sinav","?mod=sinavsiz"]);
    expect(from).not.toHaveBeenCalled();
    expect(firstStepPlan({ gradeLevel:"Üniversite" }).curriculumHref).toBe(url.pathname);
    for(const route of [{},{mod:"sinav"},{mod:"secim",documentId:id},{mod:"secim",ders:"Fizik"},
      {mod:"secim",istem:"Kuvvet"},{mod:"secim",ilk:"fotosentez"}]) {
      expect(await generateMetadata({searchParams:Promise.resolve(route)})).toEqual({title:"Sınav oluştur"});
    }
  });

  it.each([{}, {documentId:id}, {ders:"Fizik",istem:"Kuvvet"}, {documentId:"bozuk"}])(
    "yerel pilot kapalıyken sınav taslağına düşmez %j",async params=>{
      const searchParams = Promise.resolve({...params,mod:"sinavsiz"});
      expect(await generateMetadata({searchParams})).toEqual({title:"Sınavsız öğren"});
      const page = await ExamCreatePage({searchParams});
      const form = descendants(page).find(child=>isValidElement(child) && child.type === TeacherPdfStudy);
      if (!isValidElement<{attached?:{documentId:string}}>(form)) throw Error("Tarihsiz PDF yükleme bulunamadı.");
      expect(form.props.attached?.documentId).toBe("documentId" in params && params.documentId === id ? id : undefined);
      expect(from).not.toHaveBeenCalled();
      expect(await generateMetadata({searchParams:Promise.resolve({mod:"sinav"})})).toEqual({title:"Sınav oluştur"});
    });

  it("65 sayfalık dosyayı gerçek PDF okuyucuyla sayar ve yalnız sahibinin tamamlanmış kaynağını açar",async()=>{
    const userId = "student";
    const bytes = await readFile("tests/fixtures/sinav-seti/AYT-Biyoloji-Insan-Fizyolojisi.pdf");
    const download = vi.fn(async()=>({data:new Blob([new Uint8Array(bytes)])}));
    const db=makeFakeDb({documents:[{
      id,user_id:userId,file_name:"notlar.pdf",status:"completed",deleted_at:null,mime_type:"application/pdf",
      storage_path:userId+"/"+id+"/notlar.pdf",
    }]});
    const service={...db.client,storage:{from:()=>({download})}};
    const post = () => POST(new Request("https://test.invalid/api/documents/preflight",{
      method:"POST",body:JSON.stringify({documentId:id}),
    }));
    auth.mockResolvedValue({ok:true,ctx:{userId:"other",service}});
    expect((await post()).status).toBe(403);
    expect(download).not.toHaveBeenCalled();
    auth.mockResolvedValue({ok:true,ctx:{userId,service}});
    expect(await (await post()).json()).toMatchObject({completedPdf:true,scanPricing:true,pageCount:65,textPages:65});
    expect(await loadTeacherDocument(db.client,userId,id)).toMatchObject({status:"selected",documentId:id});
    expect(await loadTeacherDocument(db.client,"other",id)).toEqual({status:"unavailable"});
    db.db.tables.documents[0].deleted_at = "2026-12-28";
    expect((await post()).status).toBe(404);
    expect(await loadTeacherDocument(db.client,userId,id)).toEqual({status:"unavailable"});
    expect(download).toHaveBeenCalledTimes(1);
    expect(db.db.tables.credit_reservations ?? []).toEqual([]);
  },30000);
});
