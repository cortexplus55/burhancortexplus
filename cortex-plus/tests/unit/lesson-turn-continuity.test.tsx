// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import { speakTurkish, stopSpeech } from "@/lib/learning/studio-speech";
import { Listen } from "@/components/parity/lesson-listen";
import PracticeSteps from "@/components/parity/practice-steps";
import { sealLessonForPlay } from "@/lib/learning/lesson-play";
import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";
import type { PracticeView } from "@/lib/learning/local-practice/types";
import content from "../fixtures/general-lesson.json";

vi.mock("@/components/parity/exam-node/use-node-lifecycle", () => ({ NODE_URL: "/node" }));
vi.mock("@/components/board/board-player", () => ({ BoardPlayer: () => <p>Tahta açık</p> }));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const { intro, problem, solution, definition } = content;
const source = { file: definition.file, page: 1 };
const lesson = sealLessonV3ForPlay(lessonV3Schema.parse({ format: 3, title: content.label, screens: [
  { heading: "Kısa anlatım", concept: definition.concept, source, blocks: [{ type: "text", text: intro }] },
  { heading: "Çözümlü örnek", concept: definition.concept, source,
    blocks: [{ type: "example", example: { prompt: problem, solution } }] },
] }));
function mount(data: Partial<PracticeView>) {
  return render(<PracticeSteps prepId="p" nodeId="n" attemptId="a" generationId="g" lesson={lesson}
    initial={{ revision: 0, phase: "intro", board: true, uploaded: true, general: true,
      ...source, concept: definition.concept, evidence: "none", ...data }} />);
}

function delayed() {
  let finish!: (data: Response) => void;
  const response = new Promise<Response>(resolve => { finish = resolve; });
  const fetch = vi.fn().mockReturnValueOnce(response);
  vi.stubGlobal("fetch", fetch);
  return { fetch, finish };
}

it("öğrenci dinlemeyi seçtiyse geciken tahta metnin üstüne açılmaz", async () => {
  const { fetch, finish } = delayed();
  mount({ openBoard: true });
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Dinle · cihaz sesi"));
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => finish(Response.json({ board: { model: {}, clips: {} } })));
  expect(screen.queryByText("Tahta açık")).toBeNull();
  expect(screen.getByText("Örneği gör")).toBeTruthy();
});

it("aynı ders yeniden açıldığında eski isteğin sonucu güncel taslağı silemez", async () => {
  const { finish } = delayed();
  const step = { phase: "apply", revision: 2, prompt: "Işık ne sağlar?" } as const;
  const first = mount(step);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Eski yanıt" } });
  fireEvent.click(screen.getByText("Yanıtı kontrol et"));
  first.unmount();
  const second = mount(step);
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Düzeltilmiş yanıt" } });
  await act(async () => finish(Response.json({ practice: { revision: 3, phase: "result" } })));
  second.unmount();
  mount(step);
  expect(screen.getByDisplayValue("Düzeltilmiş yanıt")).toBeTruthy();
});

it("kısmi yanıttan sonra yalnız öğrencinin düzenlediği metni yeniden gönderir", async () => {
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: "unclear", feedback: "İkinci noktayı ekle." }, { status: 422 }))
    .mockResolvedValueOnce(Response.json({ error: "unclear" }, { status: 422 }));
  vi.stubGlobal("fetch", send);
  mount({ phase: "apply", revision: 2, prompt: "İki noktayı açıkla." });
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Önceki düşüncem" } });
  fireEvent.click(screen.getByText("Yanıtı kontrol et"));
  await screen.findByText("İkinci noktayı ekle.");
  expect(screen.getByDisplayValue("Önceki düşüncem")).toBe(field);
  fireEvent.change(field, { target: { value: "İkisini de yeniden yazdım." } });
  expect(screen.queryByText("İkinci noktayı ekle.")).toBeNull();
  fireEvent.click(screen.getByText("Yanıtı kontrol et"));
  await screen.findByText(/güvenle değerlendiremedim/);
  expect(JSON.parse(send.mock.calls[1][1].body).checkAnswer).toEqual({ text: "İkisini de yeniden yazdım." });
});

