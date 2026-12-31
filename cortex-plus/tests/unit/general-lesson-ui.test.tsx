// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import content from "../fixtures/general-lesson.json";
import PracticeSteps from "@/components/parity/practice-steps";
import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";
import type { PracticeView } from "@/lib/learning/local-practice/types";

vi.mock("@/components/parity/exam-node/use-node-lifecycle", () => ({ NODE_URL: "/node" }));
vi.mock("@/components/board/board-player", () => ({
  BoardPlayer: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>Derse dön</button>,
}));

const { intro, problem, solution, definition } = content;
const source = { file: definition.file, page: 1 };
const lesson = sealLessonV3ForPlay(lessonV3Schema.parse({ format: 3, title: content.label, screens: [
  { heading: "Kısa anlatım", concept: definition.concept, source, blocks: [{ type: "text", text: intro }] },
  { heading: "Çözümlü örnek", concept: definition.concept, source,
    blocks: [{ type: "example", example: { prompt: problem, solution } }] },
] }));
const initial: PracticeView = { revision: 0, phase: "intro", board: true, openBoard: true, general: true,
  ...source, concept: definition.concept, evidence: "none", sourceHref: definition.sourceHref + "#page=1" };
const mount = (data: Partial<PracticeView> = {}) => render(<PracticeSteps prepId="p" nodeId="n" attemptId="a"
  generationId="g" lesson={lesson} initial={{ ...initial, ...data }} />);
// BoardBody splits prose into lines. Compare every line in display order.
const body = (selector: string) => Array.from(document.querySelectorAll(selector + " p"), p => p.textContent).join(" ");
const fake = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fake);
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fake.mockReset();
});
it("açılış önerisi bir kez gelir, öğrenci kapatır ve aynı konuyu yeniden açabilir", async () => {
  fake.mockImplementation(async () => Response.json({ board: { model: {}, clips: {} } }));
  const first = mount();
  fireEvent.click(await screen.findByText("Derse dön"));
  expect(body(".als-slide .als-body")).toContain(intro);
  first.unmount();
  mount();
  expect(fake).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Tahtada anlat"));
  await screen.findByText("Derse dön");
  expect(fake).toHaveBeenCalledTimes(2);
  expect(fake.mock.calls.map(([, options]) => JSON.parse(options.body).lessonTurn))
    .toEqual(Array(2).fill({ revision: 0, action: "board" }));
});
it("tahta yokken iki anlatım ekranını soru kapısı olmadan geçer", async () => {
  fake.mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(Response.json({ practice: { ...initial, revision: 1, phase: "example", openBoard: false } }))
    .mockResolvedValueOnce(Response.json({ practice: { ...initial, revision: 2, phase: "apply", openBoard: false,
      board: true, prompt: definition.apply.check.prompt } }));
  mount();
  await screen.findByRole("alert");
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("Devam et"));
  await waitFor(() => expect(body(".als-solution-body")).toContain(solution));
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("Devam et"));
  await screen.findByRole("textbox");
  expect(screen.queryByText("Tahtada anlat")).toBeNull();
  expect(screen.getByText("Soruyu tahtada gör")).toBeTruthy();
});
it("erken okuma yeni yanıt yazmaz, gecikmeli soru atlandığında puan veya ipucu oluşmaz", async () => {
  const first = mount({ openBoard: false, phase: "result", revision: 3, evidence: "initial", dueAt: Date.now() + 1 });
  fireEvent.click(screen.getByText("Dersi yeniden oku"));
  await waitFor(() => expect(screen.getByText(solution)).toBeTruthy());
  expect(screen.queryByText(definition.transfer.check.prompt)).toBeNull();
  first.unmount();
  mount({ phase: "transfer", revision: 3, board: true, openBoard: false, prompt: definition.transfer.check.prompt });
  expect(document.querySelector(".als-solution")).toBeNull();
  expect(document.body.textContent).not.toContain(solution.split(". ")[0]);
  const skip = screen.getByText(/Şimdilik geç/);
  expect(skip.getAttribute("href")).toBe("/ogretmen");
  skip.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(skip);
  expect(fake).not.toHaveBeenCalled();
});

