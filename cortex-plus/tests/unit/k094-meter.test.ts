import { beforeEach, expect, it, vi } from "vitest";
import { voiceTurnDeps } from "@/lib/tutor/realtime/voice-turn-deps";
import { WEB_SEARCH_CALL_USD } from "@/lib/tutor/realtime/voice-speech";
import { resetUsagePriceCache } from "@/lib/credits/service";
import { LIVE_MODELS } from "@/lib/ai/model-retirement";
vi.mock("server-only", () => ({}));
const sdk = vi.hoisted(() => ({ web: vi.fn(), speech: vi.fn(), chat: vi.fn() }));
vi.mock("@/lib/ai/openai-client", () => ({
  openaiClient: () => ({
    baseURL: "https://qa.invalid", responses: { create: sdk.web }, chat: { completions: { create: sdk.chat } },
    audio: { transcriptions: { create: sdk.speech } },
  }),
}));
type Event = { id: string; reservation_id?: string; tokens_in: number; cost_usd_estimate: number | null;
  metering: { response: string; unit: string; operation: string; stage: string; identity: string; outcome: string } };
const store = new Map<string, Event>();
const db = { from: (table: string) => table === "ai_model_prices" ? { select: async () => ({ data: [] }) }
  : { insert: async (row: Event) => {
      if (store.has(row.id)) return { error: { code: "23505" } };
      store.set(row.id, row);
      return { error: null };
    } } } as never;
const engine = () => voiceTurnDeps(db, "a", { session: { id: "private-session", access: "paid" }, screen: false });
const rows = () => [...store.values()];
beforeEach(() => { store.clear(); vi.resetAllMocks(); resetUsagePriceCache(); });

it("K094 · arama metninden bağımsız iki gerçek araç öğesini sayar, aynı yanıtı tekrar toplamaz", async () => {
  const { deps, flushUsage } = engine();
  sdk.web.mockResolvedValue({ id:"private-resp", status:"completed", output_text:"", usage:{input_tokens:18,output_tokens:3},
    output: ["a","a","b"].map(id => ({ type:"web_search_call", id, status:"completed" })) });
  for (let i=0;i<2;i++) await deps.searchWeb("private-query", new AbortController().signal);
  await flushUsage();
  expect(rows()).toHaveLength(2);
  expect(rows().find(r => r.metering.unit === "calls")).toMatchObject({ tokens_in: 2, cost_usd_estimate: 2*WEB_SEARCH_CALL_USD });
  expect(new Set(rows().map(r=>r.metering.response)).size).toBe(1);
  expect(JSON.stringify(rows())).not.toMatch(/private-/);
});
it("K094 · ses çözümlemede aynı teknik yanıt bir kez, farklı deneme ayrı, süre sağlayıcıdan",async()=>{
  const { deps, flushUsage }=engine();
  sdk.speech.mockRejectedValueOnce({request_id:"private-err"}).mockResolvedValue({text:"private-text",
    _request_id:"private-rid",usage:{type:"duration",seconds:2}});
  const f=new File([new Uint8Array(32044)],"private.wav",{type:"audio/wav"});
  for(let i=0;i<2;i++) await deps.stt(f,new AbortController().signal);
  await flushUsage();
  expect(rows()).toHaveLength(2);
  expect(rows()[0]).toMatchObject({cost_usd_estimate:null,metering:{outcome:"failed",measurement:"unknown"}});
  expect(rows()[1]).toMatchObject({tokens_in:6,metering:{identity:"provider",unit:"third_seconds",measurement:"reported"}});
  expect(JSON.stringify(rows())).not.toMatch(/private-/);
});
it("K094 · boş arama çıktısı bilinmiyorsa gideri sıfıra indirgeme",async()=>{
  const {deps,flushUsage}=engine();
  sdk.web.mockResolvedValue({id:"private-search",output_text:"deneme",status:"incomplete"});
  await deps.searchWeb("private-query",new AbortController().signal);
  await flushUsage();
  expect(rows()).toHaveLength(2);
  expect(rows().every(r=>r.cost_usd_estimate===null && r.metering.outcome!=="completed")).toBe(true);
});

it("K094 · Luna akışını yarıda kesse de son kullanım saklanır, aynı yanıt ve sonraki deneme ayrılır",async()=>{
  const { meteredChatClient }=await import("@/lib/billing/chat-usage");
  const { createChatDraft }=await import("@/lib/ai/chat-draft");
  const client=meteredChatClient(db,{userId:"a",actionCode:"AI_CHAT_STANDARD",operation:"private-op",reservationId:"r1"});
  const body={model:LIVE_MODELS.content,messages:[]};
  const usage={prompt_tokens:27,completion_tokens:6};
  async function* partial() {
    yield {id:"private-r",choices:[{delta:{content:"private-answer"}}],usage};
    throw new Error("lost");
  }
  sdk.chat.mockImplementationOnce(partial).mockImplementationOnce(partial)
    .mockResolvedValue({id:"private-new",choices:[{message:{content:"ok"},finish_reason:"stop"}],usage});
  for(let i=0;i<2;i++) await expect(createChatDraft(client,body,{timeout:100,onDelta:()=>{}})).rejects.toThrow("lost");
  expect((await createChatDraft(client,body,{timeout:100})).text).toBe("ok");
  expect(rows()).toMatchObject([
    {reservation_id:"r1",tokens_in:27,metering:{outcome:"failed",identity:"provider"}},
    {reservation_id:"r1",tokens_in:27,metering:{outcome:"completed",attempt:3}},
  ]);
  expect(JSON.stringify(rows())).not.toMatch(/private-/);
});
