import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chatRequestHash as hash, prepareChatOperation } from "@/lib/ai/chat-operation";
import { teacherCharacter, type TeacherCharacterId } from "@/lib/teacher/characters";

// Version the question as well as the attempt. A corrected key must not replay
// the old explanation. The operation lookup contains no student text.
export function examThreadKey(user: string, prep: string, exam: string, attempt: string) {
  return "review:" + hash([user, prep, exam, attempt]) + ":";
}

export function reviewKey(reviewId:string, questionId:string, question:{
  question_text:string; options?:unknown; correct_answer?:unknown; correct_answers?:unknown; model_answer?:unknown;
}, review:{user_answer?:unknown; feedback?:unknown}) {
  return hash([reviewId,questionId,question.question_text,question.options,question.correct_answer,
    question.correct_answers,question.model_answer,review.user_answer,(review.feedback as {keyFixed?:boolean}|null)?.keyFixed === true]);
}

type Turn = {role:"user"|"assistant";content:string;teacher?:string};
export type ReviewHistory = { turns:Record<string,Turn[]>; latest?:string };

function savedTurns(db:SupabaseClient, userId:string, prefix:string) {
  return db.from("chat_operations").select("request_hash,conversation_id,result,conversations!inner(user_id,deleted_at)")
    .eq("user_id",userId).eq("conversations.user_id",userId).is("conversations.deleted_at",null)
    .like("request_hash",prefix+"%").not("result","is",null).order("created_at",{ascending:false});
}

// Only assistant messages from completed operations and the matching student
// lines are restored. Unrelated chat in the same conversation stays out.
export async function loadReviewHistory(db:SupabaseClient, userId:string, prefix:string, keys:Map<string,string>):Promise<ReviewHistory> {
  const history:ReviewHistory={turns:{}};
  const {data,error}=await savedTurns(db,userId,prefix).limit(120);
  if (error || !data) throw new Error("review_history_unavailable");
  const rows=data.filter(row=>row.request_hash.startsWith(prefix) && keys.has(row.request_hash.slice(prefix.length).split(":")[0]));
  if (!rows.length) return history;
  const {data:lines,error:failed}=await db.from("messages").select("conversation_id,content")
    .eq("user_id",userId).eq("role","user").in("conversation_id",[...new Set(rows.map(r=>r.conversation_id))])
    .order("created_at",{ascending:false}).limit(240);
  if (failed || !lines) throw new Error("review_messages_unavailable");
  const originals = new Map(lines.map(m=>[m.conversation_id+":"+hash(m.content),m.content]));
  for (const row of rows.reverse()) {
    const [version,teacher,student] = row.request_hash.slice(prefix.length).split(":");
    const id = keys.get(version);
    const text = originals.get(row.conversation_id+":"+student);
    if (!id || !text || row.result?.conversationId !== row.conversation_id || typeof row.result?.content !== "string") continue;
    const turns = history.turns[id] ??= [];
    turns.push({role:"user",content:text},{role:"assistant",content:row.result.content,teacher:teacherCharacter(teacher).name});
    history.latest=id;
  }
  return history;
}

export async function beginReviewTurn(db:SupabaseClient,userId:string,prefix:string,teacher:TeacherCharacterId,
  operationId:string,student:string,request:unknown) {
  const {data,error} = await savedTurns(db,userId,prefix).limit(1);
  if (error || !data) return {ok:false,status:503,error:"review_history_unavailable"} as const;
  const op = await prepareChatOperation(db,{userId,operationId,conversationId:data[0]?.conversation_id,
    requestHash:prefix+teacher+":"+hash(student)+":"+hash(request)});
  if (!op.ok || !op.result) return op;
  // A soft-deleted conversation can still have an operation receipt.
  const check = await db.from("conversations").select("id").eq("id",op.result.conversationId)
    .eq("user_id",userId).is("deleted_at",null).maybeSingle();
  if (!check.data || check.error) return {ok:false,status:409,error:"review_changed"} as const;
  return op;
}
