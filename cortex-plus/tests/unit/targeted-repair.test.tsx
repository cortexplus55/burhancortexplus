// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PrepReviewSession } from "@/components/parity/prep-review-session";
import { answerReviewItem, loadDueReviewItems, loadTargetedReviewItems, loadWaitReviewItems,
  scheduleReviewsAfterComplete } from "@/lib/learning/review-items-store";
import { makeFakeDb } from "./helpers/fake-supabase";
import { POST as markUncertain } from "@/app/api/learning/exam-prep/review/uncertain/route";

const env = vi.hoisted(() => ({ adaptive: true, guard: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/admin/feature-flags", () => ({
  SPACED_REVIEW_FLAG: "spaced", ADAPTIVE_LEARNING_FLAG: "adaptive",
  isFeatureEnabled: async (_: unknown, key: string) => key === "spaced" || env.adaptive,
}));
vi.mock("@/lib/api/guards", () => ({
  withUser: env.guard, errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); env.adaptive = true; });

const prepId = "63c69247-638f-4072-9d14-8469d661cc25";
const attemptId = "20d91005-6b6c-4d45-941f-4f31fc2de213";
const nodeId = "f7ee8c17-68e8-4e78-b060-85f944b68f41";
const userId = "student";
const now = new Date("2026-12-28T20:59:00Z");
const tomorrow = new Date("2026-12-28T21:01:00Z");
const context = { prepId, userId, now, examDate: null };
const topicLabel = "Asal sayılar";
const example = { prompt: "Altı neden asal değildir?", solution: "Altı, üçe kalansız bölünür." };
const first = { type:"mcq", prompt:"Bu sayılardan hangisi asal sayıdır?", options:["1","3","9","12"],
  answerIndex:1, explanation:"Üçün yalnız iki pozitif böleni vardır.",
  review: { prompt:"Bir doğal sayının asal olmasına hangi sayı örnek olur?",
    options:["4","6","3","8"], answerIndex:2, explanation:"Üç yalnız bire ve kendisine kalansız bölünebilir." } };
const second = { type:"mcq", prompt:"Hangi sayı bir çift asal sayıdır?", options:["2","6","9","12"],
  answerIndex:0, explanation:"İki sayısı, en küçük ve tek çift asal sayıdır." };
const payload = { type:"lesson", lesson:{ format:3, title:topicLabel, screens:[
  { heading:topicLabel, blocks:[{ type:"example", example }] },
  ...[first, second].map(check => ({ heading:topicLabel, blocks:[{type:"check", check}] })),
] } };
const target = { ...context, topicLabels:[topicLabel], repair:{examDate:null} };
async function setup(uncertain = false) {
  const answers = { lessonAnswers: { 1: {pick:uncertain ? 1 : 0}, 2: {pick:1} } };
  const data = makeFakeDb({
    exam_preps:[{ id:prepId, user_id:userId, exam_date:null }],
    exam_prep_nodes:[{ id:nodeId, exam_prep_id:prepId, status:"done", kind:"lesson", session_meta:{ topicTitle:topicLabel } }],
    exam_prep_node_attempts:[{ id:attemptId, user_id:userId, exam_prep_id:prepId, node_id:nodeId,
      payload, answers, status:"completed", score:uncertain ? 1 : 0 }],
    exam_prep_review_items:[], credit_reservations:[], wallets:[{ user_id:userId, credits:12 }],
  });
  if (uncertain) {
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(now);
    env.guard.mockResolvedValue({ok:true, ctx:{service:data.client,userId}});
    expect((await markUncertain(new Request("https://localhost/review/uncertain", {
      method:"POST", body:JSON.stringify({prepId, attemptId, sectionIndex:1}),
    }))).status).toBe(200);
    vi.useRealTimers();
  } else {
    expect(await scheduleReviewsAfterComplete(data.client, {
      ...context, nodeId, attemptId, kind:"lesson", topicId:null, payload, answers, topicLabel, oralReport:null,
    })).toBe(2);
  }
  // Tablo varsayılanlarını bellek içi PostgREST istemcisi kendiliğinden uygulamaz.
  for (const row of data.db.tables.exam_prep_review_items) {
    Object.assign(row, { status:"active", ask_count:0, lapse_count:0, correct_count:0 });
  }
  return data;
}

