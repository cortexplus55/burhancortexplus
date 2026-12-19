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
  expect(screen.getByText(intro)).toBeTruthy();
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
  await screen.findByText(solution);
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
  expect(screen.queryByText(solution)).toBeNull();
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
  expect(screen.getByText(intro)).toBeTruthy();
  fireEvent.click(screen.getByText("Devam et"));
  await screen.findByText(solution);
  reply(Response.json({ board: { model: {}, clips: {} } }));
  await waitFor(() => expect(fake.mock.calls[0][1].signal.aborted).toBe(true));
  expect(screen.queryByText("Derse dön")).toBeNull();
  expect(screen.getByText(solution)).toBeTruthy();
});

it("ses yoksa açık metin yedeği ve ileri düğmesi kalır", async () => {
  mount({ openBoard: false, uploaded: true });
  fireEvent.click(screen.getByText("Dinle · cihaz sesi"));
  await screen.findByText(/Yerel Türkçe ses kullanılamıyor/);
  expect(screen.getByText(intro)).toBeTruthy();
  expect(screen.getByText("Devam et").hasAttribute("disabled")).toBe(false);
  expect(fake).not.toHaveBeenCalled();
});
