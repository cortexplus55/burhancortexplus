import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/learning/exam-prep/review/uncertain/route";
import { confidenceSource, differentPoolReview } from "@/lib/learning/uncertain-review";
import { sealReviewItem, type ReviewItemRow } from "@/lib/learning/review-items";
import { fakeSupabase, has } from "./helpers/query-recorder";

const guard = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: guard, errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));
vi.mock("@/lib/admin/feature-flags", () => ({ SPACED_REVIEW_FLAG: "review", isFeatureEnabled: () => true }));
vi.mock("@/lib/content-pool/serve", () => ({
  poolSliceForTopic: (prefs: unknown) => prefs === "test" ? { units: [{ unitId: "math" }] } : null,
  sliceOutcomeIds: () => new Set(["prime"]),
}));

it("K030 · aynı sınavdaki ikinci kökü, önceden çözülmüş ve denetimsiz örnekleri yeniden sormaz", async () => {
  const stem = "Aşağıdaki doğal sayılardan hangisi bir asal sayıdır?";
  const item = { stem, unit_id: "math", outcome_id: "prime", choices: ["2","9","4","6","8"],
    answer: 0, explanation:"2 sayısının tam olarak iki pozitif böleni vardır.", qa: { verified_by: "test" } };
  const db = fakeSupabase(call => {
    if (call.table === "item_bank") return { data: [
      { ...item, id: "seen" }, { ...item, id: "noqa", qa: null },
      { ...item, id: "old", stem: "Hangisi asal sayıdır?" }, { ...item, id: "new" },
    ] };
    return { data: [{ item_id: "seen" }] };
  });
  const service = db.service as unknown as Parameters<typeof differentPoolReview>[0];
  const actual = await differentPoolReview(service, "student", "test", "Asal sayılar",
    ["Bir sayıyı tanımla.", "HANGİSİ ASAL SAYIDIR!"]);
  expect(actual).toMatchObject({ mode: "choice", prompt: stem, correct: ["2"] });
  expect(has(db.calls[0], "eq", "status", "verified")).toBe(true);
  expect(has(db.calls[1], "eq", "user_id", "student")).toBe(true);
  expect(await differentPoolReview(service, "student", "test", "Asal sayılar", [stem, "Hangisi asal sayıdır?"])).toBeNull();
});

const check = {
  type: "mcq", prompt: "İlk iki yılda beyin büyümesine en çok hangi ölçüm ipucu verir?",
  options: ["Boy", "Kilo", "Baş çevresi", "Göğüs çevresi"], answerIndex: 2,
  explanation: "Baş çevresi beyin büyümesini yansıtır.",
  review: {
    prompt: "Bir bebekte beyin büyümesini izlemek için hangi ölçüme bakılır?",
    options: ["Kilo", "Baş çevresi", "Boy", "Göğüs çevresi"], answerIndex: 1,
    explanation: "Baş çevresi ilk iki yılda beyin büyümesini yansıtır; kilo akut, boy kronik süreci gösterir.",
  },
};
const payload = (review: unknown = check.review, blocks: unknown[] = []) => ({
  type: "lesson", lesson: { format: 3, title: "Büyüme değerlendirmesi", screens: [
    { heading: "Baş çevresi", blocks: [
      { type: "text", text: "Baş çevresi ilk iki yılda beyin büyümesini yansıtır." },
      ...blocks, { type: "check", check: { ...check, review } },
    ] },
  ] },
});
const prepId = "a776f707-526a-4942-85ef-173485e1f626";
const attemptId = "ca895be0-bd38-483d-8ffe-cde97a2e5d99";
const answers = { lessonAnswers: { 0: { pick: 2 } } };
const send = (extra: object = {}) => POST(new Request("https://localhost/api/learning/exam-prep/review/uncertain", {
  method: "POST", body: JSON.stringify({ prepId, attemptId, sectionIndex: 0, ...extra }),
}));

function setup(owned = true, data = payload()) {
  const db = fakeSupabase(c => {
    if (c.table === "exam_preps") return { data: { id: prepId, exam_date: null } };
    if (c.table === "exam_prep_node_attempts" && owned) return { data: { node_id: "lesson", payload: data, answers } };
    if (c.table === "exam_prep_nodes") return { data: { session_meta: { topicTitle: "Baş çevresi" } } };
    return { data: null };
  });
  guard.mockResolvedValue({ ok: true, ctx: { service: db.service, userId: "student" } });
  return db;
}
afterEach(() => { vi.useRealTimers(); });

it("doğru fakat tereddütlü cevap için yalnız ertesi gün farklı bir soru ayırır, puan ve krediye dokunmaz", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-20T22:30:00Z"));
  const db = setup();
  const response = await send();
  expect(await response.json()).toEqual({ ok: true });
  const writes = db.calls.filter(c => c.op !== "select");
  expect(writes).toHaveLength(1);
  const ref = "uncertain:" + attemptId + ":0";
  expect(writes[0]).toMatchObject({
    table: "exam_prep_review_items", op: "upsert", payload: {
      user_id: "student", exam_prep_id: prepId, attempt_id: attemptId, source_ref: ref, prompt_key: ref,
      due_on: "2026-10-22", reason: "exam_point", interval_step: 0,
      item: { mode: "choice", correct: ["Baş çevresi"], multi: false, prompt: check.review.prompt },
    },
  });
  expect(db.rpcCalls).toHaveLength(0);
  const sealed = sealReviewItem({ ...(writes[0].payload as ReviewItemRow), id: "r", ask_count: 0 });
  expect(sealed).toMatchObject({ reasonLabel: "Doğru, tekrar gerekli", prompt: check.review.prompt });
  expect(sealed).not.toHaveProperty("correct");
  expect(sealed).not.toHaveProperty("explanation");
});

it("yalnız öğrenciye ve hazırlığa ait tamamlanmış dersi kullanır", async () => {
  const db = setup(false);
  expect((await send()).status).toBe(404);
  const attempt = db.calls.find(c => c.table === "exam_prep_node_attempts")!;
  for (const [key, value] of Object.entries({ id: attemptId, status: "completed", exam_prep_id: prepId, user_id: "student" })) {
    expect(has(attempt, "eq", key, value)).toBe(true);
  }
  expect(has(db.calls.find(c => c.table === "exam_preps")!, "eq", "user_id", "student")).toBe(true);
  expect((await send({ correct: true, item: check })).status).toBe(400);
  expect(db.calls.filter(c => c.op !== "select")).toHaveLength(0);
});

it("yanlış, boş veya hiç sorulmamış adımı kabul etmez, aynı soruyu başka örnek diye sunmaz", async () => {
  expect(confidenceSource(payload(), { lessonAnswers: { 0: { pick: 0 } } }, 0)).toBeNull();
  expect(confidenceSource(payload(), {}, 0)).toBeNull();
  expect(confidenceSource(payload(), answers, 1)).toBeNull();
  const db = setup(true, payload({ ...check.review, prompt: check.prompt }));
  expect((await send()).status).toBe(409);
  expect(db.calls.filter(c => c.op !== "select")).toHaveLength(0);
});

it("geçerli ikinci soru yoksa yalnız aynı ekrandaki ayrı çözümü hatırlama kartı olarak kullanabilir", () => {
  const example = { prompt: "Bir bebeğin hangi ölçüsü alınmıştır?", solution: "Baş çevresi ölçümü yapılmıştır." };
  expect(confidenceSource(payload(null, [{ type: "example", example }]), answers, 0)?.recall)
    .toMatchObject({ mode: "recall", front: example.prompt, back: example.solution });
});
