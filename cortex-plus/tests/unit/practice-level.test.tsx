// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { applyMasteryEvidence, emptyTopicMastery } from "@/lib/adaptive/mastery-engine";
import { levelForAction, manualPractice } from "@/lib/adaptive/practice-level";
import type { GovernorAction, LearningEvidence } from "@/lib/adaptive/types";
import { pickPoolExamItems } from "@/lib/learning/mock-exam/pool-pick";
import { AdaptiveStudySession } from "@/components/parity/adaptive-study-session";
import { fakeSupabase, has } from "./helpers/query-recorder";

const guard = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({errorResponse:(status:number,error:string)=>Response.json({error},{status})}));
vi.mock("@/lib/adaptive/api-guard", () => ({withAdaptiveUser:guard,assertPrepOwner:()=>true}));
vi.mock("@/lib/adaptive/analytics", () => ({trackAdaptiveEventServer:vi.fn()}));
vi.mock("@/lib/adaptive/learning-governor", () => ({
  nextAction:()=>{throw Error("no new decision calls")}, toStudentActionPayload:({model,...rest}:GovernorAction)=>{void model;return rest;},
}));
vi.mock("@/lib/adaptive/session-engine", () => ({getActiveSession:vi.fn()}));

afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()});
const action = {
  action:"practice", difficulty:"medium", topicKey:"kuvvet",topicId:"t",decisionTraceId:"879e6004-e692-476d-bbcd-b6577c172c17",
  model:"internal",sourceRefs:[],reasonCode:"PLAN_OBJECTIVE",reasonCopy:"İlk soru",durationTarget:4,
} as unknown as GovernorAction;
const prep = "0ac2cc73-1aa0-4b07-b73c-64353c47b56f";
const session = "5ebe179a-df34-4347-8602-4cda38af8e73";
const base:LearningEvidence={idempotencyKey:"answer-key",topicId:"t",topicKey:"kuvvet",correct:true,independent:true,
  hintUsed:false,retry:false,transfer:false,retrievalAfterDelay:false,examLevel:false,difficulty:"medium"};

it("K043 · aynı konuda hızlı doğru, yavaş yanlış ve elle seçim, gerçek prova dağılımı sabit", () => {
  const exam = () => pickPoolExamItems(["easy","medium","hard","medium"].map((difficulty,i)=>({
    id:String(i),unit_id:"u",outcome_id:String(i%2),difficulty,stem:"Deneme sorusu "+i,choices:["x","y"],answer:0,explanation:null,
  })),[{topicId:"t",topicLabel:"kuvvet",count:3,unitIds:["u"],outcomeIds:null}],new Set(),()=>0.4);
  const started = exam();
  expect(started?.[0].items).toHaveLength(3);
  const start=emptyTopicMastery("t","kuvvet");
  const first=applyMasteryEvidence(start,{...base,activeAnswerMs:9000}).next;
  const fast=applyMasteryEvidence(first,{...base,activeAnswerMs:11000}).next;
  const slow=applyMasteryEvidence(first,{...base,activeAnswerMs:75000}).next;
  expect(fast.mastery).toBe(slow.mastery);
  expect(fast.currentDifficulty).toBe("hard");
  expect(slow.currentDifficulty).toBe("medium");
  expect(applyMasteryEvidence(first,{...base,activeAnswerMs:100}).next.currentDifficulty).toBe("medium");
  expect(applyMasteryEvidence(first,{...base,activeAnswerMs:3000,hintUsed:true}).next.currentDifficulty).toBe("medium");
  const harder=applyMasteryEvidence(fast,{...base,difficulty:"hard",correct:false,activeAnswerMs:71000}).next;
  const lower=applyMasteryEvidence(harder,{...base,correct:false,activeAnswerMs:66000}).next;
  expect(lower.currentDifficulty).toBe("easy");
  const selected=manualPractice(action,"harder","next");
  expect(selected.manualPracticeLevel).toBe(true);
  const choice={topicKey:selected.topicKey,difficulty:selected.difficulty,manual:true};
  expect(levelForAction("kuvvet","practice",lower.currentDifficulty,choice)).toBe("hard");
  expect(levelForAction("ivme","practice","easy",choice)).toBe("easy");
  expect(levelForAction("kuvvet","mini_assessment","medium",choice)).toBe("medium");
  expect(exam()).toEqual(started);
});

