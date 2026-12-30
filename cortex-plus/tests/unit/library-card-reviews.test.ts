import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/learning/flashcards/review/route";
import { libraryPlans } from "@/lib/learning/library-card-reviews";
import { fakeSupabase, has } from "./helpers/query-recorder";

const guard = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/guards",()=>({
  withUser:guard, errorResponse:(status:number,code:string)=>Response.json({code},{status}),
}));
afterEach(()=>{vi.useRealTimers();guard.mockReset();});

const id = (n:number) => "00000000-0000-4000-8000-00000000000" + n;
const user = id(1), setId = id(2), cardId = id(3), examId = id(4), documentId = id(5);
const cardKey = "studio:" + setId + ":" + cardId;
const answer = {setId,cardId,examId,knew:false};
function post(data: unknown, day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0,10)) {
  return POST(new Request("https://study.invalid/api/learning/flashcards/review",{
    method:"POST",headers:day ? {"X-Card-Review-Day":day} : {},body:JSON.stringify(data),
  }));
}

function setup() {
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date("2026-12-26T22:00:00Z"));
  let saved: Record<string,unknown> | null = null;
  const store = fakeSupabase(call => {
    if (call.table === "flashcard_sets") {
      const canRead = has(call,"eq","user_id",user) && has(call,"eq","id",setId) && has(call,"eq","flashcards.id",cardId);
      return {data:canRead ? {id:setId,flashcards:[{id:cardId}]} : null};
    }
    if (call.table === "exam_preps") {
      const exam = {id:examId,exam_date:"2026-12-30",title:"Fizik",source_document_ids:[documentId]};
      if (!has(call,"eq","user_id",user)) return {data:null};
      if (has(call,"gt","exam_date","2026-12-27")) return {data:[exam]};
      return {data:has(call,"eq","id",examId) ? exam : null};
    }
    if (call.table === "flashcard_reviews") {
      if (call.op === "insert") {
        saved = call.payload as Record<string,unknown>;
        return {data:saved};
      }
      expect(has(call,"eq","card_source","studio")).toBe(true);
      if (!has(call,"eq","user_id",user)) return {data:null};
      if (has(call,"in","card_key")) return {data:saved ? [saved] : []};
      if (!has(call,"eq","card_key",cardKey)) return {data:null};
      if (call.op === "update") {
        expect(has(call,"eq","last_reviewed_at",saved?.last_reviewed_at)).toBe(true);
        saved = {...saved,...call.payload as Record<string,unknown>};
      }
      return {data:saved};
    }
    throw Error(call.table);
  });
  guard.mockResolvedValue({ok:true,ctx:{service:store.service,userId:user}});
  return {...store,row:()=>saved};
}

it("6.6 · ilk gün aynı yanıtı tekrar işlemez, ertesi gün doğru yanıtı sınavın son çalışma gününe çeker",async()=>{
  const db = setup();
  expect(await (await post(answer)).json()).toEqual({dueOn:"2026-12-28"});
  expect(db.row()).toMatchObject({user_id:user,card_source:"studio",card_key:cardKey,
    last_rating:"missed",reps:0,lapses:1,interval_days:1});
  expect(await (await post({...answer,knew:true})).json()).toEqual({dueOn:"2026-12-28"});
  expect(db.row()).toMatchObject({last_rating:"missed",reps:0,lapses:1});
  vi.setSystemTime(new Date("2026-12-27T22:00:00Z"));
  expect(await (await post({...answer,knew:true})).json()).toEqual({dueOn:"2026-12-29"});
  expect(db.row()).toMatchObject({last_rating:"knew",reps:1,interval_days:1,lapses:1});
  expect(db.calls.filter(c=>c.op!=="select").map(c=>c.op)).toEqual(["insert","update"]);
  expect(db.rpcCalls).toEqual([]);
});