it.each([
  ["ilerle", true, true, /Kontrolü tamamladın/],
  ["yarın", false, true, /Zorlandığın soru yarınki tekrarında/],
  ["temel", false, false, /Önce kayıtlı dersindeki temel anlatıma/],
] as const)("K017 · ücretsiz örnek ve iki kontrol sonucunda %s", async (path, a, b, decision) => {
  const {client,db,reservations} = await setup();
  const round = await loadTargetedReviewItems(client,target);
  expect(round.repair).toMatchObject({ count:2, example });
  expect(JSON.stringify(round)).not.toContain(first.review.explanation);
  vi.stubGlobal("fetch", vi.fn(async (url:string, init: RequestInit) => {
    expect(url).toBe("/api/learning/exam-prep/review");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ prepId, practice:true });
    const outcome = await answerReviewItem(client,{...context, itemId:body.itemId, answer:{pick:body.pick}, practice:body.practice});
    expect(outcome).toMatchObject({ practiced:true, dueOn:"2026-12-29" });
    return Response.json({ok:true,...outcome});
  }));
  render(<PrepReviewSession prepId={prepId} prepTitle={topicLabel} practice {...round} />);
  expect(screen.getByText(/2 dakikalık ücretsiz tur/)).toBeTruthy();
  expect(screen.getByText(example.solution)).toBeTruthy();
  for (const [i, correct] of [a,b].entries()) {
    const item = round.items[i];
    if (item.mode !== "choice") throw Error("choice");
    const solution = item.prompt === second.prompt ? "2" : "3";
    const pick = correct ? solution : item.options.find(option => option !== solution)!;
    fireEvent.click(screen.getByRole("radio",{name:pick}));
    fireEvent.click(screen.getByRole("button",{name:"Kontrol et"}));
    if (i === 0) fireEvent.click(await screen.findByRole("button",{name:/Sıradaki/}));
  }
  expect(await screen.findByText(decision)).toBeTruthy();
  const back = screen.queryByRole("link",{name:/Temele dön/});
  if (path === "temel") expect(back?.getAttribute("href")).toBe("/deneme-sinavlari/"+prepId+"/dugum/"+nodeId+"?incele=1&set="+attemptId);
  else expect(back).toBeNull();
  if (path === "yarın") expect((await loadDueReviewItems(client,{...context,now:tomorrow})).items.map(i=>i.id)).toContain(round.items[0].id);
  expect(db.tables.wallets[0].credits).toBe(12);
  expect(reservations()).toHaveLength(0);
  expect(db.tables.exam_prep_node_attempts[0].score).toBe(0);
});

it("K017 · kapalı uyarlama, bitmemiş ders ve başka öğrencide temele dönüş açılmaz",async()=>{
  const {client,db} = await setup();
  env.adaptive = false;
  const plain = await loadTargetedReviewItems(client,target);
  expect(plain.repair).toBeUndefined();
  expect(plain.items).toHaveLength(2);
  env.adaptive = true;
  db.tables.exam_prep_node_attempts[0].status = "started";
  expect((await loadTargetedReviewItems(client,target)).repair).toBeUndefined();
  db.tables.exam_prep_node_attempts[0].status = "completed";
  db.tables.exam_prep_node_attempts[0].user_id = "other";
  expect((await loadTargetedReviewItems(client,target)).repair).toBeUndefined();
});

