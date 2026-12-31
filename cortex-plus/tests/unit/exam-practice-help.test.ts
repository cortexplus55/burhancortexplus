import { beforeEach, expect, it, vi } from "vitest";
import { POST as read } from "@/app/api/learning/exam/paper-read/route";
import { POST as check } from "@/app/api/learning/exam/practice-check/route";

const fakes = vi.hoisted(() => ({
  auth: vi.fn(), vision: vi.fn(), usage: vi.fn(), rpc: vi.fn(),
}));
vi.mock("@/lib/api/guards", () => ({
  withUser: fakes.auth, errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/lib/ai/openai-client", () => ({ openaiClient: () => ({ chat: { completions: { create: fakes.vision } } }) }));
vi.mock("@/lib/ai/model-router", () => ({ contentModel: () => "test" }));
vi.mock("@/lib/credits/service", () => ({ recordUsage: fakes.usage }));

const [examId, runnerId, lease, mcq, open] = [1, 2, 3, 4, 5].map(n => "00000000-0000-4000-8000-00000000000" + n);
const numeric = "00000000-0000-4000-8000-000000000006";
const shared = { examId, runnerId, lease, sequence: 2 };
const data = { ...shared, singleOpenId: open, questionIds: [mcq, open], photos: ["data:image/jpeg;base64,QQ=="] };
const request = (body: object) => new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) });
const practice = { code: "ok", duration_minutes: 0, frozen: false, deadlineAt: null };

let questions: Record<string, unknown>[];

beforeEach(() => {
  vi.clearAllMocks();
  const tables: Record<string, Record<string, unknown>[]> = {
    practice_exams: [{ id: examId, user_id: "owner" }],
    practice_exam_questions: [
      { exam_id: examId, id: mcq, question_type: "mcq", options: ["Kare", "Üçgen", "Daire", "Beşgen"],
        correct_answer: "Kare", correct_answers: ["Kare"], explanation: "Özel açıklama" },
      { exam_id: examId, id: open, question_type: "open", options: [], question_text: "Fotosentezde ışığın görevi nedir?",
        model_answer: "Işık enerji sağlar.", explanation: "Özel açıklama" },
    ],
  };
  questions = tables.practice_exam_questions;
  fakes.auth.mockResolvedValue({
    ok: true, ctx: { userId: "owner", service: {
      rpc: fakes.rpc,
      from(table: string) {
        let rows = tables[table];
        const query = {
          select: () => query,
          eq: (key: string, value: string) => { rows = rows.filter(row => row[key] === value); return query; },
          maybeSingle: async () => ({ data: rows[0] ?? null }), order: async () => ({ data: rows }),
        };
        return query;
      },
    } },
  });
  fakes.rpc.mockResolvedValue({ data: practice });
  fakes.usage.mockResolvedValue({});
  fakes.vision.mockResolvedValue({ choices: [{ message: {
    content: JSON.stringify({ answers: [{ n: 1, lines: ["a=2", "a²=4"] }] }),
  } }] });
});

it.each([["Kare", true], ["Üçgen", false]] as const)("K023 · %s seçiminde yalnız doğruluk döner", async (choice, correct) => {
  const response = await check(request({ ...shared, questionId: mcq, choice }));
  expect(await response.json()).toEqual({ correct });
  expect(fakes.rpc.mock.calls.map(([, args]) => args.p_action)).toEqual(["paper_check"]);
  expect(fakes.vision).not.toHaveBeenCalled();
});

it.each([{ duration_minutes: 20 }, { deadlineAt: "2026-10-12" }, { frozen: true }, { duration_minutes: null }])(
  "K023 · izin dışı provada istemci süreyi değiştirse bile yardım açılmaz %o", async state => {
    fakes.rpc.mockResolvedValue({ data: { ...practice, ...state } });
    expect((await check(request({ ...shared, questionId: mcq, choice: "Kare", untimed: true }))).status).toBe(403);
    expect((await read(request({ ...data, untimed: true }))).status).toBe(403);
    expect(fakes.vision).not.toHaveBeenCalled();
  });