it("6.6 · kayıtlı desteyi yeniden açar, yalnız aynı belge ve deste eşleşir",async()=>{
  const db = setup();
  expect(await (await post({...answer,knew:true,examId:null})).json()).toEqual({dueOn:"2026-12-31"});
  const plans = await libraryPlans(db.service as never,user,[
    {id:setId,document_id:documentId,flashcards:[{id:cardId}]},
    {id:id(8),document_id:null,flashcards:[{id:id(9)}]},
  ]);
  expect(plans.get(setId)).toMatchObject({suggested:examId,dates:{[cardId]:"2026-12-31"},incomplete:false});
  expect(plans.get(id(8))).toMatchObject({suggested:"",dates:{}});
  expect(db.rpcCalls).toEqual([]);
});

it("6.6 · başka öğrencinin sınavını, desteye ait olmayan kartı ve istemciden tarihi reddeder",async()=>{
  const db = setup();
  for (const change of [{examId:id(6)},{setId:id(7)},{cardId:id(8)}]) {
    expect((await post({...answer,...change})).status).toBe(404);
  }
  expect((await post({...answer,due_at:"2028-03-01"})).status).toBe(400);
  guard.mockResolvedValue({ok:true,ctx:{service:db.service,userId:id(9)}});
  expect((await post(answer)).status).toBe(404);
  expect(db.row()).toBeNull();
  expect(db.rpcCalls).toEqual([]);
});

it("K050 · kayıp yanıtın gece yarısı tekrarı ertesi günün ilk notunu tüketmez", async () => {
  const db = setup();
  vi.setSystemTime(new Date("2026-12-27T20:59:58Z"));
  const first = await post(answer,"2026-12-27");
  const stored = db.row();
  vi.setSystemTime(new Date("2026-12-27T21:00:02Z"));
  expect(await (await post(answer,"2026-12-27")).json()).toEqual(await first.json());
  expect(db.row()).toEqual(stored);
  expect((await post({...answer,knew:true},"2026-12-28")).status).toBe(200);
  expect(db.row()).toMatchObject({last_rating:"knew",lapses:1,reps:1,interval_days:1});
  expect((await post(answer,"2026-12-27")).status).toBe(409);
  expect(db.calls.filter(c=>c.op!=="select").map(c=>c.op)).toEqual(["insert","update"]);
  expect(db.rpcCalls).toEqual([]);
});

it("K050 · doğrulanamayan eski güne, geleceğe ve geçmiş sınava yanıt yazılmaz",async()=>{
  const db = setup();
  expect((await post(answer,"2026-12-26")).status).toBe(409);
  expect((await post(answer,"2026-12-28")).status).toBe(409);
  expect((await post(answer,"2026-02-30")).status).toBe(400);
  vi.setSystemTime(new Date("2026-12-30T21:00:02Z"));
  expect((await post(answer,"2026-12-31")).status).toBe(409);
  expect(db.row()).toBeNull();
  expect((await post({...answer,examId:null},"2026-12-31")).status).toBe(200);
  expect(db.row()).toMatchObject({last_rating:"missed",lapses:1});
});

it("K050 · günü taşımayan aynı gövde yeni yanıt sayılmaz, açık yenileme gerekir", async () => {
  const db = setup();
  vi.setSystemTime(new Date("2026-12-29T20:58:00Z"));
  const input = {...answer,examId:null};
  expect((await post(input,"2026-12-29")).status).toBe(200);
  const once = db.row();
  vi.setSystemTime(new Date("2026-12-29T21:02:00Z"));
  const retry = await post(input, "");
  expect(retry.status).toBe(428);
  expect(await retry.json()).toMatchObject({code:"review_day_required"});
  expect(db.row()).toEqual(once);
  expect((await post(input, "")).status).toBe(428);
  expect((await post(input, "2026-12-29")).status).toBe(200);
  expect(db.row()).toEqual(once);
  expect((await post(input, "2026-12-30")).status).toBe(200);
  expect(db.row()).toMatchObject({lapses:2});
  expect(db.calls.filter(c=>c.op!=="select").map(c=>c.op)).toEqual(["insert","update"]);
  expect(db.rpcCalls).toEqual([]);
});
