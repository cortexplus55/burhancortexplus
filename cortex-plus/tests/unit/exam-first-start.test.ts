import { beforeEach, expect, it, vi } from "vitest";
import { POST as start } from "@/app/api/learning/exam/session/route";
import { POST as grade } from "@/app/api/learning/exam/grade/route";
import { POST as paper } from "@/app/api/learning/exam/paper-read/route";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/guards", () => ({
  withUser: auth, errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));

const examId = "00000000-0000-4000-8000-000000000001";
const runnerId = "00000000-0000-4000-8000-000000000002";
const open = () => start(new Request("http://localhost/api/learning/exam/session?action=start", {
  method: "POST", body: JSON.stringify({ examId, runnerId, questionCount: 18, started_at: "client" }),
}));
const question = () => ({ exam_id: examId, question_type: "mcq", options: ["2:3", "3:2", "1:3", "3:1"],
  correct_answer: "2:3" as string | null, correct_answers: ["2:3"] as string[] | null });
function setup(owner = "user", cancelled = false) {
  const exam = { user_id: owner, id: examId, started_at: null as string | null, blueprint: { questionCount: 20 } };
  const questions = Array.from({ length: 20 }, question);
  const rpc = vi.fn(async () => cancelled ? { data: null, error: { code: "P0420" } } : ({ data: { code: "ok", lease: runnerId, duration_minutes: 30,
    deadlineAt: new Date(Date.now() + 1800000).toISOString() } }));
  auth.mockResolvedValue({ok:true,ctx:{ userId:"user", service:{ rpc,
    from(table: string) {
      let rows: Record<string, unknown>[] = table === "practice_exams" ? [exam] : questions;
      const query = { select: () => query,
        eq: (key: string, value: unknown) => { rows = rows.filter(row => row[key] === value); return query; },
        maybeSingle: () => ({ data: rows[0] ?? null }),
        then: (resolve: (v: unknown) => void) => resolve({ data: rows }),
      };
      return query;
    },
  }}});
  return { exam, questions, rpc };
}
beforeEach(() => vi.clearAllMocks());

it("K042 · 18/20 geçerliyken saat başlamaz, yalnız iki doğrulanmış değişimden sonra açılır", async () => {
  const { questions, rpc } = setup();
  questions[1].correct_answers = ["2:3","3:2"];
  questions[7].correct_answer = questions[7].correct_answers = null;
  expect((await open()).status).toBe(409);
  questions.splice(7, 1);
  questions.splice(1, 1);
  expect((await open()).status).toBe(409);
  questions.push(question());
  expect((await open()).status).toBe(409);
  expect(rpc).not.toHaveBeenCalled();
  questions.push(question());
  expect((await open()).status).toBe(200);
  expect(rpc).toHaveBeenCalledOnce();
});

it("K044 · başlamış provada iptal edilen soru kaldığı yerden dönmeyi engellemez", async () => {
  const { exam, questions, rpc } = setup();
  exam.started_at = "2026-12-01T02:00:00Z";
  questions[1].correct_answers = questions[1].correct_answer = null;
  expect((await open()).status).toBe(200);
  expect(rpc).toHaveBeenCalledOnce();
});

it("K042 · başka öğrencinin sınavı için başlatma yapılmaz", async () => {
  const { rpc } = setup("other");
  expect((await open()).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});

it("K042 · son kontrolden sonra iptal ilk oturumu açmaz", async () => {
  const { rpc } = setup("user", true);
  const response = await open();
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "incomplete", error: expect.stringContaining("Süre başlamadı") });
  expect(rpc).toHaveBeenCalledOnce();
});

it.each([
  ["session?action=start", start, {}],
  ["session?action=save", start, { answers: {}, cursorIndex: 1 }],
  ["grade", grade, { answers: {}, elapsedSeconds: 19 }],
  ["paper-read", paper, { photos: ["data:image/png;base64,AAAA"] }],
] as const)("K097 · eski ekranın %s isteği yazmadan aynı tarayıcıya yönlendirir", async (path, route, fields) => {
  const { rpc } = setup();
  const response = await route(new Request("http://localhost/api/learning/exam/" + path, {
    method: "POST", body: JSON.stringify({ examId, ...fields }),
  }));
  expect(response.status).toBe(409);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toMatchObject({
    ok: false, code: "exam_update_required", error: expect.stringMatching(/aynı tarayıcıda.*yenile/i),
  });
  expect(rpc).not.toHaveBeenCalled();
});

it("K097 · hatalı yeni istek eski sürüm olarak yorumlanmaz", async () => {
  const { rpc } = setup();
  const response = await start(new Request("http://localhost/api/learning/exam/session?action=save", {
    method: "POST", body: JSON.stringify({ examId, runnerId, answers: {} }),
  }));
  expect(response.status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