it("4.8 · doğru ama emin değilim kaydı beklerken açılmaz, İstanbul'da ertesi gün farklı soru teslim edilir",async()=>{
  const {client,db,reservations} = await setup(true);
  expect((await loadTargetedReviewItems(client,target)).items).toHaveLength(0);
  expect(await loadWaitReviewItems(client,context)).toHaveLength(0);
  const itemId = db.tables.exam_prep_review_items[0].id;
  const answer = { pick:"3" };
  expect(await answerReviewItem(client,{...context,itemId,answer,practice:true})).toEqual({error:"not_due"});
  const {items} = await loadDueReviewItems(client,{...context,now:tomorrow});
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({id:itemId,prompt:first.review.prompt});
  expect(items[0]).not.toHaveProperty("correct");
  const grade = await answerReviewItem(client,{...context,now:tomorrow,itemId,answer});
  expect(grade).toMatchObject({correct:true,explanation:first.review.explanation});
  const replay = await answerReviewItem(client,{...context,now:tomorrow,itemId,answer:{pick:"8"}});
  expect(replay).toMatchObject({correct:true,explanation:first.review.explanation});
  expect(db.tables.exam_prep_review_answers).toHaveLength(1);
  expect(db.tables.exam_prep_node_attempts[0].score).toBe(1);
  expect(reservations()).toHaveLength(0);
});

it("4.8 · kararsız doğru için ertesi gün yeni soru gelir, gerekçe yanıt verildikten sonra açılır", async () => {
  const { client, db, reservations } = await setup(true);
  const day = { ...context, now: tomorrow };
  const round = await loadDueReviewItems(client, day);
  expect(round.total).toBe(1);
  render(<PrepReviewSession prepId={prepId} prepTitle={topicLabel} {...round} />);
  expect(screen.getByText("Doğru, tekrar gerekli")).toBeTruthy();
  expect(screen.getByText(first.review.prompt)).toBeTruthy();
  expect(screen.queryByText(first.prompt)).toBeNull();
  expect(screen.queryByText(first.review.explanation)).toBeNull();
  const answer = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe("/api/learning/exam-prep/review");
    const body = JSON.parse(String(init.body));
    return Response.json(await answerReviewItem(client, { ...day, itemId: body.itemId, answer: { pick: body.pick } }));
  });
  vi.stubGlobal("fetch", answer);
  fireEvent.click(screen.getByRole("radio", { name: "3" }));
  fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
  await screen.findByText(first.review.explanation);
  fireEvent.click(screen.getByRole("button", { name: /Bitir/ }));
  expect(screen.getByText(/1 sorudan 1 doğru/)).toBeTruthy();
  expect((await loadDueReviewItems(client, day)).total).toBe(0);
  expect(answer).toHaveBeenCalledTimes(1);
  expect(db.tables.exam_prep_node_attempts[0].score).toBe(1);
  expect(reservations()).toHaveLength(0);
});

it("K017 · derste gösterilmeyen çözüm aynı kavram ve sayfadaysa ilk turda önce o açılır", async () => {
  const { client, db, reservations } = await setup();
  const source = { file: "Konu.pdf", page: 2 };
  const extra = {
    concept: topicLabel, ...source, prompt: "On beşin bölenleri hangileridir?",
    solution: "Bir ve kendisi dışında üçe ve beşe bölündüğü için asal değildir.",
  };
  function lessonWith(saved: typeof extra) {
    db.tables.exam_prep_node_attempts[0].payload = {
      type: "lesson", lesson: { format: 3, title: topicLabel, screens: [
        { heading: topicLabel, source, blocks: [{ type: "example", example }] },
        { heading: topicLabel, source, blocks: [{ type: "check", check: { ...first, repairExample: saved } }] },
        { heading: topicLabel, source, blocks: [{ type: "check", check: second }] },
      ] },
    };
  }
  lessonWith(extra);
  const round = await loadTargetedReviewItems(client, target);
  expect(round.repair?.example).toEqual({ prompt: extra.prompt, solution: extra.solution });
  expect(round.repair?.count).toBe(2);
  for (const invalid of [{ page: 3 }, { file: "Başka.pdf" }, { concept: "Çarpanlar" },
    { prompt: second.prompt }, { prompt: first.review.prompt }, { prompt: example.prompt }]) {
    lessonWith({ ...extra, ...invalid });
    expect((await loadTargetedReviewItems(client, target)).repair?.example).toEqual(example);
  }
  expect(reservations()).toHaveLength(0);
  expect(db.tables.wallets[0].credits).toBe(12);
});