it("K024 · açık yanıtı satırlarıyla önizler, bütün sınavı kilitlemez ve not vermez", async () => {
  const response = await read(request(data));
  expect(await response.json()).toEqual({ questionId: open, text: "a=2\na²=4" });
  expect(fakes.vision).toHaveBeenCalledOnce();
  expect(JSON.stringify(fakes.vision.mock.calls)).not.toContain("Kare");
  expect(fakes.usage).toHaveBeenCalledOnce();
  expect(fakes.rpc.mock.calls.map(([, args]) => args.p_action)).toEqual(["paper_check"]);
});

it("K024 · yanlış soru, sıra değişimi ve geçersiz cihaz modeli çalıştırmaz", async () => {
  expect((await read(request({ ...data, singleOpenId: mcq }))).status).toBe(400);
  expect((await read(request({ ...data, questionIds: [open, mcq] }))).status).toBe(409);
  expect((await check(request({ ...shared, questionId: open, choice: "Kare" }))).status).toBe(404);
  fakes.rpc.mockResolvedValue({ data: { code: "conflict" } });
  expect((await read(request(data))).status).toBe(409);
  expect((await check(request({ ...shared, questionId: mcq, choice: "Kare" }))).status).toBe(409);
  expect(fakes.vision).not.toHaveBeenCalled();
});

it("K023 · tüm kâğıtta okunan yanıt ise eskisi gibi teslim edilir", async () => {
  fakes.rpc.mockResolvedValue({ data: { ...practice, duration_minutes: 20 } });
  fakes.vision.mockResolvedValue({ choices: [{ message: { content:
    JSON.stringify({ answers: [{ n: 1, choices: ["A"] }, { n: 2, lines: ["Açıklama"] }] }),
  } }] });
  const response = await read(request({ ...data, singleOpenId: undefined }));
  expect(await response.json()).toMatchObject({ answers: { [mcq]: "Kare", [open]: "Açıklama" } });
  expect(fakes.rpc.mock.calls.map(([, args]) => args.p_action)).toEqual(["paper_check", "paper"]);
});

it.each([
  [open, "Bitki ışığı enerji kaynağı olarak kullanır.", "matches"],
  [open, "Işık enerji sağlar çünkü ışık şekere dönüşür.", "review"],
  [open, "Bilmiyorum", "review"],
  [numeric, "2,0", "matches"],
  [numeric, "3", "retry"],
  [numeric, "2 veya 7", "review"],
  [numeric, "2/3", "review"],
] as const)("K023 · öğretici yazılı kontrol anahtarsız ve puansız · %s %s", async (questionId, choice, feedback) => {
  if (questionId === numeric) questions.push({ exam_id: examId, id: numeric, question_type: "numeric", options: [],
    question_text: "İlk sayı kaçtır?", model_answer: "2", correct_answer: "2" });
  const response = await check(request({ ...shared, questionId, choice, written: true }));
  expect(await response.json()).toEqual({ feedback });
  expect(fakes.rpc.mock.calls.map(([, args]) => args.p_action)).toEqual(["paper_check"]);
  expect(fakes.vision).not.toHaveBeenCalled();
  expect(fakes.usage).not.toHaveBeenCalled();
});

it.each([{ duration_minutes: 30 }, { frozen: true }, { deadlineAt: "2027-01-02" }])(
  "K023 · yazılı yardım süreli veya kilitli sınavda kapalı %o", async state => {
    fakes.rpc.mockResolvedValue({ data: { ...practice, ...state } });
    expect((await check(request({ ...shared, questionId: open, choice: "enerji", written: true }))).status).toBe(403);
  });

it("K023 · çelişkili kayıtla sayısal cevabı doğrulamaz", async () => {
  questions.push({ exam_id: examId, id: numeric, question_type: "numeric", options: [],
    question_text: "İlk sayı kaçtır?", model_answer: "2", correct_answers: ["3"] });
  const response = await check(request({ ...shared, questionId: numeric, choice: "2", written: true }));
  expect(await response.json()).toEqual({ feedback: "review" });
});
