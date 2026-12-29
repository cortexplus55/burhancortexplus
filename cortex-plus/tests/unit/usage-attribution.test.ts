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
