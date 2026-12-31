// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TeacherPdfStudy } from "@/components/parity/teacher-pdf-study";
import { GENERAL_PDF_PROMPT, lessonPathRequested, noExamRequested } from "@/lib/teacher/lesson-path";
import { welcomeAnswerApplies } from "@/lib/teacher/welcome-turn";

const { push, upload } = vi.hoisted(() => ({push:vi.fn(),upload:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({push})}));
vi.mock("@/lib/documents/upload-engine",()=>({uploadWithRetry:upload}));
const id = "11111111-1111-4111-8111-111111111111";
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.resetAllMocks();});

it("K051 · olumsuz talep ders yolu ifadesinden öncelikli, sınav isteği korunur",()=>{
  for (const text of [GENERAL_PDF_PROMPT, "Sınavım yok, paragraf yazmayı öğrenmek için ders yolu oluştur", "Bu PDF'i sınavsız ders yoluna dönüştür", "Tarih istemiyorum, ders yolu oluştur", "Test istemiyorum. Çalışma yolu hazırla"]) {
    expect(noExamRequested(text)).toBe(true);
    expect(lessonPathRequested(text)).toBe(false);
    expect(welcomeAnswerApplies(text)).toBe(false);
  }
  expect(lessonPathRequested("Sınava hazırlık için ders yolu oluştur")).toBe(true);
});

it("K051 · örnek PDF dosyası yalnız onayla işlenir, kesinti aynı belgeyle sürer, hazırlık açmaz",async()=>{
  const file = new File([new Uint8Array(readFileSync("public/ornek/fotosentez-ders-notu.pdf"))],"not.pdf",{type:"application/pdf"});
  upload.mockResolvedValue({documentId:id});
  const api = vi.fn().mockResolvedValueOnce(Response.json({pageCount:2,scannedPages:0,fits:true,completedPdf:false,scanPricing:false}))
    .mockResolvedValueOnce(Response.json({error:"İşlem bekliyor"},{status:409}))
    .mockResolvedValueOnce(Response.json({documentId:id,status:"completed"}));
  vi.stubGlobal("fetch",api);
  render(<TeacherPdfStudy/>);
  const picker = await screen.findByLabelText("PDF seç") as HTMLInputElement;
  await waitFor(()=>expect(picker.disabled).toBe(false));
  fireEvent.change(picker,{target:{files:[file]}});
  fireEvent.click(screen.getByText("PDF’yi kontrol et"));
  const confirm = await screen.findByText("Onayla ve öğretmenle aç");
  expect(screen.getByText(/en fazla 2 Kredi/)).toBeTruthy();
  expect(api).toHaveBeenCalledTimes(1);
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await screen.findByRole("alert");
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await waitFor(()=>expect(push).toHaveBeenCalledWith("/ogretmen?mod=sinavsiz&belge="+id));
  expect(upload).toHaveBeenCalledTimes(1);
  expect(upload).toHaveBeenCalledWith(file);
  expect(api.mock.calls.map(([path])=>path)).toEqual(["/api/documents/preflight","/api/documents/process","/api/documents/process"]);
  for (const [,init] of api.mock.calls) expect(JSON.parse(init.body)).toEqual({documentId:id});
});

it("K051 · yetkisiz kaynağı açmaz, hazır PDF yeniden işlenmez",async()=>{
  const api = vi.fn().mockResolvedValueOnce(Response.json({error:"Erişilemiyor"},{status:403}))
    .mockResolvedValueOnce(Response.json({completedPdf:true,pageCount:12}));
  vi.stubGlobal("fetch",api);
  const ready = vi.fn();
  render(<TeacherPdfStudy attached={{documentId:id,fileName:"Not.pdf"}} onReady={ready}/>);
  fireEvent.click(screen.getByText("PDF’yi kontrol et"));
  await screen.findByRole("alert");
  expect(ready).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("PDF’yi kontrol et"));
  await waitFor(()=>expect(ready).toHaveBeenCalledWith(id));
  expect(api.mock.calls.map(([path])=>path)).toEqual(Array(2).fill("/api/documents/preflight"));
  expect(upload).not.toHaveBeenCalled();
});