it("ilk tahta gecikirse anlatım ve örnek hemen kullanılabilir, geç gelen yanıt adımı değiştirmez", async () => {
  let reply!: (r: Response) => void;
  fake.mockReturnValueOnce(new Promise<Response>(resolve => { reply = resolve; }))
    .mockResolvedValueOnce(Response.json({ practice: { ...initial, uploaded: true, phase: "example", revision: 1, openBoard: false } }));
  mount({ uploaded: true });
  expect(screen.queryByText(/sorusu hazırlanıyor/)).toBeNull();
  expect(body(".als-slide .als-body")).toContain(intro);
  fireEvent.click(screen.getByText("Örneği gör"));
  await waitFor(() => expect(body(".als-solution-body")).toContain(solution));
  reply(Response.json({ board: { model: {}, clips: {} } }));
  await waitFor(() => expect(fake.mock.calls[0][1].signal.aborted).toBe(true));
  expect(screen.queryByText("Derse dön")).toBeNull();
  expect(body(".als-solution-body")).toContain(solution);
});

it("ses yoksa açık metin yedeği ve ileri düğmesi kalır", async () => {
  mount({ openBoard: false, uploaded: true });
  fireEvent.click(screen.getByText("Dinle · cihaz sesi"));
  await screen.findByText(/Yerel Türkçe ses kullanılamıyor/);
  expect(body(".als-slide .als-body")).toContain(intro);
  expect(screen.getByText("Örneği gör").hasAttribute("disabled")).toBe(false);
  expect(fake).not.toHaveBeenCalled();
});

it("önceki sürümde kaydedilmiş yanıt, yüklenen dersin aynı aşamasında ve yeni öğretmenle kalır", () => {
  sessionStorage.setItem("cp-practice:a:g:2", "Bekleyen yanıt");
  const step = { uploaded:true, openBoard:false, phase:"apply", revision:2, prompt:"Ne sağlar?" } as const;
  const first = mount(step);
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Bekleyen yanıt");
  first.unmount();
  const next = mount({ ...step, revision:3, teacherId:"duru" });
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Bekleyen yanıt");
  next.unmount();
  mount({ ...step, revision:4, phase:"retry" });
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
});

it("dikte beklerken yazı kaybolmaz, sekme gizlenince geç gelen ses gönderilmez", async () => {
  let finish!: () => void;
  const abort = vi.fn();
  class Local {
    static available = vi.fn(async () => "available");
    local = false;
    set processLocally(value: boolean) { this.local = value; }
    get processLocally() { return this.local; }
    onresult?: (data: unknown) => void;
    abort = abort;
    start() {
      expect(this.local).toBe(true);
      finish = () => this.onresult?.({ results: [[{ transcript: "geç döküm" }]] });
    }
  }
  vi.stubGlobal("SpeechRecognition", Local);
  mount({ uploaded:true, openBoard:false, phase:"apply", prompt:"Ne sağlar?" });
  const draft = screen.getByRole("textbox") as HTMLTextAreaElement;
  fireEvent.click(screen.getByText("Sesle yaz · cihazda"));
  await waitFor(() => expect(finish).toBeTypeOf("function"));
  fireEvent.change(draft, { target:{ value:"Kendi yanıtım" } });
  vi.spyOn(document,"hidden","get").mockReturnValue(true);
  fireEvent(document,new Event("visibilitychange"));
  finish();
  expect(abort).toHaveBeenCalledTimes(1);
  expect(draft.value).toBe("Kendi yanıtım");
  expect(fake).not.toHaveBeenCalled();
  expect(Local.available).toHaveBeenCalledWith({langs:["tr-TR"],processLocally:true});
});

it("sınavsız akış aynı LessonV3 oynatıcısında kaynak ve öğretmeni taşır, yıldız vadetmez", () => {
  const { container } = mount({ uploaded: true, openBoard: false, teacherId: "duru", teacherName: "Duru" });
  expect(container.querySelector("article.als .als-top .als-progress")).toBeTruthy();
  expect(container.querySelector(".als-toolbar [data-teacher=duru]")).toBeTruthy();
  expect(container.querySelector(".als-toolbar a")?.getAttribute("href")).toBe(initial.sourceHref);
  expect(container.querySelector(".als .als-cta")?.textContent).toContain("Örneği gör");
  expect(container.querySelector(".als-stars")).toBeNull();
  expect(body(".als-slide .als-body")).toContain(intro);
  expect(container.textContent).not.toContain(solution);
  expect(fake).not.toHaveBeenCalled();
});

it("kısmi cevabın taslağını korur ve ertesi gün yardım taşımaz", async () => {
  const feedback = "Yazdığın kısım doğru. Eksik kısmı ekler misin?";
  for (const phase of ["apply", "transfer"] as const) {
    fake.mockResolvedValueOnce(Response.json({ error: "unclear", feedback }, { status: 422 }));
    const page = mount({ phase, revision: 2, openBoard: false, prompt: "İki gerekçeyi açıkla." });
    const input = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(input, {target: {value: "İlk gerekçe"}});
    fireEvent.click(screen.getByText("Yanıtı kontrol et"));
    await screen.findByText(phase === "apply" ? feedback : /güvenle değerlendiremedim/);
    expect(input.value).toBe("İlk gerekçe");
    if (phase === "transfer") expect(screen.queryByText(feedback)).toBeNull();
    page.unmount();
  }
});

