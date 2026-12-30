// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import MathNotebook from "@/components/board/math-notebook";
import { NotebookInk, inkFile } from "@/components/board/notebook-ink";
import { BoardLauncher } from "@/components/board/board-launcher";
import { clearNotebookDrafts, notebookKey, readNotebook, saveNotebook } from "@/lib/board/notebook-draft";
import { creditLabel } from "@/lib/credits/config";
import { questionSolveCredits } from "@/lib/solve/multi-question";

const account = vi.hoisted(() => ({ draftScope:"owner" }));
vi.mock("@/lib/student/student-shell-context", () => ({ useStudentShellAccount: () => account }));
vi.mock("@/components/board/board-fonts", () => ({ BOARD_FONT_CLASS: "board-fonts" }));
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
afterEach(()=>{ account.draftScope="owner"; sessionStorage.clear(); cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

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

it("K057 · kayıt izni, kalem, klavye ve öğretmen notuyla tahtayı yeniden açar. Öğrenci ve hazırlık ayrıdır", async () => {
  const submit = vi.fn<typeof fetch>().mockResolvedValueOnce(events());
  vi.stubGlobal("fetch", submit);
  const storageKey = notebookKey("owner","p1");
  const first = render(<MathNotebook {...props} storageKey={storageKey} />);
  const svg = screen.getByRole("img");
  svg.setPointerCapture = vi.fn();
  vi.stubGlobal("PointerEvent",MouseEvent);
  fireEvent.pointerDown(svg,{button:0,clientX:0,clientY:0});
  fireEvent.pointerUp(svg,{});
  typeWork();
  fireEvent.click(screen.getByText("²"));
  expect((screen.getByLabelText("Çözüm satırların") as HTMLTextAreaElement).value).toContain("²");
  fireEvent.change(screen.getByLabelText("Çözüm satırların"),{target:{value:wrong}});
  fireEvent.click(check());
  await screen.findByText(hint);
  expect(sessionStorage.getItem(storageKey)).toBeNull();
  fireEvent.click(screen.getByText("Bu sekmeye kaydet"));
  expect(readNotebook(storageKey)?.note).toContain(hint);
  expect(sessionStorage.getItem(storageKey)).not.toContain("Parantezi iki terime dağıt");
  first.unmount();
  const launcher = (prepId:string) => <BoardLauncher initialQuestion="" prepId={prepId} fromSolution={false}
    teacherV2 teacherName="Bilge" closeHref="/ogretmen" />;
  const board = render(launcher("p2"));
  expect(screen.queryByText(/Kayıtlı matematik/)).toBeNull();
  board.rerender(launcher("p1"));
  fireEvent.click(await screen.findByText(/Kayıtlı matematik/));
  expect((await screen.findByLabelText("Çözüm satırların") as HTMLTextAreaElement).value).toBe(wrong);
  expect(screen.getByText(/Dağılma kuralını/)).toBeTruthy();
  expect((check() as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByText("Kaleme dön"));
  expect(screen.getByRole("img").querySelector("polyline")).toBeTruthy();
  expect(submit).toHaveBeenCalledTimes(1);
  account.draftScope = "other";
  board.rerender(launcher("p1"));
  expect(screen.queryByText(/Dağılma kuralını/)).toBeNull();
  expect(screen.queryByText(/Kayıtlı matematik/)).toBeNull();
  account.draftScope = "owner";
  board.rerender(launcher("p1"));
  fireEvent.click(await screen.findByText(/Kayıtlı matematik/));
  fireEvent.click(await screen.findByText("Sekmedeki kaydı sil"));
  expect(readNotebook(storageKey)).toBeNull();
});

it("K057 · kimliği belirsiz, bozuk veya süresi geçmiş sayfayı açmaz", () => {
  const draft = {question, text:wrong, mode:"type", pen:"", note:hint, checked:null} as const;
  expect(saveNotebook(notebookKey(undefined,"p1"),draft)).toBe(false);
  const key = notebookKey("u","p1");
  sessionStorage.setItem(key, JSON.stringify({time:Date.now(),data:{...draft,pen:"invalid"}}));
  expect(readNotebook(key)).toBeNull();
  sessionStorage.setItem(key, JSON.stringify({time:Date.now()-7200001,data:draft}));
  expect(readNotebook(key)).toBeNull();
  expect(sessionStorage.getItem(key)).toBeNull();
});

it("çıkışta sekmedeki tüm ders taslakları temizlenir, diğer tercihler korunur", () => {
  sessionStorage.setItem(notebookKey("first","math"), "a");
  sessionStorage.setItem(notebookKey("second","physics"), "b");
  sessionStorage.setItem("theme","dark");
  clearNotebookDrafts();
  expect(sessionStorage.length).toBe(1);
  expect(sessionStorage.getItem("theme")).toBe("dark");
});

it.each(["destek yok", "yalnız uzak ses", "yerel ses"] as const)("7.4 · sorunlu satır ve ipucu için tek ücretli istek, %s", async state => {
  const available = state === "yerel ses";
  const submit = vi.fn<typeof fetch>().mockResolvedValueOnce(events());
  const speak = vi.fn<(utterance: SpeechSynthesisUtterance) => void>();
  const voice = { localService: true, lang: "tr-TR", name: "Türkçe", voiceURI: "yerel" };
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    constructor(readonly text: string) {}
  });
  vi.stubGlobal("speechSynthesis", state === "destek yok" ? undefined : {
    getVoices: () => available ? [voice] : [{ ...voice, localService:false }],
    speak, cancel:vi.fn(),
  });
  vi.stubGlobal("fetch",submit);
  render(<MathNotebook {...props}/>);
  typeWork();
  const field = screen.getByLabelText("Çözüm satırların") as HTMLTextAreaElement;
  fireEvent.change(field,{target:{value:wrong+"\nx = 10"}});
  // Kontrol akışı ve yeni ipucunun ilk React etkileri bittikten sonra etkileş.
  await act(async () => { fireEvent.click(check()); });
  fireEvent.click(await screen.findByText("Satırı seç"));
  expect(field.value.slice(field.selectionStart,field.selectionEnd)).toBe(wrong);
  await act(async () => { fireEvent.click(screen.getByText("Dinle · cihaz sesi")); });
  if (available) {
    expect(speak).toHaveBeenCalledTimes(1);
    const speech = speak.mock.calls[0]![0];
    expect(speech.voice).toBe(voice);
    expect(speech.text).toContain(hint);
    expect(screen.getByText("Dinlemeyi durdur")).toBeTruthy();
    act(() => speech.onend?.call(speech, {} as SpeechSynthesisEvent));
    expect(screen.getByText("Dinle · cihaz sesi")).toBeTruthy();
  } else {
    expect(screen.getByText(/Yerel Türkçe ses kullanılamıyor/)).toBeTruthy();
    expect(speak).not.toHaveBeenCalled();
  }
  expect(field.value).toBe(wrong+"\nx = 10");
  expect(submit).toHaveBeenCalledTimes(1);
});

it("K051 · PDF sorusu tahta taslağında kalır, yalnız onaylanan bedelle tek istek çıkar", async () => {
  const submit = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: "offline" }, { status: 503 }));
  vi.stubGlobal("fetch", submit);
  const question = "8, 0, 0 için rankı göster.";
  render(<BoardLauncher initialQuestion={question} prepId={null} fromPdfStudy fromSolution={false}
    teacherName="Bilge" closeHref="/ogretmen" />);
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(question);
  expect(screen.getByText(/yalnızca yazdığın soru/)).toBeTruthy();
  expect(submit).not.toHaveBeenCalled();
  const start = screen.getByRole("button", { name: /Tahtada anlat · 5 Kredi/ });
  await act(async () => { fireEvent.click(start); });
  expect(submit).toHaveBeenCalledOnce();
  const payload = JSON.parse(String(submit.mock.calls[0][1]?.body));
  expect(payload).toMatchObject({ boardQuestion: question, approvedCredits: 5 });
  expect(payload).not.toHaveProperty("solution");
});