it("sayısal yanıta telefonda birim eklenebilir ve eski ipucu yeni metne ait görünmez", async () => {
  const gradeCheck = vi.fn()
    .mockResolvedValueOnce({ correct: false, unmeasured: true, clarification: "partial", message: "Birimi ekle." })
    .mockResolvedValueOnce({ correct: true });
  const sealed = sealLessonForPlay({
    title: "Yol ve süre", overview: "Bir bisikletlinin farklı parkurlarda yaptığı yolculuğu düşünelim.",
    sections: [{ heading: "Ortalama sürat", body: "Toplam yolu geçen süreye böl.",
      check: { type: "numerical", prompt: "30 metreyi 5 saniyede giden bisikletlinin sürati nedir?",
        answer: "6 m/s", explanation: "Otuz metreyi beş saniyeye böleriz." } }],
    summary: ["Yol", "Süre", "Sürat"],
  });
  render(<ExamLessonSteps lesson={sealed} gradeCheck={gradeCheck} onFinish={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  const field = screen.getByLabelText("Sayısal yanıt");
  expect(field.getAttribute("inputmode")).toBe("text");
  fireEvent.change(field, { target: { value: "6" } });
  fireEvent.click(screen.getByText("Yanıtı kontrol et"));
  await screen.findByText("Birimi ekle.");
  expect(screen.getByDisplayValue("6")).toBe(field);
  fireEvent.change(field, { target: { value: "6 m/s" } });
  expect(screen.queryByText("Birimi ekle.")).toBeNull();
  expect(screen.queryByRole("button", { name: /Devam et/ })).toBeNull();
  fireEvent.click(screen.getByText("Yanıtı kontrol et"));
  await screen.findByText(/Harika/);
  expect(gradeCheck).toHaveBeenLastCalledWith(0, { text: "6 m/s" }, "primary");
});

function voices() {
  const local = { name: "Türkçe", lang: "tr_TR", voiceURI: "yerel", localService: true };
  const list = [{ ...local, localService: false }];
  const synth = Object.assign(new EventTarget(), { getVoices: () => list, speak: vi.fn(), cancel: vi.fn() });
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    text: string;
    constructor(text: string) { this.text = text; }
  });
  return { synth, list, local };
}

it("önce uzak ses gelirse yerel sesi bekler ve düzeltilen önizlemede eski sesi durdurur", async () => {
  const { synth, local, list } = voices();
  const view = render(<Listen text="İlk anlatım." />);
  fireEvent.click(screen.getByRole("button"));
  await act(async () => { synth.dispatchEvent(new Event("voiceschanged")); });
  expect(synth.speak).not.toHaveBeenCalled();
  list.push(local);
  synth.dispatchEvent(new Event("voiceschanged"));
  await waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(1));
  const initial = synth.speak.mock.calls[0][0];
  expect(initial.voice).toBe(local);
  view.rerender(<Listen text="Düzeltilmiş anlatım." />);
  expect(synth.cancel).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Dinle · cihaz sesi"));
  await waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(2));
  act(() => initial.onend());
  expect(synth.speak.mock.calls[1][0].text).toBe("Düzeltilmiş anlatım.");
  expect(screen.getByText("Dinlemeyi durdur")).toBeTruthy();
});

it("ses listesi beklenirken çıkmak başka bir seslendirmeyi iptal etmez", async () => {
  const { synth, local, list } = voices();
  const view = render(<Listen text="Örneği oku." />);
  fireEvent.click(screen.getByRole("button"));
  view.unmount();
  list.push(local);
  await act(async () => { synth.dispatchEvent(new Event("voiceschanged")); });
  expect(synth.speak).not.toHaveBeenCalled();
  expect(synth.cancel).not.toHaveBeenCalled();
});

it.each(["cleanup", "late-end"])("sessiz iptalden sonra eski dinleme yeni konuşmayı kesemez · %s", async order => {
  const { synth, local, list } = voices();
  list.push(local);
  const view = render(<Listen text="Bir. İki." position="iki-oynatici" />);
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(1));
  const old = synth.speak.mock.calls[0][0];
  const finished = vi.fn();
  await act(async () => { speakTurkish("Öğretmenin yanıtı.", { localOnly: true, onEnd: finished }); });
  await waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(2));
  expect(screen.getByText(/Dinlemeye devam et/)).toBeTruthy();
  if (order === "cleanup") view.unmount();
  await act(async () => { old.onend(); old.onerror({ error: "interrupted" }); });
  if (order === "late-end") view.unmount();
  expect(synth.cancel).toHaveBeenCalledTimes(1);
  expect(synth.speak).toHaveBeenCalledTimes(2);
  expect(finished).not.toHaveBeenCalled();
  act(() => synth.speak.mock.calls[1][0].onend());
  expect(finished).toHaveBeenCalledTimes(1);
});

it("cihaz konuşmayı başlatamazsa bir sonraki denemede ses yolu serbest kalır", async () => {
  const { synth, local, list } = voices();
  list.push(local);
  synth.speak.mockImplementationOnce(() => { throw Error("hoparlör meşgul"); });
  render(<Listen text="Tekrar dene." />);
  fireEvent.click(screen.getByRole("button"));
  await screen.findByText(/Yerel Türkçe ses kullanılamıyor/);
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(2));
  expect(screen.getByText("Dinlemeyi durdur")).toBeTruthy();
});

it("cihaz sesi henüz seçilemeden durdurulan bir yanıt daha sonra kendi başına başlamaz", async () => {
  const { synth, local, list } = voices();
  const interrupted = vi.fn();
  speakTurkish("Eski konuşma.", { localOnly: true, onInterrupted: interrupted });
  stopSpeech();
  list.push(local);
  synth.dispatchEvent(new Event("voiceschanged"));
  await waitFor(() => expect(interrupted).toHaveBeenCalledTimes(1));
  expect(synth.speak).not.toHaveBeenCalled();
});
