import { expect, it, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { scheduleReviewsAfterComplete } from "@/lib/learning/review-items-store";
import { gradeLessonSectionCheck, scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import { lessonV3Schema, v3ToV2 } from "@/lib/learning/lesson-v3";
import { repairExamples } from "@/lib/learning/lesson-repair";
import { sealReviewItem, type ReviewItemRow } from "@/lib/learning/review-items";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/feature-flags", () => ({ SPACED_REVIEW_FLAG:"review", isFeatureEnabled: () => true }));
vi.mock("@/lib/content-pool/serve", () => ({
  poolSliceForTopic: (_: unknown, title: string) => title === "Asal sayılar" ? {units:[{unitId:"math"}]} : null,
  sliceOutcomeIds: () => new Set(["prime"]),
}));

const prompt = "Bu sayılardan hangisi asal sayıdır?";
const check = { type:"mcq", prompt, options:["1","3","9","12"], answerIndex:1,
  optionWhy:["Bir sayısının tek böleni vardır.", "Üçün iki böleni var.", "Dokuz, üçe kalansız bölünür.", "On iki çift sayıdır."],
  explanation:"Üçün yalnız iki pozitif böleni vardır.",
};
const worked = [
  { prompt:"Altı neden asal olamaz?", solution:"Altı, üçe kalansız bölünür." },
  { prompt:"Bir sayısı asal mıdır?", solution:"Bir sayısının yalnızca tek pozitif böleni vardır." },
];
const lesson = lessonV3Schema.parse({ format:3, title:"Asal sayılar", screens:[
  ...worked.map(example => ({heading:"Asal sayılar", blocks:[{type:"example", example}]})),
  { heading:"Asal sayılar", blocks:[{ type:"check", check }] },
]});
const graded = v3ToV2(lesson);
const newQuestion = "Aşağıdaki doğal sayılardan hangisi bir asal sayıdır?";
const verified = { id:"new", stem:newQuestion, unit_id:"math", outcome_id:"prime", choices:["2","9","4","6","8"],
  answer:0, explanation:"2 sayısının tam olarak iki pozitif böleni vardır.", qa:{verified_by:"test"} };
function dbForReview(available = true) {
  return fakeSupabase(call => {
    if (call.table === "exam_preps") return { data:{ exam_date:null, learning_preferences:{} } };
    if (call.table === "item_bank") return { data:available ? [verified] : [] };
    return {data:[]};
  });
}
function submit(db: ReturnType<typeof dbForReview>, pick: number, retry?: number) {
  return scheduleReviewsAfterComplete(db.service as unknown as Parameters<typeof scheduleReviewsAfterComplete>[0], {
    userId:"student", prepId:"prep", nodeId:"node", attemptId:"attempt", kind:"lesson", topicId:"topic",
    payload:{ type:"lesson",lesson }, answers:{ lessonAnswers:{2:{pick}}, retryAnswers:retry == null ? {} : {2:{pick:retry}} },
    topicLabel:"Asal sayılar", oralReport:null, now:new Date("2026-12-28T12:00:00Z"),
  });
}

it("K014 • öğrencinin seçtiği şıkkın gerekçesine uygun, aynı kavramdaki farklı örneği gösterir", () => {
  for (const [pick, example] of [[0, worked[1]], [2, worked[0]]] as const) {
    const grade = gradeLessonSectionCheck(graded, 2, {pick}, "primary", "tr")!;
    expect(grade.correct).toBe(false);
    expect(grade.retryCheck).not.toHaveProperty("answerIndex");
    const examples = repairExamples(lesson, 2, [prompt,grade.retryCheck!.prompt], grade, pick);
    expect(examples[0]).toMatchObject(example);
  }
  expect(repairExamples(lesson, 2, [], {correct:false, unmeasured:true})).toEqual([]);
});

it("K014 • iki yanlış sonrasında ilk puan korunur, yarına çözümü gizli doğrulanmış farklı soru ayrılır", async () => {
  const first = gradeLessonSectionCheck(graded, 2, { pick:0 }, "primary", "tr")!;
  const retry = first.retryCheck!.options!.findIndex(q => q === "1");
  expect(gradeLessonSectionCheck(graded, 2, { pick:retry }, "retry", "tr")).toMatchObject({ correct:false });
  expect(scoreLessonFromAnswers(graded, {lessonAnswers:{2:{pick:0}},retryAnswers:{2:{pick:retry}}})).toMatchObject({ score:0,total:1 });
  const db = dbForReview();
  expect(await submit(db, 0, retry)).toBe(1);
  expect(has(db.calls.find(call => call.table === "item_bank")!, "eq", "status", "verified")).toBe(true);
  const queue = db.calls.filter(call => call.op === "upsert");
  expect(queue).toHaveLength(1);
  const [item] = queue[0].payload as ReviewItemRow[];
  expect(item).toMatchObject({ source_ref:"attempt:lesson_check:2", reason:"miss", due_on:"2026-12-29", item:{prompt:newQuestion} });
  const served = sealReviewItem({...item,id:"queued",ask_count:0});
  expect(served).toMatchObject({prompt:newQuestion});
  expect(served).not.toHaveProperty("correct");
  expect(served).not.toHaveProperty("explanation");
});

it("K014 • atlama, ölçülemeyen yanıt ve doğru tekrar ikinci hata değildir", async () => {
  const first = gradeLessonSectionCheck(graded, 2, { pick:0 }, "primary", "tr")!;
  for (const retry of [undefined, 99, first.retryCheck!.options!.indexOf("3")]) {
    const db = dbForReview();
    expect(await submit(db, 0, retry)).toBe(1);
    expect(db.calls.some(call => call.table === "item_bank")).toBe(false);
  }
});

it("K014 • havuz yoksa iki denemeden ve gösterilen açıklamadan farklı kaynak örneğini saklar", async () => {
  const db = dbForReview(false);
  const first = gradeLessonSectionCheck(graded, 2, { pick:0 }, "primary", "tr")!;
  await submit(db, 0, first.retryCheck!.options!.indexOf("1"));
  const [item] = db.calls.find(call => call.op === "upsert")!.payload as ReviewItemRow[];
  expect(item.item).toMatchObject({ mode:"recall", front:worked[0].prompt, back:worked[0].solution });
});
