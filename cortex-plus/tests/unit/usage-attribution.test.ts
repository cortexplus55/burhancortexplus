import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordUsage, resetUsagePriceCache } from "@/lib/credits/service";
vi.mock("server-only", () => ({}));

const rows = new Map<string, Record<string, unknown>>();
function db(legacy = false) {
  return {
    from(table: string) {
      if (table === "ai_model_prices") return { select: async () => ({ data: [
        { model: "gpt-a", input_per_1k: 1, output_per_1k: 2 },
        { model: "gpt-a-audio", input_per_1k: 0, output_per_1k: 3 },
      ] }) };
      return { insert: async (r: Record<string, unknown>) => {
        if (legacy && r.metering) return { error: { code: "PGRST204", message: "missing metering" } };
        const id = String(r.id ?? rows.size);
        if (rows.has(id)) return { error: { code: "23505" } };
        rows.set(id, r);
        return { error: null };
      } };
    },
  } as unknown as SupabaseClient;
}
beforeEach(() => { rows.clear(); resetUsagePriceCache(); });
const event = { userId:"a", actionCode:"REALTIME_VOICE" as const, model:"gpt-a", tokensIn:120, tokensOut:10,
  trace:{ operation:"private-session", turn:"one", response:"private-answer", stage:"tts", outcome:"completed", basis:"gift" } as const };
it("tek sağlayıcı yanıtının metin ve sesini ayrı, ikişer yeniden yazımı yalnız birer kez tutar",async()=>{
  const audio={...event,model:"gpt-a-audio",tokensIn:0,tokensOut:39};
  await Promise.all([event,audio,event,audio].map(e=>recordUsage(db(),e)));
  const saved=[...rows.values()];
  expect(saved).toHaveLength(2);
  expect(saved.map(r=>r.cost_usd_estimate).sort()).toEqual([0.117,0.14]);
  expect(saved[0]).toMatchObject({metering:{stage:"tts",basis:"gift",unit:"tokens",provider:"openai"}});
  expect(saved[1]).toMatchObject({metering:{unit:"audio_tokens"}});
  expect(JSON.stringify(saved)).not.toContain("private-");
  await recordUsage(db(),{...event,userId:"b"});
  await recordUsage(db(),{...event,trace:{...event.trace,response:"retry"}});
  expect(rows.size).toBe(4);
});
it("bilinmeyen ölçü, eksik tarife ve iptal maliyetini birbirine karıştırmaz",async()=>{
  await recordUsage(db(),{...event,tokensIn:0,tokensOut:0,trace:{...event.trace,outcome:"failed"}});
  await recordUsage(db(),{...event,model:"unpriced",trace:{...event.trace,response:"b"}});
  await recordUsage(db(),{...event,trace:{...event.trace,response:"c",outcome:"cancelled"}});
  expect([...rows.values()]).toMatchObject([
    {cost_usd_estimate:null,metering:{measurement:"unknown",outcome:"failed"}},
    {cost_usd_estimate:null,metering:{measurement:"reported",price:"unknown"}},
    {cost_usd_estimate:0.14,metering:{outcome:"cancelled"}},
  ]);
});
it("eski şema yalnız kolon bulunamadı yanıtında aynı olay kimliğini kullanır",async()=>{
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    await recordUsage(db(true),event);
    await recordUsage(db(true),event);
    expect(rows.size).toBe(1);
    expect([...rows.values()][0]).toMatchObject({cost_usd_estimate:0.14});
    expect(warn).toHaveBeenCalled();
  } finally { warn.mockRestore(); }
});

it("ön hazırlık hatası ve tekrarı aynı işte kalır, bir yanıtın tekrarı maliyeti katlamaz", async () => {
  const { teacherCompletion } = await import("@/lib/learning/teacher-usage");
  const input = { userId: "a", actionCode: "CONTENT_PREFETCH" as const, operation: "private-operation", model: "gpt-a", attempt: 1 };
  await expect(teacherCompletion(db(), input, Promise.reject(new Error("timeout")))).rejects.toThrow("timeout");
  const response = { id: "reply", choices: [{ finish_reason: "stop" }], usage: { prompt_tokens: 120, completion_tokens: 10 } };
  for (const attempt of [2, 3]) await teacherCompletion(db(), { ...input, attempt }, Promise.resolve(response as never));
  const saved = [...rows.values()];
  expect(saved).toMatchObject([
    { cost_usd_estimate: null, metering: { basis: "preparation", outcome: "failed", attempt: 1 } },
    { cost_usd_estimate: 0.14, metering: { basis: "preparation", outcome: "completed", attempt: 2 } },
  ]);
  expect(new Set(saved.map(row => (row.metering as {operation:string}).operation)).size).toBe(1);
});

