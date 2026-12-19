import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assessMeaning, MEANING_SYSTEM } from "@/lib/learning/answer-meaning";
import { readMeaning, reserveMeaning } from "@/lib/learning/meaning-reader";

const mock = vi.hoisted(() => ({
  env: { OPENAI_API_KEY: "", OPENAI_STANDARD_MODEL: "" },
  redis: vi.fn(), moderate: vi.fn(), client: vi.fn(), create: vi.fn(), fetch: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ env: mock.env }));
vi.mock("@/lib/rate-limit", () => ({ redisPipeline: mock.redis }));
vi.mock("@/lib/ai/moderation", () => ({ hedgedModeration: mock.moderate }));
vi.mock("@/lib/ai/openai-client", () => ({ openaiClient: mock.client }));

const input = {
  question: "Sıvı gaz hâline geçince bu olaya ne denir?",
  criteria: ["buharlaşma"], source: "Bu olaya buharlaşma denir.", student: "buharlaşma",
};
const user = JSON.stringify(input);
const evidence = { clean: true, items: [{ relation: "same", studentQuote: input.student, referenceQuote: input.criteria[0] }] };
const response = (content: string, finish = "stop", refusal: string | null = null) => ({
  choices: [{ finish_reason: finish, message: { content, refusal } }],
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", mock.fetch);
  mock.env.OPENAI_API_KEY = "test-only";
  mock.env.OPENAI_STANDARD_MODEL = "test-standard";
  mock.moderate.mockResolvedValue({ flagged: [] });
  mock.client.mockReturnValue({ chat: { completions: { create: mock.create } } });
  mock.create.mockResolvedValue(response(JSON.stringify(evidence)));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("Anlam denetimi için paylaşımlı sınır", () => {
  it("tek atomik çağrı kullanır, kişileri ayırır ve aynı cevabın kilidini korur", async () => {
    mock.redis.mockResolvedValueOnce([1]).mockResolvedValueOnce([0]).mockResolvedValueOnce([20]).mockResolvedValueOnce([1]);
    expect(await reserveMeaning("student-alpha", "text-one")).toBe(true);
    expect(await reserveMeaning("student-alpha", "text-one")).toBe(false);
    expect(await reserveMeaning("student-alpha", "text-two")).toBe(true);
    expect(await reserveMeaning("student-beta", "text-one")).toBe(true);
    const commands = mock.redis.mock.calls.map(call => call[0] as string[][]);
    expect(commands).toHaveLength(4);
    expect(commands[0]).toHaveLength(1);
    const [evalCommand, script, keys, day, repeat, limit] = commands[0][0];
    expect([evalCommand, keys, limit]).toEqual(["EVAL", "2", "20"]);
    expect(script).toContain("'EX', 86400, 'NX'");
    expect(script).toContain("'EX', 300, 'NX'");
    expect(script).toContain("'INCR'");
    expect(commands[1]).toEqual(commands[0]);
    expect(commands[2][0][3]).toBe(day);
    expect(commands[2][0][4]).not.toBe(repeat);
    expect(commands[3][0][3]).not.toBe(day);
    expect(commands[3][0][4]).not.toBe(repeat);
    expect(JSON.stringify(commands)).not.toMatch(/student-alpha|student-beta|text-one|text-two/);
  });

  it("Redis yoksa, yanıt eksikse veya sıra 20'yi aştıysa yerel kota açmaz", async () => {
    for (const bad of [null, [], [null], [false], ["1"], [-1], [0], [0.5], [21], [1, null]]) {
      mock.redis.mockResolvedValueOnce(bad);
      expect(await reserveMeaning("a", "b")).toBe(false);
    }
    mock.redis.mockRejectedValueOnce(new Error("offline"));
    expect(await reserveMeaning("a", "b")).toBe(false);
    expect(mock.client).not.toHaveBeenCalled();
  });

  it("anahtarsız durumda ne rezervasyon ne veri aktarımı yapar", async () => {
    mock.env.OPENAI_API_KEY = " ";
    expect(await reserveMeaning("a", "b")).toBe(false);
    expect(await readMeaning(MEANING_SYSTEM, user)).toBeNull();
    expect(mock.redis).not.toHaveBeenCalled();
    expect(mock.moderate).not.toHaveBeenCalled();
    expect(mock.client).not.toHaveBeenCalled();
  });
});

describe("Anlam denetiminde model sınırı", () => {
  it("bozuk girdiyi iletmez, denetim aksarsa veya işaret varsa modeli çağırmaz", async () => {
    for (const bad of ["{", "null", "{}", '{"student":2}', JSON.stringify({ student: "a".repeat(901) })]) {
      expect(await readMeaning(MEANING_SYSTEM, bad)).toBeNull();
    }
    expect(mock.moderate).not.toHaveBeenCalled();
    for (const result of [{ flagged: ["flag"] }, { error: "timeout" }, { error: "failed" }, {}]) {
      mock.moderate.mockResolvedValueOnce(result);
      expect(await readMeaning(MEANING_SYSTEM, user)).toBeNull();
    }
    mock.moderate.mockRejectedValueOnce(new Error("offline"));
    expect(await readMeaning(MEANING_SYSTEM, user)).toBeNull();
    expect(mock.client).not.toHaveBeenCalled();
  });

  it("öğrenci metnini denetler ve yalnızca doğrulanabilir kanıtı kabul eder", async () => {
    expect(await assessMeaning(input, readMeaning)).toEqual({ correct: true, matched: [true] });
    expect(mock.moderate.mock.calls[0][0]).toBe(input.student);
    expect(mock.client).toHaveBeenCalledWith(expect.objectContaining({ timeout: 5000, maxRetries: 0 }));
    expect(mock.create).toHaveBeenCalledOnce();
    expect(mock.create.mock.calls[0][0]).toMatchObject({
      model: mock.env.OPENAI_STANDARD_MODEL, store: false, max_completion_tokens: 1536,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: MEANING_SYSTEM }, { role: "user", content: user }],
    });
    mock.create.mockResolvedValueOnce(response('{"correct":true}'));
    expect(await assessMeaning(input, readMeaning)).toBeNull();
  });

  it("yanıt eksikse, reddedildiyse veya sağlayıcı düştüyse puan üretmez", async () => {
    const text = JSON.stringify(evidence);
    for (const result of [response("{"), response("[]"), response(text, "length"), response(text, "stop", "refused"), { choices: [] }]) {
      mock.create.mockResolvedValueOnce(result);
      expect(await readMeaning(MEANING_SYSTEM, user)).toBeNull();
    }
    mock.create.mockRejectedValueOnce(new Error("offline"));
    expect(await readMeaning(MEANING_SYSTEM, user)).toBeNull();
    expect(mock.create).toHaveBeenCalledTimes(6);
  });

  it("ortak istemcinin otomatik yedek model geçişini de aynı çağrıda engeller", async () => {
    await readMeaning(MEANING_SYSTEM, user);
    const transport = mock.client.mock.calls[0][0].fetch as typeof fetch;
    mock.fetch.mockRejectedValueOnce(new Error("offline"));
    await expect(transport("https://test.invalid")).rejects.toThrow("offline");
    await expect(transport("https://test.invalid")).rejects.toThrow("meaning_single_request");
    expect(mock.fetch).toHaveBeenCalledOnce();
  });
});
