// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import MathNotebook from "@/components/board/math-notebook";
import * as ink from "@/components/board/notebook-ink";
import * as image from "@/lib/upload/compress-image";
import { notebookKey, readNotebook, type NotebookDraft } from "@/lib/board/notebook-draft";
import { WORK_MAX_LINES } from "@/lib/learning/mock-exam/work-steps";

const pen = "1000000ffffff";
const question = "Karenin alanı kaçtır?";
const storageKey = notebookKey("owner", "p1");
const props = { open: true, teacherName: "Bilge", question, storageKey, onClose: vi.fn() };
const transfer = "Okunan el yazısını düzenle";
const field = () => screen.getByLabelText("Çözüm satırların") as HTMLTextAreaElement;

afterEach(() => {
  sessionStorage.clear();
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function start(text = "", status = "checked", readable = true, state = "error") {
  vi.spyOn(ink, "inkFile").mockResolvedValue(new File(["ink"], "cozum.png", { type: "image/png" }));
  vi.spyOn(image, "compressImageForUpload").mockImplementation(async file => file);
  const solution = {
    readable, steps: [{ say: "Öğretmen adımı" }], options: [], kind: "open", answer: { value: "9" },
    studentCheck: {
      state, firstError: { line: 2 }, explanation: "Tekrar dene.",
      lines: [{ n: 1, status: "ok", text: "a=3" }, { n: 2, status: "error", text: "3×3=8" }],
    },
  };
  const rows = [{ type: "solution", solution, status, ms: 1 }, { type: "done", ms: 2 }];
  const submit = vi.fn<typeof fetch>().mockResolvedValue(new Response(rows.map(row => JSON.stringify(row) + "\n").join("")));
  vi.stubGlobal("fetch", submit);
  const initial: NotebookDraft = { question, pen, text, mode: "pen", checked: null, note: "" };
  const view = render(<MathNotebook {...props} initial={initial} />);
  fireEvent.click(screen.getByRole("button", { name: /Çözümümü kontrol et/ }));
  await screen.findByText("Bilge · 1. kontrol");
  return { view, submit };
}

it.each(["", "Önceki yazım", "Önceki yazım\n"])("K089 · yalnız onaylı satırları ekler, düzeltmeyi ve çizimi korur (%j)", async text => {
  const { view, submit } = await start(text);
  fireEvent.click(screen.getByText(transfer));
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("Klavyeyle yaz"));
  expect(field().value).toBe(text);
  fireEvent.click(screen.getByText("Kaleme dön"));
  fireEvent.click(screen.getByText(transfer));
  fireEvent.click(screen.getByText(text ? "Yazımın sonuna ekle" : "Klavyeye aktar"));
  const prefix = text ? "Önceki yazım\n" : "";
  expect(field().value).toBe(prefix + "a=3\n3×3=8");
  const corrected = prefix + "a=3\n3² = 9";
  fireEvent.change(field(), { target: { value: corrected } });
  fireEvent.click(screen.getByText("Kaleme dön"));
  expect(screen.queryByText(transfer)).toBeNull();
  fireEvent.click(screen.getByText("Klavyeyle yaz"));
  expect(readNotebook(storageKey)).toBeNull();
  fireEvent.click(screen.getByText("Bu sekmeye kaydet"));
  const saved = readNotebook(storageKey)!;
  expect(saved).toMatchObject({ pen, text: corrected, mode: "type", checked: "pen" });
  view.unmount();
  render(<MathNotebook {...props} initial={saved} />);
  expect(field().value).toBe(corrected);
  fireEvent.click(screen.getByText("Kaleme dön"));
  expect(screen.getByRole("img").querySelector("polyline")?.getAttribute("points")).toContain("640,360");
  expect((screen.getByRole("button", { name: /Çözümümü kontrol et/ }) as HTMLButtonElement).disabled).toBe(true);
  expect(submit).toHaveBeenCalledTimes(1);
});

it.each([["uncertain", true, "error"], ["checked", false, "error"], ["checked", true, "no_work"]] as const)(
  "K089 · güvenilir satır yoksa aktarım sunmaz (%s, %s, %s)", async (status, readable, state) => {
    await start("", status, readable, state);
    expect(screen.queryByText(transfer)).toBeNull();
  },
);

it.each(["a".repeat(2800), "b\n".repeat(WORK_MAX_LINES)])("K089 · önceki metni sınırda kesmez", async text => {
  await start(text);
  fireEvent.click(screen.getByText(transfer));
  expect((screen.getByText("Yazımın sonuna ekle") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByText("Klavyeyle yaz"));
  expect(field().value).toBe(text);
});

it("K089 · çizim değişince eski okuma aktarılmaz", async () => {
  await start();
  expect(screen.getByText(transfer)).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Son çizgiyi geri al"));
  expect(screen.queryByText(transfer)).toBeNull();
});