it.each([true,false])("K094 · iki HTTP denemesi, iki teknik kayıt. Yedek başarı %s",async(ok)=>{
  const { meteredChatClient } = await import("@/lib/billing/chat-usage");
  const { LIVE_MODELS } = await import("@/lib/ai/model-retirement");
  const { createChatDraft } = await import("@/lib/ai/chat-draft");
  const models: string[] = [];
  vi.stubEnv("OPENAI_BASE_URL","https://offline.invalid/v1");
  vi.stubEnv("OPENAI_FAILOVER","on");
  vi.stubEnv("OPENAI_FAILOVER_MODEL",LIVE_MODELS.strong);
  vi.stubGlobal("fetch",async (_url: unknown, init: RequestInit)=>{
    const {model} = JSON.parse(String(init.body));
    models.push(model);
    const headers = { "x-request-id": "private-" + models.length };
    if (models.length===1 || !ok) return Response.json({error:{message:"offline"}},{status:503,headers});
    const stream = [
      {id:"private-a",model,choices:[{index:0,delta:{content:"ok"},finish_reason:"stop"}]},
      {id:"private-a",model,choices:[],usage:{prompt_tokens:11,completion_tokens:4,total_tokens:15,prompt_tokens_details:{cached_tokens:7}}},
    ].map(part => "data: " + JSON.stringify(part) + "\n\n").join("")+"data: [DONE]\n\n";
    return new Response(stream, {headers:{...headers,"content-type":"text/event-stream"}});
  });
  try {
    const client = meteredChatClient(db(), {apiKey:"offline-test-only", userId:"a",actionCode:"AI_CHAT_STANDARD",
      operation:"private-op",reservationId:"r1"});
    const draft = createChatDraft(client,{model:LIVE_MODELS.content,messages:[]},{timeout:2000,onDelta:()=>{}});
    if (ok) await expect(draft).resolves.toMatchObject({text:"ok",tokensIn:11,tokensOut:4});
    else await expect(draft).rejects.toMatchObject({status:503});
    expect(models).toEqual([LIVE_MODELS.content,LIVE_MODELS.strong]);
    const saved = [...rows.values()];
    expect(saved).toHaveLength(2);
    expect(saved.find(row=>row.model===models[0])).toMatchObject({cost_usd_estimate:null,metering:{outcome:"failed",request:expect.any(String)}});
    expect(saved.find(row=>row.model===models[1])).toMatchObject({tokens_in:ok?11:0,metering:{outcome:ok?"completed":"failed",cachedInput:ok?7:null,request:expect.any(String)}});
    expect(JSON.stringify(saved)).not.toContain("private-");
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
});

it("K094 · sözlü sınav dosyasında SDK tekrarı, başarısız isteği veya bildirilen süreyi silmez", async () => {
  vi.resetModules();
  vi.stubEnv("OPENAI_API_KEY","offline-test-only");
  vi.stubEnv("OPENAI_BASE_URL","https://offline.invalid/v1");
  const transport = vi.fn()
    .mockResolvedValueOnce(Response.json({error:{message:"offline"}},{status:503,headers:{"x-request-id":"private-1","retry-after-ms":"1"}}))
    .mockResolvedValueOnce(Response.json({text:"private-answer",usage:{type:"duration",seconds:4}},{headers:{"x-request-id":"private-2"}}));
  vi.stubGlobal("fetch",transport);
  vi.doMock("@/lib/api/guards",()=>({withUser:async()=>({ok:true,ctx:{service:db(),userId:"a"}})}));
  try {
    const { POST } = await import("@/app/api/learning/oral/transcribe/route");
    const form = new FormData();
    form.append("audio",new File(["123"],"private.wav",{type:"audio/wav"}));
    const response = await POST(new Request("https://offline.invalid/api/learning/oral/transcribe",{method:"POST",body:form}));
    expect(response.status).toBe(200);
    expect(transport).toHaveBeenCalledTimes(2);
    expect([...rows.values()]).toMatchObject([
      {cost_usd_estimate:null,metering:{basis:"included",outcome:"failed",attempt:1}},
      {tokens_in:12,metering:{basis:"included",outcome:"completed",unit:"third_seconds",measurement:"reported",attempt:2}},
    ]);
    expect(JSON.stringify([...rows.values()])).not.toContain("private-");
  } finally { vi.doUnmock("@/lib/api/guards"); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); }
});
