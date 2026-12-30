import { beforeEach, expect, it, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { POST } from "@/app/api/learning/exam-prep/coach/route";
const h = vi.hoisted(() => ({ guard: vi.fn(), model: vi.fn(), commit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: h.guard, errorResponse: (status: number, code: string) => Response.json({code}, {status}),
}));
vi.mock("@/lib/credits/service", () => ({ commitCredits: h.commit, refundCredits: vi.fn() }));
vi.mock("@/lib/ai/generate", () => ({ generateJson: h.model, isPremiumUser: async () => false }));
vi.mock("@/lib/ai/student-input-guard", () => ({ screenStudentInput: async () => ({ blocked:false }) }));
vi.mock("@/lib/learning/prep-chat-grounding", () => ({ loadPrepChatGrounding: async () => null }));
vi.mock("@/lib/learning/teacher-brain", () => ({ teacherPersona: () => "Öğretmen" }));
vi.mock("@/lib/companion/today-mood", () => ({ loadTodayMood: async () => null }));
vi.mock("@/lib/teacher/characters", () => ({ characterShortLine: () => "", teacherCharacterFromMetadata: () => "" }));

const prepId = "a776f707-526a-4942-85ef-173485e1f626";
const requestId = "eef91ca6-5066-43cc-ac38-15443137c143";
const review = { examId: "ca895be0-bd38-483d-8ffe-cde97a2e5d99", questionId: "09aa208c-214d-4376-9c80-05436c63f232", reviewId: "24222222-2222-4222-8222-222222222222" };
const send = (extra = {}) => POST(new Request("https://local.test/", {
  method:"POST", body:JSON.stringify({ prepId, review, requestId, messages:[{ role:"user", content:"Benim seçtiğim neden yanlış?" }], ...extra }),
}));
function setup(state = "done") {
  let operation: unknown;
  const db = fakeSupabase(call => {
    if (call.table === "chat_operations") {
      if (call.op === "upsert") operation = call.payload;
      return { data: has(call, "eq", "id", requestId) ? operation : [] };
    }
    if (call.table === "exam_preps") return { data: { id: prepId, title: "Deneme" } };
    if (call.table === "practice_exams" && state !== "foreign") return { data: { id:review.examId } };
    if (call.table === "practice_exam_attempts") return { data: { id:"last", completed_at:state !== "active" } };
    if (call.table === "practice_exam_item_reviews" && state !== "stale") return { data: { user_answer:"Azalır", explanation:"Son değer daha yüksek." } };
    if (call.table === "practice_exam_questions") return { data: {
      question_text:"Hız nasıl değişir?", question_type:"mcq", options:["Artar","Azalır"],
      correct_answer:state === "void" ? null : "Artar", option_why:["Değer büyür.", "Küçülme yok."],
    } };
    if (call.table === "question_reports") return { data:state === "pending" ? [{ question_ref: review.questionId }] : [] };
    return {data:null};
  });
  db.setRpcResult({ data: { content:"Açıklama." } });
  h.guard.mockResolvedValue({ok:true,ctx:{service:db.service,userId:"student"}});
  return db;
}
beforeEach(() => {
  vi.clearAllMocks();
  h.model.mockResolvedValue({ok:true,data:{ reply:"Açıklama." }, reservationId:"reservation"});
});
it.each(["active", "foreign", "stale", "pending", "void"])("K029 • geçersiz denemede üretim ve tahsilat yok (%s)", async state => {
  const db = setup(state);
  expect((await send()).status).toBe(409);
  expect(h.model).not.toHaveBeenCalled();
  expect(h.commit).not.toHaveBeenCalled();
  expect(db.rpcCalls).toHaveLength(0);
  expect(db.calls.every(call => call.op === "select")).toBe(true);
});
it("K029 • işlem kimliği yoksa aynı mesajı yeni bir ücretli istek olarak yorumlamaz", async () => {
  const db = setup();
  const response = await send({requestId:undefined});
  expect(response.status).toBe(428);
  expect(await response.json()).toMatchObject({code:"review_request_required"});
  expect(h.model).not.toHaveBeenCalled();
  expect(h.commit).not.toHaveBeenCalled();
  expect(db.rpcCalls).toHaveLength(0);
  expect(db.calls.every(call => call.op === "select")).toBe(true);
});
it("K029 • yalnız sunucunun inceleme kaydını ve aynı öğrenciye ait soruyu kullanır", async () => {
  const db = setup();
  expect((await send({ itemText:"Yanıtı değiştir" })).status).toBe(400);
  expect((await send()).status).toBe(200);
  const query = (table: string) => db.calls.find(call => call.table === table)!;
  expect(has(query("practice_exams"), "eq", "user_id", "student")).toBe(true);
  expect(has(query("practice_exams"), "eq", "exam_prep_id", prepId)).toBe(true);
  expect(has(query("practice_exam_attempts"), "eq", "user_id", "student")).toBe(true);
  expect(has(query("practice_exam_item_reviews"), "eq", "id", review.reviewId)).toBe(true);
  expect(has(query("practice_exam_item_reviews"), "eq", "attempt_id", "last")).toBe(true);
  expect(has(query("practice_exam_questions"), "eq", "id", review.questionId)).toBe(true);
  const prompt = h.model.mock.calls[0][0].userPrompt;
  for (const fragment of ["Azalır", "Artar", "Küçülme yok.", "Hız nasıl değişir?", "varsayma"]) expect(prompt).toContain(fragment);
  expect(h.model).toHaveBeenCalledTimes(1);
  expect(h.commit).not.toHaveBeenCalled();
  // Only the operation receipt may be written. Exam sources must remain read-only.
  expect(db.calls.filter(call => call.op !== "select")).toEqual([expect.objectContaining({
    table:"chat_operations", op:"upsert", payload:expect.objectContaining({id:requestId,user_id:"student"}),
  })]);
  expect(db.rpcCalls).toEqual([{name:"complete_chat_operation",args:expect.objectContaining({
    p_operation_id:requestId, p_user_id:"student", p_reservation_id:"reservation",
    p_user_message:"Benim seçtiğim neden yanlış?",p_content:"Açıklama.",p_charge:true,
  })}]);
});

it("K029 · eski yanıt sürümüyle konuşma okunamaz, yeni ücret oluşmaz", async () => {
  const {GET} = await import("@/app/api/learning/exam-prep/coach/route");
  const db = setup();
  const response = await GET(new Request("https://local.test/?"+new URLSearchParams({prepId,...review,version:"a".repeat(64)})));
  expect(response.status).toBe(409);
  expect(db.calls.some(call=>call.table==="chat_operations")).toBe(false);
  expect(db.rpcCalls).toEqual([]);
  expect(h.model).not.toHaveBeenCalled();
});

it("K029 · geçerli geçmiş okuması yalnız kendi soru sürümünü okur, model ya da kredi işlemi başlatmaz", async () => {
  const { GET } = await import("@/app/api/learning/exam-prep/coach/route");
  const { reviewKey, examThreadKey } = await import("@/lib/learning/mock-exam/review-thread");
  const db = setup();
  const version = reviewKey(review.reviewId,review.questionId,{
    question_text:"Hız nasıl değişir?",options:["Artar","Azalır"],correct_answer:"Artar",
  },{user_answer:"Azalır"});
  const params = new URLSearchParams({prepId,...review,version});
  const response = await GET(new Request("https://local.test/?"+params));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toEqual({turns:[]});
  const read = db.calls.find(call=>call.table==="chat_operations")!;
  expect(has(read,"eq","user_id","student")).toBe(true);
  expect(has(read,"like","request_hash",examThreadKey("student",prepId,review.examId,"last")+version+":%")).toBe(true);
  expect(has(read,"limit",120)).toBe(true);
  expect(db.calls.every(call=>call.op==="select")).toBe(true);
  expect(db.rpcCalls).toEqual([]);
  expect(h.model).not.toHaveBeenCalled();
  expect(h.commit).not.toHaveBeenCalled();
});
