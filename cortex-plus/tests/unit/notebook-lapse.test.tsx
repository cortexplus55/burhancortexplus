// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup, screen } from "@testing-library/react";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { loadUncertainGroups } from "@/lib/learning/notebook-uncertain";
import { answerReviewItem } from "@/lib/learning/review-items-store";
import { reviewDraftsFromAttempt, sealReviewItem } from "@/lib/learning/review-items";
import { mistakeDraftsFromAttempt } from "@/lib/learning/node/score";
import { MistakeNotebookView } from "@/components/parity/mistake-notebook-view";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/feature-flags", () => ({ SPACED_REVIEW_FLAG:"review", isFeatureEnabled: () => true }));
vi.mock("@/components/parity/page-shell", () => ({ PageShell: ({ children }: {children: React.ReactNode}) => children }));
vi.mock("@/components/parity/lesson-rich-text", () => ({ RichBody: ({text}: {text:string}) => text }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("K031 · günü gelen farklı örnekte unutulan konuyu tek kez açar, ücretsiz turda sınavı ve eski yanlışı değiştirmez", async () => {
  const row = {
    id:"review", source_ref:"attempt:quiz:2", source_kind:"quiz", reason:"miss", topic_label:"Kuvvet",
    status:"active", due_on:"2026-12-01", interval_step:1, ask_count:2, lapse_count:0,
    item:{mode:"choice", multi:false, prompt:"Kuvvetin birimi nedir?", options:["Newton","Metre"], correct:["Newton"],
      variant:{prompt:"Dinamometre hangi büyüklüğü ölçer?", options:["Kuvvet","Uzunluk"], correct:["Kuvvet"]}},
  };
  expect(sealReviewItem(row)).toMatchObject({prompt:"Dinamometre hangi büyüklüğü ölçer?"});
  const db = fakeSupabase(call => {
    if (call.table !== "exam_prep_review_items") return;
    if (call.op === "update") {
      expect(has(call,"eq","status","active") && has(call,"eq","ask_count",2)).toBe(true);
      Object.assign(row,call.payload);
      return {data:[{id:row.id}]};
    }
    return {data:{...row}};
  });
  const take = () => answerReviewItem(db.service as never, {userId:"student",prepId:"p",itemId:row.id,examDate:null,
    now:new Date("2026-12-04T22:30:00Z"),answer:{pick:"Uzunluk"}});
  expect(await take()).toMatchObject({correct:false,practiced:false,correctAnswers:["Kuvvet"]});
  expect(await take()).toMatchObject({correct:false});
  const updates = db.calls.filter(c => c.table === "mistake_entries");
  expect(updates).toHaveLength(1);
  expect(updates[0].payload).toEqual({mastered_at:null, correct_streak:0});
  expect(updates[0].filters).toEqual(expect.arrayContaining([
    ["eq","user_id","student"],["eq","source_ref","attempt:q:2"],["gte","correct_streak",2],["lt","mastered_at","2026-12-05T00:00:00+03:00"],
  ]));
  expect(db.calls.every(c => ["exam_prep_review_items","exam_prep_review_answers","mistake_entries"].includes(c.table))).toBe(true);
  expect(db.rpcCalls).toEqual([]);
});

it("K031 · iptal edilmiş soru ne deftere ne ertesi günün tekrarına girer", () => {
  const payload = { type:"quiz", questions:[{text:"Kuvvetin birimi nedir?", options:["Newton","Metre","Saat","Saniye"], correct:["Newton"], multi:false, voided:true}] };
  expect(mistakeDraftsFromAttempt("a",payload,{0:"Saat"},"Kuvvet")).toEqual([]);
  expect(reviewDraftsFromAttempt({attemptId:"a",kind:"quiz",payload,answers:{0:"Saat"},topicLabel:"Kuvvet"})).toEqual([]);
});

it("K031 · son sayfadaki erken tarih dahil iki yüzden fazla tereddütlü doğru gruplanır", async () => {
  const rows = Array.from({length:201},(_,i)=>({ id:String(i+1),topic_label:"Kuvvet", source_ref:"uncertain:lesson:"+i,exam_prep_id:"p",
    due_on:i===200?"2020-01-01":"2099-01-01" }));
  const db=fakeSupabase(call=>{
    const from=Number(call.filters.find(f=>f[0]==="gt")?.[2] ?? 0);
    return { data:rows.slice(from,from+Number(call.filters.find(f=>f[0]==="limit")?.[1])) };
  });
  expect(await loadUncertainGroups(db.service as never,"s")).toEqual([{label:"Kuvvet",prepId:"p",count:201,due:true,firstDay:"2020-01-01"}]);
});

it("K031 · öğrenilen soru sonraki turda çıkmaz, hemen arkasındaki soru atlanmaz", async () => {
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({correct:true,mastered:true,correctStreak:2}))
    .mockResolvedValueOnce(Response.json({correct:true,mastered:false,correctStreak:1}));
  vi.stubGlobal("fetch",fetcher);
  render(<MistakeNotebookView masteredCount={0} groups={[{label:"Kuvvet",questions:["İlk soru","İkinci soru"].map((questionText,i)=>({
    id:String(i),questionText,options:["Newton","Metre"],wrongCount:1,correctStreak:1-i,topicLabel:"Kuvvet",source:"quiz" as const,
  }))}]}/>);
  const click=(name:RegExp)=>fireEvent.click(screen.getByRole("button",{name}));
  click(/Tekrar et/);
  for (const [text, name] of [["İlk soru","Sonraki soru"],["İkinci soru","Turu bitir"]]) {
    expect(screen.getByText(text)).toBeTruthy();
    click(/Newton/);click(/Kontrol et/);
    fireEvent.click(await screen.findByRole("button",{name}));
  }
  click(/Bir tur daha/);
  expect(screen.getByText("İkinci soru")).toBeTruthy();
  expect(screen.getByText("1 / 1")).toBeTruthy();
  expect(screen.getByText("Tekrar 1/2")).toBeTruthy();
  expect(fetcher.mock.calls.map(c=>c[0])).toEqual(Array(2).fill("/api/learning/mistakes/review"));
});
