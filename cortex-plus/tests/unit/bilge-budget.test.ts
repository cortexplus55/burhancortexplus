import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import { BilgeBudget, blockOutsideTurn, checkReview, claimGrant, quote, reserveOnce } from "../live/bilge-budget";
import { realtimeSpeechEvents, wavFromPcm16 } from "@/lib/ai/realtime-speech";

afterEach(() => { vi.unstubAllGlobals(); });

it("yalnız bütçesi tam, güncel ve tek kullanımlık yalıtılmış QA kaydı ayrılır", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bilge-test-"));
  const file = join(dir,"sentetik");
  const now = Date.parse("2026-12-29T00:01:00Z");
  const review = { approved:true, isolated:true, standard:true, hardLimit:true, tokenBoundsVerified:true,
    nanoUSD:762320000, turns:6, expires: now + 60_000, rates:"2026-12-29" };
  const before = { request:globalThis.fetch, Socket:globalThis.WebSocket };
  try {
    expect(() => claimGrant(undefined, 6)).toThrow("no_grant");
    for (const patch of [{approved:false},{isolated:false},{turns:1},{hardLimit:false},{tokenBoundsVerified:false},
      {nanoUSD:762319999},{nanoUSD:1_000_000_001},{expires:now},{standard:false},{rates:"old"}]) {
      expect(() => checkReview({ ...review, ...patch },6,now)).toThrow("budget_grant");
    }
    const fakeFetch = vi.fn();
    globalThis.fetch = fakeFetch;
    // Test only the pricing window and the exclusive lock. No credential or usable grant is created.
    expect(checkReview(review,6,now)).toBe(review.expires);
    const tomorrow = now + 86_400_000;
    expect(() => checkReview({ ...review, expires: tomorrow + 60_000 },6,tomorrow)).toThrow("budget_grant");
    expect(() => checkReview({ ...review, expires: tomorrow + 60_000, rates: "2026-12-30" },6,tomorrow)).toThrow("budget_grant");
    reserveOnce(file,6);
    blockOutsideTurn();
    expect(JSON.parse(readFileSync(file+".reserved", "utf8")).nanoUSD).toBe(762320000);
    expect(() => reserveOnce(file,6)).toThrow("EEXIST");
    await expect(fetch("https://example.invalid")).rejects.toThrow("outside_turn");
    expect(fakeFetch).not.toHaveBeenCalled();
  } finally {
    globalThis.fetch=before.request;
    globalThis.WebSocket=before.Socket;
    rmSync(dir,{recursive:true,force:true});
  }
});

it("ilk tur 3, her öğretim turu 5 ses. Eksik veya yedinci tur alınmaz", async () => {
  expect(quote(1).nanoUSD).toBe(86_776_000);
  for(let n=1;n<=6;n++) expect(quote(n).nanoUSD).toBe(86_776_000+(n-1)*135_108_800);
  for(const n of [0,7,1.5,NaN]) expect(()=>quote(n)).toThrow();
  const work=vi.fn();
  await expect(new BilgeBudget(6,Date.now()-1).turn(0,work)).rejects.toThrow();
  await expect(new BilgeBudget(6,Date.now()+10000).turn(1,work)).rejects.toThrow();
  expect(work).not.toHaveBeenCalled();
});

it.each(["audio","wrong-model","time","context","tokens","fallback","cache","tts","speech-input","redirect"])(
  "QA · %s aşımı taşıyıcıya ulaşmaz", async kind => {
    const http = vi.fn(async () => Response.json({ usage: { type: "duration", seconds: 1 } }));
    const send=vi.fn();
    vi.stubGlobal("fetch",http);
    vi.stubGlobal("WebSocket",class extends EventTarget { send(payload:string) { send(payload); } });
    const budget=new BilgeBudget(1,Date.now()+60_000);
    await expect(budget.turn(0, async () => {
      const socket=new WebSocket("wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini");
      const events=realtimeSpeechEvents({text:"Test",voice:"marin",speed:1, style:kind==="tts"?"a".repeat(2049):undefined});
      if(kind==="speech-input") events[1]={type:"input_audio_buffer.append"};
      for(const event of events) socket.send(JSON.stringify(event));
      const form=new FormData();
      const audio=wavFromPcm16(Buffer.alloc(kind==="time"?640002:32000),16000);
      if(kind==="audio") audio.writeUInt32LE(11025,24);
      form.set("file",new File([new Uint8Array(audio)],"test.wav",{type:"audio/wav"}));
      form.set("model",kind==="wrong-model"?"other":"gpt-transcribe");
      await fetch("https://api.openai.com/v1/audio/transcriptions",{method:"POST",body:form});
      await fetch(kind==="redirect"?"https://example.invalid":"https://api.openai.com/v1/chat/completions",{
        method:"POST",body:JSON.stringify({ model:kind==="fallback"?"other":"gpt-6-luna",
          messages:[{role:"user",content:"a".repeat(kind==="context"?32768:1)}],
          reasoning_effort:"none",stream:true,stream_options:{include_usage:true},
          max_completion_tokens:kind==="tokens"?4001:4000,...(kind==="cache"?{prompt_cache_retention:"24h"}:{}) }),
      });
    })).rejects.toThrow("bilge_budget_");
    expect(budget.state.closed).toBe(true);
    expect(send).toHaveBeenCalledTimes(["tts","speech-input"].includes(kind)?0:3);
    expect(http).toHaveBeenCalledTimes(["context","tokens","fallback","cache","redirect"].includes(kind)?1:0);
  });

it("QA · sınıf denetimini atlayabilecek taşıyıcının tek paketi bile gönderilmez", async () => {
  const send = vi.fn();
  vi.stubGlobal("WebSocket", class extends EventTarget { send = send; });
  const budget = new BilgeBudget(1, Date.now()+60_000);
  await expect(budget.turn(0, async () => {
    new WebSocket("wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini").send("{}");
  })).rejects.toThrow("socket_transport");
  expect(send).not.toHaveBeenCalled();
  expect(budget.state.closed).toBe(true);
});
