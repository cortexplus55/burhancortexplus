import { describe, it, expect, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { prepRecordingAccess } from "@/lib/learning/prep-recording-access";
import { recordingDigest, prepRecordingKey } from "@/lib/learning/prep-podcast-position";
import { normalizeChapters, recallBreaks } from "@/lib/learning/podcast-script";
import { startPodcastLine } from "@/lib/learning/podcast-position";

vi.mock("server-only",()=>({}));

const prepId=crypto.randomUUID(),topicId=crypto.randomUUID(),user=crypto.randomUUID();
const chapters=normalizeChapters([{title:"Tilakoit",lines:[
  {speaker:"kerem",text:"Işığa bağlı tepkimeler nerede gerçekleşir?"},
  {speaker:"ada",text:"Tilakoit zarında."},
]}]);
const key=prepRecordingKey([prepId,topicId,"soru_cevap"].join(":"))!;
const item={id:crypto.randomUUID(),topic_label:"Tilakoit",topic_key:"tilakoit",chapters};
const slot=["podcast",user,prepId,topicId,"soru_cevap","check","slot0"].join(":");

function fixture(status:string, delta=-15, rows=[item]){
  const db = fakeSupabase(call=>{
    if(call.table==="exam_prep_topics"){
      expect(has(call,"eq","exam_prep_id",prepId)).toBe(true);
      if (status==="topic-error") return {data:null,error:{message:"offline"}};
      return {data:{id:topicId,label:"Tilakoit"}};
    }
    expect(has(call,"eq","user_id",user)).toBe(true);
    if(call.table==="exam_preps") return {data:{id:prepId}};
    if(call.table==="exam_prep_podcasts"){
      expect(has(call,"eq","length","soru_cevap")).toBe(true);
      expect(has(call,"eq","exam_prep_id",prepId)).toBe(true);
      return {data:rows};
    }
    if(call.table==="credit_reservations"){
      if(has(call,"like","idempotency_key",slot+":refunded:%")) return {data:status==="renamed"?[{id:"old"}]:[]};
      expect(has(call,"eq","idempotency_key",slot)).toBe(true);
      return {data:["renamed","shared"].includes(status)?null:{id:"paid",ledger_key:"original",amount:15,status}};
    }
    expect(call.table).toBe("credit_ledger");
    expect(has(call,"eq","reference_id","paid")).toBe(true);
    expect(has(call,"eq","idempotency_key","original")).toBe(true);
    return {data:{amount:15,delta}};
  });
  return {...db,service:db.service as unknown as Parameters<typeof prepRecordingAccess>[0]};
}

describe("K047 • hazırlık kaydı",()=>{
  it("aynı ders, konu, sürüm ve kesin tahsilat ister",async()=>{
    const recording={...key,script:await recordingDigest(chapters)};
    const db=fixture("committed");
    expect(await prepRecordingAccess(db.service,user,recording)).toMatchObject({local:false,row:item});
    expect(db.calls.every(c=>c.op==="select")).toBe(true);
    for(const status of ["pending","refunded","renamed","topic-error"]) {
      expect(await prepRecordingAccess(fixture(status).service,user,recording)).toBeNull();
    }
    expect(await prepRecordingAccess(fixture("committed",-5).service,user,recording)).toBeNull();
    expect(await prepRecordingAccess(fixture("committed",-15,[item,item]).service,user,recording)).toBeNull();
    expect(await prepRecordingAccess(fixture("shared").service,user,recording)).toEqual({local:true});
    expect(prepRecordingKey([prepId,topicId,"soru_cevap","x"].join(":"))).toBeNull();
  });
  it("kayıt yüklenirken önceki dokunuşu iptal eder, geçersiz süreyi başa sarmaz",()=>{
    let active=true;
    const ready=vi.fn(),invalid=vi.fn();
    const media={readyState:0,currentTime:0,duration:22,seeking:true} as HTMLAudioElement;
    startPodcastLine(media,7.031,()=>active,ready,invalid);
    expect(ready).not.toHaveBeenCalled();
    media.onloadedmetadata?.(new Event("loadedmetadata"));
    expect(media.currentTime).toBe(7.031);
    active=false;
    Object.assign(media,{seeking:false,readyState:1});
    media.onseeked?.(new Event("seeked"));
    expect(ready).not.toHaveBeenCalled();
    for(const n of [22,23,-1,NaN,Infinity])startPodcastLine(media,n,()=>true,ready,invalid);
    expect(invalid).toHaveBeenCalledTimes(5);
    expect(ready).not.toHaveBeenCalled();
    startPodcastLine(media,7.2,()=>true,ready,invalid);
    expect(media.currentTime).toBe(7.2);
    expect(ready).toHaveBeenCalledOnce();
  });
  it("K048 • aynı kayıtta yalnız soru ve karşılığının arasına düşünme arası koyar",()=>{
    expect([...recallBreaks(chapters)]).toEqual([0]);
    expect(recallBreaks([{title:"A",lines:[chapters[0].lines[0]]},{title:"B",lines:[chapters[0].lines[1]]}]).size).toBe(0);
    expect(recallBreaks([{title:"C",lines:[chapters[0].lines[0],{speaker:"ada",text:"Ne dersin?"}]}]).size).toBe(0);
  });
});
