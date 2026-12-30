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
  const saved = await loadReviewHistory(db, "a", prefix, new Map([[version,"r3"]]));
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
  await expect(loadReviewHistory(db,"a",prefix,new Map([[version,"r3"]]))).rejects.toThrow("review_messages_unavailable");
});
