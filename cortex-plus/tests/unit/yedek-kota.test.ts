import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { guardedFetch, providerQuotaLive, resetProviderQuotaLiveForTests } from "@/lib/ai/openai-client";
import { LIVE_MODELS } from "@/lib/ai/model-retirement";
import { providerQuotaSeenAt, resetProviderQuotaForTests } from "@/lib/ai/provider-quota";

const { send, redis } = vi.hoisted(() => ({ send: vi.fn(async () => ({ ok: true })), redis: new Map<string, string>() }));
vi.mock("@/lib/email/mailer", () => ({ sendEmail: send }));
vi.mock("@/lib/admin/daily-digest", () => ({ digestRecipient: () => "ops@example.test" }));
vi.mock("@/lib/rate-limit", () => ({
  redisPipeline: async (commands: string[][]) => commands.map(([op, key, value, condition]) => {
    if (op === "GET") return redis.get(key);
    if (condition === "NX" && redis.has(key)) return null;
    redis.set(key, value);
    return "OK";
  }),
}));

beforeEach(() => {
  vi.stubEnv("OPENAI_FAILOVER", "on");
  vi.stubEnv("OPENAI_FAILOVER_MODEL", LIVE_MODELS.strong);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  send.mockClear();
  redis.clear();
  resetProviderQuotaLiveForTests();
  resetProviderQuotaForTests();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function run(first: "network" | number, status: number, code: string, message = "") {
  const transport = vi.fn(async (_url: unknown, init?: RequestInit) => {
    if (JSON.parse(String(init?.body)).model !== LIVE_MODELS.strong) {
      if (first === "network") throw new TypeError("offline");
      return Response.json({ error: { code: "service_unavailable" } }, { status: first });
    }
    return Response.json({ error: { code, message } }, { status });
  });
  const response = await guardedFetch(transport, null)("https://example.test/v1/chat/completions", {
    method: "POST", body: JSON.stringify({ model: "gpt-6-luna", messages: [{ role: "user", content: "Oranı açıkla" }] }),
  });
  expect(transport).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(transport.mock.calls[1]?.[1]?.body)).model).toBe(LIVE_MODELS.strong);
  return response;
}

it.each([503, "network"] as const)("K095 · %s ardından yedek kotası bittiğinde yöneticiye tek uyarı", async first => {
  for (let i = 0; i < 2; i++) {
    const result = await run(first, 429, "insufficient_quota");
    expect(providerQuotaLive()).toBe(true);
    expect(result.status).toBe(first === "network" ? 429 : 503);
    expect(result.bodyUsed).toBe(false);
  }
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "ops@example.test", subject: expect.stringContaining("kredisi bitti") }));
  expect(await providerQuotaSeenAt()).toBeTruthy();
});

it.each([
  [429, "rate_limit_exceeded", "Too many requests"],
  [429, "rate_limit_exceeded", "You exceeded your current quota for requests per minute"],
  [429, "", "You exceeded your current quota for tokens per minute"],
  [503, "insufficient_quota", ""],
  [429, "server_busy", ""],
] as const)("K095 · yedekte %i %s veya hız sınırı fatura uyarısı göndermez", async (status, code, message) => {
  const result = await run(503, status, code, message);
  expect(result.status).toBe(503);
  expect(providerQuotaLive()).toBe(false);
  expect(await providerQuotaSeenAt()).toBeNull();
  expect(send).not.toHaveBeenCalled();
});
