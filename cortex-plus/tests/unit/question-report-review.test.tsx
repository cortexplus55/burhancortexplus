// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QuestionReportButton } from "@/components/learning/question-report-button";
import { QuestionVoidReview } from "@/components/admin/question-void-review";
import { POST } from "@/app/api/learning/question-report/route";
import { reviewQuestion } from "@/app/admin/question-review-actions";
import { reportRow } from "@/lib/admin/cockpit-math";
import { REPORT_CHECKING } from "@/lib/learning/question-report/copy";
import { fakeSupabase } from "./helpers/query-recorder";

const mock = vi.hoisted(() => ({ guard: vi.fn(), admin: vi.fn(), service: vi.fn(), check: vi.fn() }));
vi.mock("@/lib/api/guards", () => ({ withUser: mock.guard }));
vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: vi.fn() }));
vi.mock("@/lib/learning/question-report/check", () => ({ checkReportedQuestion: mock.check }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: mock.service }));
vi.mock("@/lib/auth/admin-actor", () => ({ requireAdminActor: mock.admin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const exam = "3d336cad-f9e3-443f-bf3e-a22d3ff13d40";
const q = "5eb4161f-93b3-43ba-9fa3-57225c49eeac";
const id = "a271b2ad-cac7-4418-a13d-1ee11f566529";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("öğrencinin bildirimi ile ikinci inceleme arasında puan, iptal ve ödül uygulanmaz", async () => {
  const db = fakeSupabase(c => {
    if (c.table === "practice_exams") return { data: { id: exam, user_id: "student" } };
    if (c.table === "practice_exam_questions") return { data: { id: q, question_type: "mcq", question_text: "Hangisi çifttir?",
      options: ["2","4","5"], correct_answer: "2", correct_answers: ["2"] } };
    if (c.table === "practice_exam_attempts") return { data: { id: "attempt", score: 50 } };
    if (c.table === "question_reports") return { data: { id } };
  });
  mock.guard.mockResolvedValue({ ok: true, ctx: { userId: "student", service: db.service } });
  mock.check.mockResolvedValue({ valid: true, action: "void", kind: "ambiguous", explanation: "İki ve dört." });
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => POST(new Request("http://localhost" + url, init)));
  const resolved = vi.fn();
  render(<QuestionReportButton source="mock" targetId={exam} questionRef={q} onResolved={resolved}/>);
  fireEvent.click(screen.getByRole("button", { name: /Soruda Hata Bildir/ }));
  fireEvent.click(screen.getByRole("radio", { name: "Cevap anahtarı hatalı" }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Bildir" })); });
  expect(screen.getByRole("status").textContent).toBe(REPORT_CHECKING);
  expect(resolved).toHaveBeenCalledWith({ ok: true, verdict: "pending", message: REPORT_CHECKING, rewarded: false });
  expect(db.calls.filter(c => c.op !== "select").map(c => c.table)).toEqual(["question_reports","question_reports"]);
  expect(db.rpcCalls).toEqual([]);
  const row = reportRow({ ...(db.calls.find(c=>c.op === "insert")!.payload as object), id, verdict:"pending", issue_kind:"uncertain" });
  expect(row?.independentReview).toBe(true);
  expect(row?.question?.correct).toEqual([]);
});

it("inceleyen oturum sunucudan gelir, kimlik veya ücret enjekte edilemez ve iptal onay ister", async () => {
  const reason = "İki ve dört çifttir, tek şık seçilemez.";
  const dto = { id, decision: "void", reason };
  mock.admin.mockResolvedValueOnce(null).mockResolvedValue("expert");
  expect((await reviewQuestion(dto)).ok).toBe(false);
  expect((await reviewQuestion({ ...dto, amount: 100, p_reviewer: "student" })).ok).toBe(false);
  expect(mock.service).not.toHaveBeenCalled();
  const db = fakeSupabase(c => c.table === "question_reports" ? { data: { user_id:"student", rewarded:true } } : { count:1 });
  const rpc = vi.fn(async () => ({data:"void"}));
  mock.service.mockReturnValue({ ...db.service, rpc });
  vi.stubGlobal("confirm", vi.fn().mockReturnValueOnce(false).mockReturnValue(true));
  render(<QuestionVoidReview reportId={id}/>);
  fireEvent.change(screen.getByRole("textbox"), { target:{ value:reason } });
  fireEvent.change(screen.getByRole("combobox"), { target:{ value:"void" } });
  const submit = async () => act(async () => { fireEvent.click(screen.getByRole("button", {name:"Kararı kaydet"})); });
  await submit();
  expect(rpc).not.toHaveBeenCalled();
  await submit();
  expect(rpc).toHaveBeenCalledExactlyOnceWith("review_question_void", {p_report:id,p_reviewer:"expert",p_decision:"void",p_reason:reason});
  expect(screen.getByRole("status").textContent).toContain("mutabakatı");
});
