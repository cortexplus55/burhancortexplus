import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chatRequestHash } from "@/lib/ai/chat-operation";
import { examThreadKey, loadReviewHistory, reviewKey } from "@/lib/learning/mock-exam/review-thread";

vi.mock("server-only", () => ({}));

const prefix = examThreadKey("a", "prep", "exam", "attempt");
const stem = { question_text:"20 sayısının asal çarpanı?", options:["5","10"], correct_answer:"5" };
const review = { user_answer:"10" };
const version = reviewKey("r3", "q3", stem, review);

it("K029 · hesap, hazırlık, deneme, giriş, soru, düzeltme ve öğrenci seçimi geçmişi ayırır", () => {
  for (let i=0; i<4; i++) {
    const ids:[string,string,string,string] = ["a", "prep", "exam", "attempt"];
    ids[i] = "other";
    expect(examThreadKey(...ids)).not.toBe(prefix);
  }
  expect(reviewKey("r3", "q4", stem, review)).not.toBe(version);
  expect(reviewKey("r3", "q3", {...stem,correct_answer:"10"}, review)).not.toBe(version);
  expect(reviewKey("r3", "q3", stem, {...review,feedback:{keyFixed:true}})).not.toBe(version);
  expect(reviewKey("r3", "q3", stem, {user_answer:"5"})).not.toBe(version);
});

function historyDb() {
  const message = {conversation_id:"c",content:"Neden 10 değil?"};
  const op = {
    conversation_id:"c",
    request_hash:prefix+version+":duru:"+chatRequestHash(message.content)+":turn",
    result:{conversationId:"c",content:"10 asal değil."},
  };
  const operations = {
    select:vi.fn().mockReturnThis(), eq:vi.fn().mockReturnThis(), is:vi.fn().mockReturnThis(),
    like:vi.fn().mockReturnThis(), not:vi.fn().mockReturnThis(), order:vi.fn().mockReturnThis(),
    limit:vi.fn().mockResolvedValue({data:[
      { ...op, request_hash:"other"+op.request_hash },
      { ...op, request_hash:op.request_hash.replace(version,"old") },
      { ...op, conversation_id:"other" },
      { ...op, result:null },
      op,
    ]}),
  };
  const messages = {
    select:vi.fn().mockReturnThis(), eq:vi.fn().mockReturnThis(), in:vi.fn().mockReturnThis(), order:vi.fn().mockReturnThis(),
    limit:vi.fn().mockResolvedValue({data:[message,{...message,content:"İlgisiz mesaj"}]}),
  };
  const db = {from:(name:string)=>name==="chat_operations"?operations:messages} as unknown as SupabaseClient;
  return {db, operations, messages};
}

it("K029 · yalnız eşleşen, tamamlanmış ve silinmemiş konuşma döner", async () => {
  const {db,operations,messages} = historyDb();
  const saved = await loadReviewHistory(db, "a", prefix, version,"r3");
  expect(operations.like).toHaveBeenCalledWith("request_hash",prefix+version+":%");
  expect(operations.limit).toHaveBeenCalledWith(120);
  expect(messages.limit).toHaveBeenCalledWith(240);
  expect(operations.eq).toHaveBeenCalledWith("user_id","a");
  expect(operations.eq).toHaveBeenCalledWith("conversations.user_id","a");
  expect(operations.is).toHaveBeenCalledWith("conversations.deleted_at",null);
  expect(messages.eq).toHaveBeenCalledWith("user_id","a");
  expect(messages.eq).toHaveBeenCalledWith("role","user");
  expect(saved).toEqual({latest:"r3",turns:{r3:[
    {role:"user",content:"Neden 10 değil?"},
    {role:"assistant",content:"10 asal değil.",teacher:"Duru"},
  ]}});
});

it("K029 · geçmiş ulaşılmazsa boş sohbet gibi sunulmaz", async () => {
  const {db,messages} = historyDb();
  messages.limit.mockResolvedValue({error:{code:"offline"}});
  await expect(loadReviewHistory(db,"a",prefix,version,"r3")).rejects.toThrow("review_messages_unavailable");
});

it("K029 · başka sorunun 241 yeni turu eski soruyu ilk sayfadan düşürmez", async () => {
  const {db,operations,messages} = historyDb();
  const make = (key:string, id:string) => ({
    conversation_id:id, result:{conversationId:id,content:"Bu "+id+" yanıtı."},
    request_hash:prefix+key+":duru:"+chatRequestHash(id)+":hash",
  });
  const rows = [...Array.from({length:241},()=>make("other","q4")),make(version,"q3")];
  operations.limit.mockImplementation(async n=>({
    data:rows.filter(r=>r.request_hash.startsWith(operations.like.mock.calls[0][1].slice(0,-1))).slice(0,n),
  }));
  messages.limit.mockImplementation(async n=>({
    data:rows.flatMap(({conversation_id:id})=>messages.in.mock.calls[0][1].includes(id)?[{conversation_id:id,content:id}]:[]).slice(0,n),
  }));
  const saved = await loadReviewHistory(db,"a",prefix,version,"r3");
  expect(messages.in).toHaveBeenCalledWith("conversation_id",["q3"]);
  expect(saved.turns.r3.map(line=>line.content)).toEqual(["q3","Bu q3 yanıtı."]);
});

it("K029 · aynı soru ve sürümde 241 yeni turdan geriye, her seferinde en çok 120 işlem okur",async()=>{
  const {db,operations,messages}=historyDb();
  const or=vi.fn().mockReturnValue(operations);
  Object.assign(operations,{or});
  const records=Array.from({length:242},(_,i)=>{
    const text="Öğrenci "+i;
    const created_at = new Date(1700000000000+i).toISOString();
    return {id:crypto.randomUUID(),created_at,assistant:{created_at},conversation_id:"c",
      request_hash:prefix+version+":duru:"+chatRequestHash(text)+":"+i,
      result:{conversationId:"c",content:"Yanıt "+i}};
  }).reverse();
  operations.limit.mockImplementation(async n=>{
    const index=records.findIndex(r=>or.mock.calls.at(-1)?.[0]?.includes(r.id));
    return {data:records.slice(index+1,index+1+n)};
  });
  messages.limit.mockImplementation(async n=>{
    const times=messages.in.mock.calls.at(-1)![1] as string[];
    return {data:records.flatMap((row,i)=>times.includes(row.created_at)
      ? [{conversation_id:"c",content:"Öğrenci "+(241-i)}]:[]).slice(0,n)};
  });
  const first=await loadReviewHistory(db,"a",prefix,version,"r3");
  const second=await loadReviewHistory(db,"a",prefix,version,"r3",first.older);
  const third=await loadReviewHistory(db,"a",prefix,version,"r3",second.older);
  expect(or).toHaveBeenCalledTimes(2);
  expect(first.older?.beforeId).toBe(records[119].id);
  expect(second.older?.beforeId).toBe(records[239].id);
  expect(third.older).toBeUndefined();
  expect([third,second,first].flatMap(page=>page.turns.r3.map(turn=>turn.content))).toEqual(
    Array.from({length:242},(_,i)=>["Öğrenci "+i,"Yanıt "+i]).flat());
  expect(operations.limit.mock.calls).toEqual([[120],[120],[120]]);
  expect(messages.limit.mock.calls).toEqual([[240],[240],[240]]);
});
