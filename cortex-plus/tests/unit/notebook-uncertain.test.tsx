// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { loadUncertainGroups } from "@/lib/learning/notebook-uncertain";
import { MistakeNotebookView } from "@/components/parity/mistake-notebook-view";
import { fakeSupabase, has } from "./helpers/query-recorder";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/feature-flags", () => ({ SPACED_REVIEW_FLAG: "review", isFeatureEnabled: () => true }));
vi.mock("@/components/parity/page-shell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/parity/mistake-runner", () => ({ MistakeRunner: () => null }));
afterEach(cleanup);

describe("K031 · kararsız doğruların defteri", () => {
  it("yanlışla aynı konuda ayrı gösterir, itirazı ve iptal edileni çıkarır, anahtarı taşımaz", async () => {
    const db = fakeSupabase(call => {
      if (call.table === "exam_prep_review_items") return { data: [
        "uncertain:mock:a:q1", "uncertain:mock:a:q2", "uncertain:mock:a:q3", "uncertain:lesson:2",
      ].map(source_ref => ({ topic_label: "Kuvvet", exam_prep_id: "p", source_ref, due_on: "2020-03-04" })) };
      if (call.table === "practice_exam_questions") return { data: ["q1", "q2", "q3"].map(id =>
        ({ id, question_type: "mcq", options: ["A", "B"], correct_answer: id === "q2" ? null : "B" })) };
      if (call.table === "question_reports") return { data: [{ question_ref: "q3" }] };
    });
    const uncertain = await loadUncertainGroups(db.service as unknown as Parameters<typeof loadUncertainGroups>[0], "student");
    expect(uncertain).toEqual([{ label: "Kuvvet", prepId: "p", count: 2, due: true, firstDay: "2020-03-04" }]);
    expect(db.calls.every(c => c.op === "select" && has(c, "eq", c.table === "practice_exam_questions" ? "practice_exams.user_id" : "user_id", "student"))).toBe(true);
    expect(has(db.calls[0], "eq", "status", "active")).toBe(true);
    render(<MistakeNotebookView uncertain={uncertain} masteredCount={0} groups={[{ label: "Kuvvet", questions: [{
      id: "1", topicLabel: "Kuvvet", questionText: "Soru", options: ["A","B"], source: "deneme", correctStreak: 0, wrongCount: 1,
    }] }]} />);
    expect(screen.getAllByText("Kuvvet")).toHaveLength(1);
    expect(screen.getByText(/1 yanlış soru bekliyor/)).toBeTruthy();
    expect(screen.getByText("2 emin olmadığın doğru")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Bugünkü tekrarı aç/ }).getAttribute("href")).toBe("/deneme-sinavlari/p/tekrar");
  });
  it("yanlış yoksa kararsız doğru yine görünür, günü gelmeden başlatmaz", () => {
    render(<MistakeNotebookView uncertain={[{ label:"İvme", prepId:"p", count:1, due:false, firstDay:"2099-01-05" }]} masteredCount={0} groups={[]} />);
    expect(screen.getByText("İvme")).toBeTruthy();
    expect(screen.getByText("1 emin olmadığın doğru · Tekrar 5 Oca")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