it("K043 · elle seçilen örnek yalnız açık oturumun bekleyen sorusunu değiştirir, ikinci cihaz eski taleple ezemez",async()=>{
  const { POST } = await import("@/app/api/adaptive/session/next/route");
  let held=action;
  const db=fakeSupabase(call=>{
    expect(call.table).toBe("adaptive_learning_sessions");
    expect(has(call,"eq","user_id","student") && has(call,"eq","id",session) && has(call,"eq","exam_prep_id",prep)).toBe(true);
    if (call.op === "update") {
      expect(has(call,"eq","pending_decision_trace_id",held.decisionTraceId)).toBe(true);
      held=(call.payload as {pending_action:GovernorAction}).pending_action;
      return {data:{id:session}};
    }
    return {data:{pending_action:held,pending_decision_trace_id:held.decisionTraceId}};
  });
  guard.mockResolvedValue({ok:true,ctx:{service:db.service,userId:"student"}});
  const change=()=>POST(new Request("https://example.invalid",{method:"POST", body:JSON.stringify({
    sessionId:session,examPrepId:prep,practiceDirection:"easier",decisionTraceId:action.decisionTraceId,
  })}));
  const reply=await (await change()).json();
  expect(reply.action).toMatchObject({action:"easier_example",topicKey:"kuvvet",difficulty:"easy"});
  expect(reply.action).not.toHaveProperty("model");
  expect(reply.action.decisionTraceId).toBe(held.decisionTraceId);
  expect((await change()).status).toBe(409);
  expect(db.calls.filter(c=>c.op==="update")).toHaveLength(1);
});

it("K043 · telefon arka planda beklerken etkin süre ve seçim değişmez",async()=>{
  let now=0;
  vi.spyOn(performance,"now").mockImplementation(()=>now);
  let hidden=false;
  vi.spyOn(document,"hidden","get").mockImplementation(()=>hidden);
  const replies:Record<string,unknown>[]=[];
  const requests=vi.fn(async(url:string,init:RequestInit)=>{
    if(url.endsWith("/start"))return Response.json({ok:true,session:{id:session,objective:"Fizik"},action});
    if(url.endsWith("/content"))return Response.json({ok:true,content:{title:"Kuvvet",question:{prompt:"Birim?",format:"mcq",choices:["M","N"]}}});
    replies.push(JSON.parse(String(init.body)));
    return Response.json({ok:true,correct:true});
  });
  vi.stubGlobal("fetch",requests);
  render(<AdaptiveStudySession prepId={prep} prepTitle="Fizik" daysRemaining={5}/>);
  fireEvent.click(await screen.findByRole("button",{name:"Derse başla"}));
  now=3000;hidden=true;fireEvent(document,new Event("visibilitychange"));
  now=63000;hidden=false;fireEvent(document,new Event("visibilitychange"));
  now=68000;
  fireEvent.click(screen.getByRole("button",{name:"N"}));
  fireEvent.click(screen.getByRole("button",{name:"Cevabı gönder"}));
  await waitFor(()=>expect(replies[0]).toMatchObject({activeAnswerMs:8000,studentAnswer:"N",difficulty:"medium"}));
});

it("K043 · önceki cihazın cevabı yeni sorunun yerine yazılmaz, değerlendirme başlamadan geri çevrilir",async()=>{
  const { POST } = await import("@/app/api/adaptive/session/evidence/route");
  const db=fakeSupabase(()=>({data:{pending_action:action,pending_decision_trace_id:action.decisionTraceId}}));
  guard.mockResolvedValue({ok:true,ctx:{service:db.service,userId:"student"}});
  const response=await POST(new Request("https://example.invalid",{method:"POST",body:JSON.stringify({
    examPrepId:prep,sessionId:session,topicKey:action.topicKey,studentAnswer:"N",activeAnswerMs:8000,
    decisionTraceId:"672506b9-11a9-4615-9c9a-96accd7af696",idempotencyKey:"old-question",
  })}));
  expect(response.status).toBe(409);
  expect(db.calls).toHaveLength(1);
  expect(db.calls[0].op).toBe("select");
  expect(has(db.calls[0],"eq","user_id","student")).toBe(true);
});
