// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import MathNotebook from "@/components/board/math-notebook";
import { NotebookInk, inkFile } from "@/components/board/notebook-ink";
import { creditLabel } from "@/lib/credits/config";
import { questionSolveCredits } from "@/lib/solve/multi-question";

const question = "3(x+2)=12 ise x kaçtır?";
const wrong = "3x + 2 = 12";
const hint = "Parantezin içindeki ikinci terimi de çarptın mı?";
const props = { open:true, teacherName:"Bilge", question, onClose:vi.fn() };

function events(result:"error"|"correct"|"uncertain"="error", complete=true) {
  const correction = result === "correct";
  const solution = {
    readable:true, steps:[{say:"Parantezi iki terime dağıt."},{say:"İki taraftan altı çıkar."}],
    options:[], kind:"open", answer:{value:"2"},
    studentCheck:{
      state:correction ? "correct" : "error",
      lines:[{ n:1, status:correction?"ok":"error",text:correction ? "3x + 6 = 12" : wrong }],
      firstError:correction?null:{line:1}, question:correction?"":hint,
      explanation:correction?"İşlemler tutarlı.":"Dağılma kuralını düşün.",
    },
  };
  const rows:unknown[]=[{type:"solution",solution,status:result==="uncertain"?"uncertain":"checked",ms:1}];
  if (complete) rows.push({type:"done",ms:2});
  return new Response(rows.map(row=>JSON.stringify(row)+"\n").join(""));
}
function typeWork() {
  fireEvent.click(screen.getByText("Klavyeyle yaz"));
  fireEvent.change(screen.getByLabelText("Çözüm satırların"), {target:{value:wrong}});
}
const check = () => screen.getByRole("button",{name:/Çözümümü kontrol et/});
afterEach(()=>{ cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("ilk hatayı işaretler, öğretmen çözümünü saklar, düzeltmeden sonra iki tarafın yazısını korur",async()=>{
  const submit = vi.fn<typeof fetch>().mockResolvedValueOnce(events()).mockResolvedValueOnce(events("correct"));
  vi.stubGlobal("fetch",submit);
  const view = render(<MathNotebook {...props}/>);
  typeWork();
  expect(submit).not.toHaveBeenCalled();
  expect(check().textContent).toContain(creditLabel(questionSolveCredits()));
  fireEvent.click(check());
  expect(await screen.findByText(hint)).toBeTruthy();
  expect(screen.getByText("İlk hata · 1. satır")).toBeTruthy();
  expect(screen.queryByText("Parantezi iki terime dağıt.")).toBeNull();
  expect(submit).toHaveBeenCalledTimes(1);
  expect((check() as HTMLButtonElement).disabled).toBe(true);
  const payload = submit.mock.calls[0][1]!.body as FormData;
  expect(payload.get("intent")).toBe("check");
  expect(payload.get("text")).toContain(question);
  expect(payload.get("text")).toContain(wrong);
  expect(payload.get("chat")).toBeNull();
  view.rerender(<MathNotebook {...props} open={false}/>);
  view.rerender(<MathNotebook {...props}/>);
  const field = screen.getByLabelText("Çözüm satırların") as HTMLTextAreaElement;
  expect(field.value).toBe(wrong);
  fireEvent.change(field,{target:{value:"3x + 6 = 12\nx = 2"}});
  fireEvent.click(check());
  expect(await screen.findByText("İşlemler tutarlı.")).toBeTruthy();
  expect(screen.getByText("1. deneme ve öğretmen notu").parentElement!.textContent).toContain(hint);
  expect(field.value).toContain("x = 2");
  expect(submit).toHaveBeenCalledTimes(2);
});

it("ikinci hatada aynı yanıttan sırayla açar, ek kontrol çağrısı yapmaz",async()=>{
  const submit = vi.fn<typeof fetch>().mockResolvedValueOnce(events()).mockResolvedValueOnce(events());
  vi.stubGlobal("fetch",submit);
  render(<MathNotebook {...props}/>);
  typeWork();
  fireEvent.click(check());
  await screen.findByText(hint);
  fireEvent.change(screen.getByLabelText("Çözüm satırların"),{target:{value:wrong+"\n3x=10"}});
  fireEvent.click(check());
  expect(await screen.findByText("Parantezi iki terime dağıt.")).toBeTruthy();
  expect(screen.queryByText("İki taraftan altı çıkar.")).toBeNull();
  fireEvent.click(screen.getByText("Sonraki adım"));
  expect(screen.getByText("İki taraftan altı çıkar.")).toBeTruthy();
  expect(submit).toHaveBeenCalledTimes(2);
});

it("yarım akışta uyarır, tekrar denemede aynı işlem kimliğini kullanır, belirsiz yanıtta hata ilan etmez",async()=>{
  const submit = vi.fn<typeof fetch>().mockResolvedValueOnce(events("error",false)).mockResolvedValueOnce(events("uncertain"));
  vi.stubGlobal("fetch",submit);
  render(<MathNotebook {...props}/>);
  typeWork();
  fireEvent.click(check());
  await screen.findByRole("alert");
  expect(screen.queryByText(hint)).toBeNull();
  fireEvent.click(check());
  await screen.findByText(/güvenle doğrulayamadım/);
  expect(screen.queryByText(hint)).toBeNull();
  const ids=submit.mock.calls.map(args=>(args[1]!.body as FormData).get("operationId"));
  expect(ids[0]).toBeTruthy();
  expect(ids[0]).toBe(ids[1]);
});

it("kalemle girilen çizgiyi olduğu gibi gösterir ve kılavuzları yüklemez",async()=>{
  const save = vi.fn();
  const view=render(<NotebookInk value="" onChange={save}/>);
  const svg=screen.getByRole("img");
  svg.setPointerCapture=vi.fn();
  vi.stubGlobal("PointerEvent",MouseEvent);
  fireEvent.pointerDown(svg,{button:0,clientX:0,clientY:0});
  fireEvent.pointerMove(svg,{clientX:1,clientY:1});
  fireEvent.pointerUp(svg,{});
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
  const ink=save.mock.calls[0][0];
  expect(ink).toBe("1000000ffffff");
  view.rerender(<NotebookInk value={ink}/>);
  expect(svg.querySelector("polyline")?.getAttribute("points")).toContain("640,360");
  const ctx={scale:vi.fn(),fillRect:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),stroke:vi.fn()};
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype,"toBlob").mockImplementation(callback=>callback(new Blob(["mock"])));
  expect((await inkFile(ink)).type).toBe("image/png");
  expect(ctx.stroke).toHaveBeenCalledTimes(1);
});