it("mobil PDF dersi yazımı başlatmadan 16/C Defter ile açılır, Gece seçilirse yeniden açılış onu korur", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width: 900px"), media: query,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
  }));
  const look = "cp:ders:gorunum";
  localStorage.removeItem(look);
  try {
    const view = mount({ uploaded: true, openBoard: false });
    await waitFor(() => expect(localStorage.getItem(look)).toBe("defter"));
    const paper = document.querySelector('.als[data-cp-screen="16"][data-cp-design="C"][data-gorunum="defter"]');
    expect(paper).toBeTruthy();
    expect(body(".als-slide .als-body")).toContain(intro);
    expect(screen.queryByText("Hepsini göster")).toBeNull();
    fireEvent.click(screen.getByTitle("Gece"));
    view.unmount();
    mount({ uploaded: true, phase: "example", openBoard: false });
    expect(localStorage.getItem(look)).toBe("gece");
    expect(document.querySelector('.als[data-gorunum="gece"]')).toBeTruthy();
    expect(fake).not.toHaveBeenCalled();
  } finally {
    localStorage.removeItem(look);
  }
});

it.each(["Devam et", "Atla.", "Soru sorma", "Test istemiyorum", "Sadece dinlemek istiyorum"])(
  "K013 • %s yazılınca atlama düğmesiyle aynı puansız kayıt", async text => {
    fake.mockResolvedValueOnce(Response.json({ practice: { ...initial, phase: "result", openBoard: false, deferred: true } }));
    mount({ phase: "apply", uploaded: true, openBoard: false, prompt: definition.apply.check.prompt });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
    fireEvent.click(screen.getByText("Yanıtı kontrol et"));
    const request = JSON.parse(fake.mock.calls[0][1].body);
    expect(request.lessonTurn.action).toBe("defer");
    expect(request).not.toHaveProperty("checkAnswer");
    await screen.findByText("Ders tamamlandı");
  },
);
it.each(["Soruyu tekrar et", "Emin değilim", "Bir dakika düşünmek istiyorum"])(
  "K013 • %s soruyu ve aynı adımı korur", text => {
    mount({ phase: "apply", uploaded: true, openBoard: false, prompt: definition.apply.check.prompt });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
    fireEvent.click(screen.getByText("Yanıtı kontrol et"));
    expect(fake).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain(text.startsWith("Soruyu") ? definition.apply.check.prompt : "puan");
    expect(screen.getByRole("textbox")).toBeTruthy();
  },
);

it("Bilmiyorum ipucu açar, bildirim kaybolunca aynı yardım kaydını doğrular", async () => {
  fake.mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ practice: { ...initial, phase: "repair", assisted: true, openBoard: false, feedback: "Kısa ipucu" } }));
  mount({ phase: "apply", uploaded: true, openBoard: false, prompt: definition.apply.check.prompt });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Bilmiyorum." } });
  fireEvent.click(screen.getByText("Yanıtı kontrol et"));
  await screen.findByText(/Kayıt doğrulanamadı/);
  fireEvent.click(screen.getByText("Yanıtı kontrol et"));
  await screen.findByText("Kısa ipucu");
  const [first, again] = fake.mock.calls.map(([, options]) => JSON.parse(options.body));
  expect(again).toEqual(first);
  expect(first.lessonTurn.action).toBe("help");
  expect(first).not.toHaveProperty("checkAnswer");
});

it.each(["Bir dakika", "Bilmiyorum ama sanırım su", "Test istemiyorum çünkü ışık enerji verir", "Enerji dönüşümü devam eder."])(
  "yanıtın içinden komut çıkarmaz • %s", async text => {
    fake.mockResolvedValueOnce(Response.json({ error: "unclear" }, { status: 422 }));
    mount({ phase: "apply", uploaded: true, openBoard: false, prompt: definition.apply.check.prompt });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
    fireEvent.click(screen.getByText("Yanıtı kontrol et"));
    await screen.findByRole("alert");
    expect(JSON.parse(fake.mock.calls[0][1].body)).toMatchObject({ lessonTurn: { action: "submit" }, checkAnswer: { text } });
  },
);
