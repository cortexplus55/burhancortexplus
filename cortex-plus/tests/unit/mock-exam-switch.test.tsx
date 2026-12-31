// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MockExamSetup } from "@/components/parity/mock-exam-setup";
import { distinctMcq, promisedPaper } from "@/lib/learning/deneme-budget-proof";
import { EXAM_BUILD_VERSION, publishReady } from "@/lib/learning/exam-assembly";
import { mockExamStatusFromRows, readStoredMockRun } from "@/lib/learning/mock-exam/progress";
import { mockDraftHasAnswerKey } from "@/lib/learning/mock-exam/publication-key";
import { examReviewDigest } from "@/lib/learning/mock-exam/independent-review";
import { insertMockExamQuestions } from "@/lib/learning/mock-exam/create";
import type { MockExamQuestionDraft } from "@/lib/learning/mock-exam/types";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, prefetch: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

const slots = promisedPaper();
const topics = [...new Map(slots.map(s => [s.topicId, { id: s.topicId!, label: s.topicLabel }])).values()];
function draft(slot: typeof slots[number], n: number): MockExamQuestionDraft {
  const row = distinctMcq(slot.topicLabel, slot.topicId ?? null, n);
  const q: MockExamQuestionDraft = {
    type: "mcq", text: row.text, options: [...row.options!], correctAnswers: [...row.correctAnswers!], points: 4,
    topicLabel: slot.topicLabel, topicId: slot.topicId ?? null, explanation: row.explanation!,
    source: { label: "kaynak", page: null, documentId: null }, modelAnswer: "", rubric: [], optionWhy: [], difficulty: "medium",
  };
  return { ...q, examReview: examReviewDigest(q, q.correctAnswers[0]!) };
}

it("5.2 · iki hatalı adayla açılmaz, ekran değişip dönünce doğrulanmış 20 soru yalnız bir kez açılır", async () => {
  vi.useFakeTimers();
  const id = "exam";
  const initial = slots.map((slot, i) => draft(slot, i + 1));
  initial[0]!.explanation = "Doğrulamadan sonra değişti.";
  initial[1]!.correctAnswers = initial[1]!.options.slice(0, 2);
  const accepted = initial.filter(mockDraftHasAnswerKey);
  expect(accepted).toHaveLength(18);
  const assemble = (items: MockExamQuestionDraft[]) => publishReady(slots, items.filter(mockDraftHasAnswerKey),
    q => ({ ...q, sourceLabel: q.source.label }));
  expect(assemble(initial).ok).toBe(false);
  const insert = vi.fn(async (rows: unknown[]) => ({ error: null, count: rows.length }));
  const service = { from: () => ({ insert }) };
  expect(await insertMockExamQuestions(service as never, id, initial)).toBe(false);
  expect(insert).not.toHaveBeenCalled();

  // Taklit ağda ilk yanıt ekran değişiminde kaybolur. Durum, doğrulama ve soru kaydı gerçek uygulama kodudur.
  let published = false;
  const bodies: { resumeId?: string; preset?: string }[] = [];
  const fetchLocal = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("/status?")) {
      const cpBuild = { v: EXAM_BUILD_VERSION, building: !published, examId: published ? id : null, leaseUntil: 0 };
      return Response.json(mockExamStatusFromRows([{ id, blueprint: { cpBuild } }], { now: Date.now() }));
    }
    if (init?.method !== "POST") return Response.json({});
    bodies.push(JSON.parse(String(init.body)));
    if (bodies.length === 1) throw new TypeError("Sekme kapandı");
    const paper = assemble([...accepted, draft(slots[0]!, 21), draft(slots[1]!, 22)]);
    if (!paper.ok) return Response.json({}, { status: 409 });
    published = await insertMockExamQuestions(service as never, id, paper.items);
    return Response.json({ examId: published ? id : null });
  });
  vi.stubGlobal("fetch", fetchLocal);
  const setup = <MockExamSetup prepId="prep" topics={topics} formatSummary={null} isAdmin={false} />;
  const view = render(setup);
  fireEvent.click(screen.getByRole("button", { name: "Ayarlarını incele" }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sınavı başlat" })); });
  expect(bodies).toHaveLength(1);
  expect(readStoredMockRun("prep")).toBeTruthy();
  expect(push).not.toHaveBeenCalled();
  view.unmount();
  render(setup);
  await act(async () => { await vi.advanceTimersByTimeAsync(4100); });
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toMatchObject({ ...bodies[0], resumeId: id });
  expect(insert).toHaveBeenCalledOnce();
  const rows = insert.mock.calls[0]![0] as Array<{question_text: string; correct_answers: string[]}>;
  expect(rows).toHaveLength(20);
  expect(new Set(rows.map(r => r.question_text)).size).toBe(20);
  expect(rows.every(r => r.correct_answers.length === 1)).toBe(true);
  expect(rows.some(r => initial.slice(0, 2).some(q => q.text === r.question_text))).toBe(false);
  expect(readStoredMockRun("prep")).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
  expect(push).toHaveBeenCalledExactlyOnceWith("/deneme-sinavlari/prep/deneme/exam");
});
