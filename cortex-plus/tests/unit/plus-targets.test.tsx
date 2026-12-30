// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { plusContext, plusShortcuts } from "@/lib/mobile/plus-context";
import Cards from "@/app/studio/flashcard/page";
import Podcast from "@/app/studio/podcast/page";
import Quiz from "@/app/studio/quiz/page";
import Exam from "@/app/deneme-sinavlari/[prepId]/deneme/[examId]/page";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ requireStudentArea: async () => ({ supabase: { from }, user: { id: "u" } }) }));
vi.mock("@/lib/credits/rules", () => ({ getCreditCost: () => 5 }));
vi.mock("@/lib/learning/studio-conversation", () => ({ studioConversationOption: () => null }));
vi.mock("@/lib/ui-v2/flags", () => ({ uiV2: () => false }));
vi.mock("@/lib/ui-v2/scope", () => ({ UiScope: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/student/parity-shell-props", () => ({ loadParityShellProps: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => ({
  from: () => ({ select: () => ({ eq: async () => ({ data: [{ id: "q", correct_answer: "Doğru" }] }) }) }),
}) }));
vi.mock("@/components/parity/sor-shell", () => ({ ParitySorShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/parity/paper-exam-runner", () => ({ PaperExamRunner: () => null }));
vi.mock("@/components/parity/exam-runner", () => ({
  ParityExamRunner: ({ prepId, examId }: { prepId: string; examId: string }) => <div>{prepId}/{examId}</div>,
}));

// Hedefin sunucu bileşeni gerçek. Üretime veya sınav oturumuna geçmeden teslim aldığı kaynağı oku.
vi.mock("@/components/learning/studio/flashcard-studio", () => ({ FlashcardStudio: Capture }));
vi.mock("@/components/learning/studio/podcast-studio", () => ({ PodcastStudio: Capture }));
vi.mock("@/components/learning/studio/quiz-studio", () => ({ QuizStudio: Capture }));
function Capture({ initialDocumentId, documents, autoStart }: {
  initialDocumentId: string | null; documents: { id: string; fileName: string }[]; autoStart: boolean;
}) {
  return <div>{documents.find(d => d.id === initialDocumentId)?.fileName ?? "kaynak yok"} / {autoStart ? "üret" : "onay"}</div>;
}

const selected = "d542b321-aca0-43b6-8d2e-311e79602903";
const exam = "2105ec2d-0b3b-4b0e-9aee-bb98ac76d240";
const prep = "097164a0-c7ee-48a0-b7b9-9814f3330005";
const doc = { user_id: "u", file_name: "Seçilen.pdf", deleted_at: null, part_of: null, status: "completed" };
const tables: Record<string, Record<string, unknown>[]> = {
  documents: [
    ...Array.from({ length: 13 }, (_, i) => ({ ...doc, id: String(i), file_name: "Başka " + i })),
    { ...doc, id: selected }, { ...doc, id: exam, user_id: "başkası" }, { ...doc, id: prep, deleted_at: "dün" },
  ],
  practice_exams: [{ user_id: "u", id: exam, exam_prep_id: prep }],
  practice_exam_questions: [{ id: "q", exam_id: exam, question_type: "true_false", question_text: "2 + 2 = 4", options: [] }],
};
function from(table: string) {
  let rows = tables[table] ?? [];
  return {
    select() { return this; },
    eq(key: string, value: unknown) { rows = rows.filter(d => d[key] === value); return this; },
    is(key: string, value: unknown) { return this.eq(key, value); },
    in() { return this; },
    order() { return this; },
    get data() { return rows; },
    limit(n: number) { rows = rows.slice(0, n); return this; },
    maybeSingle() { return { data: rows[0] ?? null }; },
  };
}

afterEach(cleanup);
const pages = { "/studio/flashcard": Cards, "/studio/podcast": Podcast, "/studio/quiz": Quiz };
for (const link of plusShortcuts(plusContext("/dokumanlar/" + selected, prep))) {
  const url = new URL(link.href, "https://example.invalid");
  const page = pages[url.pathname as keyof typeof pages];
  it("K077 seçili eski PDF son 12 belgeden önce de korunur · " + url.pathname, async () => {
    render(await page({ searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) }));
    expect(screen.getByText("Seçilen.pdf / onay")).toBeTruthy();
  });
  it.each([prep, exam])("K077 silinen veya başka birine ait belge ile üretime geçmez · " + url.pathname + " %s", async documentId => {
    await expect(page({ searchParams: Promise.resolve({ documentId, baslat: "1", topic: "Belgenin tamamı" }) }))
      .rejects.toThrow(/404/);
  });
}
it("K077 deneme kısa yolu yalnız aynı hazırlığın sınavına gider", async () => {
  const links = plusShortcuts(plusContext("/deneme-sinavlari/" + prep + "/deneme/" + exam + "/incele", selected));
  const [, , prepId, , examId] = links[0].href.split("/");
  render(await Exam({ params: Promise.resolve({ prepId, examId }), searchParams: Promise.resolve({}) }));
  expect(screen.getByText(prep + "/" + exam)).toBeTruthy();
  await expect(Exam({ params: Promise.resolve({ prepId: selected, examId }), searchParams: Promise.resolve({}) }))
    .rejects.toThrow(/404/);
});
