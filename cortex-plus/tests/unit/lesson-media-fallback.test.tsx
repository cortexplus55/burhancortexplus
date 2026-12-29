// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LessonDictation } from "@/components/parity/lesson-dictation";
import { practiceAudio } from "@/components/parity/practice-audio";
import PracticeSteps from "@/components/parity/practice-steps";
import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";
import content from "../fixtures/general-lesson.json";

const lazy = vi.hoisted(() => ({ load: vi.fn(), ready: false }));
vi.mock("@/components/parity/exam-node/use-node-lifecycle", () => ({ NODE_URL: "/node" }));
vi.mock("@/components/board/board-player", () => ({ BoardPlayer: () => null }));
vi.mock("@/components/chat/realtime/realtime-lazy", () => ({
  loadRealtimeParts: lazy.load,
  useRealtimeParts: () => lazy.ready ? { RealtimeVoiceBar: () => <p>Ses onayı</p> } : null,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  lazy.ready = false;
  lazy.load.mockReset();
  sessionStorage.clear();
});

const { intro, problem, solution, definition } = content;
const source = { file: definition.file, page: 1 };
const lesson = sealLessonV3ForPlay(lessonV3Schema.parse({ format: 3, title: content.label, screens: [
  { heading: "Kısa anlatım", concept: definition.concept, source, blocks: [{ type: "text", text: intro }] },
  { heading: "Çözümlü örnek", concept: definition.concept, source, blocks: [{ type: "example", example: { prompt: problem, solution } }] },
] }));
function sample() {
  return <PracticeSteps prepId="p" nodeId="n" attemptId="a" generationId="g" lesson={lesson}
    initial={{ revision: 0, phase: "intro", board: false, uploaded: true, general: true, teacherId: "duru",
      ...source, concept: definition.concept, evidence: "none" }} />;
}

it.each(["timeout", "hidden"])("sesli öğretmen açılamazsa ders kilitlenmez ve geç gelen modül kendiliğinden açılmaz · %s", reason => {
  vi.useFakeTimers();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  lazy.load.mockReturnValue(new Promise(() => {}));
  const view = render(sample());
  fireEvent.click(screen.getByText("Öğretmenle konuş"));
  expect(screen.getByText("Görüşme hazırlanıyor…")).toBeTruthy();
  if (reason === "timeout") {
    act(() => { vi.advanceTimersByTime(10_001); });
  } else {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    hidden.mockReturnValue(false);
  }
  expect(screen.getByText(/Sesli görüşme açılamadı/)).toBeTruthy();
  expect(screen.getByText("Örneği gör").hasAttribute("disabled")).toBe(false);
  lazy.ready = true;
  view.rerender(sample());
  expect(screen.queryByText("Ses onayı")).toBeNull();
  fireEvent.click(screen.getByText("Öğretmenle konuş"));
  act(() => { vi.advanceTimersByTime(15_000); });
  expect(screen.getByText("Ses onayı")).toBeTruthy();
  expect(screen.queryByText(/Sesli görüşme açılamadı/)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("geçersiz tahta sesi görsel anlatımı açık bırakır ve önceki klibi temizler", () => {
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", { createObjectURL: () => "blob:ilk", revokeObjectURL });
  expect(practiceAudio({ a: { mp3: "QQ==", durationMs: 30 }, b: { mp3: "#!", durationMs: 30 } })).toBeNull();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:ilk");
  expect(practiceAudio({ a: { mp3: "QQ==", durationMs: 30 } })?.tracks.a.url).toBe("blob:ilk");
});

it.each(["cancel", "timeout"])("dikte paketi geciktiğinde eski istek sonraki mikrofonu açamaz · %s", async action => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  vi.useFakeTimers();
  let resolve!: (state: string) => void;
  const start = vi.fn();
  class Local {
    static available = vi.fn().mockReturnValueOnce(new Promise<string>(r => { resolve = r; })).mockResolvedValue("available");
    local = false;
    get processLocally() { return this.local; }
    set processLocally(value: boolean) { this.local = value; }
    start = start;
    abort() { throw new Error("Henüz başlamadı"); }
  }
  vi.stubGlobal("SpeechRecognition", Local);
  const edit = vi.fn();
  render(<LessonDictation draft="Taslak" edit={edit} />);
  fireEvent.click(screen.getByText("Sesle yaz · cihazda"));
  if (action === "cancel") fireEvent.click(screen.getByText("Dikteyi iptal et"));
  else act(() => { vi.advanceTimersByTime(10_001); });
  await act(async () => { fireEvent.click(screen.getByText("Sesle yaz · cihazda")); });
  await act(async () => { resolve("available"); });
  expect(start).toHaveBeenCalledTimes(1);
  act(() => { vi.advanceTimersByTime(90_001); });
  expect(screen.getByText("Dikte durdu. Yazın korundu.")).toBeTruthy();
  expect(edit).not.toHaveBeenCalled();
});

it.each(["hidden", "typed", "late-result"])("dikte görünürlük olayı gecikse de mikrofonu ve yazıyı korur · %s", async reason => {
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  let resolve!: (state: string) => void;
  let deliver!: () => void;
  const started = vi.fn();
  class Local {
    static available = () => new Promise<string>(r => { resolve = r; });
    local = false;
    get processLocally() { return this.local; }
    set processLocally(value: boolean) { this.local = value; }
    onresult?: (event: unknown) => void;
    abort = vi.fn();
    start() {
      started();
      deliver = () => this.onresult?.({ results: [[{ transcript: "geç" }]] });
    }
  }
  vi.stubGlobal("SpeechRecognition", Local);
  const edit = vi.fn();
  const view = render(<LessonDictation draft="Taslak" edit={edit} />);
  fireEvent.click(screen.getByText("Sesle yaz · cihazda"));
  if (reason === "hidden") hidden.mockReturnValue(true);
  if (reason === "typed") view.rerender(<LessonDictation draft="Yeni yanıt" edit={edit} />);
  await act(async () => { resolve("available"); });
  if (reason === "late-result") {
    expect(started).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(true);
    act(() => deliver());
  } else expect(started).not.toHaveBeenCalled();
  expect(edit).not.toHaveBeenCalled();
  expect(screen.getByText("Dikte durdu. Yazın korundu.")).toBeTruthy();
});

it("sesli cevapta ikinci öbekteki olumsuzluğu atmaz ve kendiliğinden göndermez", async () => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const edit=vi.fn();
  class Local {
    static available=async()=>"available";
    get processLocally(){return true;}
    set processLocally(v:boolean){expect(v).toBe(true);}
    onresult?: (event:unknown)=>void;
    start(){
      this.onresult?.({results:[[{transcript:"Üçe iki"}],[{transcript:"değil, ikiye üç."}]]});
    }
  }
  vi.stubGlobal("SpeechRecognition",Local);
  render(<LessonDictation draft="" edit={edit}/>);
  await act(async()=>{fireEvent.click(screen.getByText("Sesle yaz · cihazda"));});
  expect(edit).toHaveBeenCalledExactlyOnceWith("Üçe iki değil, ikiye üç.");
});
