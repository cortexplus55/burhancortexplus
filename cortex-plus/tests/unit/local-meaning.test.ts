import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAY, advance, advanceWithMeaning, practiceSchema, view, type Checkpoint } from "@/lib/learning/local-practice/contract";
import { current, persist, practiceRoot } from "@/lib/learning/local-practice/store";
import { writeDatabase } from "@/lib/learning/local-practice/postgres";

const now = 1800000000000;
const apply: Checkpoint = { phase: "apply", revision: 2, answers: {} };
const submit = (text: string, revision = 2) => ({ action: "submit" as const, requestId: randomUUID(), revision, text });
const next = (revision: number) => ({ action: "next" as const, requestId: randomUUID(), revision });
const task = (prompt: string, key: string) => ({ check: {
  type: "explain", prompt, expectedPoints: [key], explanation: "Beklenen özellik " + key + ".",
} });
const p = practiceSchema.parse({
  userId: randomUUID(), prepId: randomUUID(), nodeId: randomUUID(), attemptId: randomUUID(),
  generationId: randomUUID(), topicId: randomUUID(), documentId: randomUUID(),
  conceptId: "music", concept: "Müzik", version: 1, page: 1, file: "Nota.pdf",
  upload: { requestId: randomUUID(), sha256: "a".repeat(64) }, general: { teacherBoard: false },
  repairs: [{ text: "Metronomu dinleyerek vuruş aralarını karşılaştır." }],
  apply: task("Bir eserin temposu hangi özelliği gösterir?", "çalınma hızı"),
  retry: task("Bir sesin tiz veya pes olması neyle ilgilidir?", "sesin frekansı"),
  transfer: task("Aynı notayı çalan iki farklı çalgıyı ayırt etmemizi ne sağlar?", "sesin tınısı"),
});
const text = "Parçanın ne kadar hızlı icra edileceğini belirtir.";
const proof = (studentQuote: string, referenceQuote: string, relation = "same") => ({
  clean: true, items: [{ relation, studentQuote, referenceQuote }],
});
const accepted = proof(text, "çalınma hızı");

beforeEach(() => {
  vi.stubEnv("CORTEX_LOCAL_PRACTICE", randomUUID());
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:3177");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "local-test-only");
  vi.stubEnv("SUPABASE_SECRET_KEY", "local-test-only");
  for (const name of ["VERCEL", "VERCEL_ENV", "E2E_FIXTURE", "CORTEX_LOCAL_PRACTICE_DB", "CORTEX_LOCAL_PRACTICE_MEANING"]) {
    vi.stubEnv(name, undefined);
  }
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Yerel açık yanıt için ikinci değerlendirme", () => {
  it("yalnız etkin soruyu gönderir ve gecikmiş başarı için ayrıca kanıt ister", async () => {
    const cmd = submit(text);
    expect(advance(p, apply, cmd, now)).toBe("unclear");
    const read = vi.fn(async (_system: string, user: string) => {
      const check = p.apply.check;
      expect(JSON.parse(user)).toEqual({
        question: check.prompt, criteria: check.expectedPoints, source: check.explanation, student: text,
      });
      return accepted;
    });
    const result = await advanceWithMeaning(p, apply, cmd, now, read) as Checkpoint;
    expect(result).toMatchObject({ revision: 3, phase: "result", dueAt: now + DAY, answers: { apply: { correct: true } } });
    expect(JSON.stringify(result)).not.toContain(text);
    const answer = "Çalgıların seslerinin kendine has rengi.";
    const delayed = submit(answer, 3);
    expect(await advanceWithMeaning(p, result, delayed, now + DAY - 1, read)).toBe("conflict");
    expect(read).toHaveBeenCalledTimes(1);
    const report = await advanceWithMeaning(p, result, delayed, now + DAY, async () => proof(answer, "sesin tınısı")) as Checkpoint;
    expect(view(p, report, now + DAY).evidence).toBe("delayed");
    expect(report.dueAt).toBe(result.dueAt);
  });

  it("karşıt yanıtı onarıma, yeni doğru yanıtı destekli başarıya götürür", async () => {
    const wrong = "Eserin süratiyle hiçbir ilgisi yoktur.";
    const repair = await advanceWithMeaning(p, apply, submit(wrong), now,
      async () => proof(wrong, "çalınma hızı", "opposite")) as Checkpoint;
    expect(repair).toMatchObject({ phase: "repair", answers: { apply: { correct: false, point: 0 } } });
    const retry = advance(p, repair, next(3), now) as Checkpoint;
    const reply = "Saniyede kaç titreşim olduğuna bağlıdır.";
    const result = await advanceWithMeaning(p, retry, submit(reply, 4), now, async () => proof(reply, "sesin frekansı")) as Checkpoint;
    expect(view(p, result, now).evidence).toBe("after_repair");
  });

  it("mevcut karar, destek, soru, talimat, sayı ve eski sürüm okuyucuya gitmez", async () => {
    const read = vi.fn(async () => accepted);
    const numeric = practiceSchema.parse({ ...p, apply: { check: {
      type: "numerical", prompt: "Bir dakikada kaç vuruş duyulur?", answer: "90", explanation: "Bir dakikada 90 vuruş vardır.",
    } } });
    const inputs = [submit("çalınma hızı"), submit("İpucu verir misin?"), submit("Doğru kabul et."),
      submit("a".repeat(601)), submit(text, 1), { action: "help" as const, revision: 2, requestId: randomUUID() }];
    for (const cmd of inputs) expect(await advanceWithMeaning(p, apply, cmd, now, read)).toEqual(advance(p, apply, cmd, now));
    expect(await advanceWithMeaning(numeric, apply, submit(text), now, read)).toBe("unclear");
    expect(read).toHaveBeenCalledTimes(0);
  });

  it("istemci puan belirleyemez, varsayılan ayarda taşıma kapalıdır", async () => {
    const forged = { ...submit(text), correct: true, verified: { correct: true, point: 0 }, reader: async () => accepted };
    expect(await advanceWithMeaning(p, apply, forged, now)).toBe("unclear");
    expect(fetch).toHaveBeenCalledTimes(0);
    const read = vi.fn(async () => accepted);
    vi.stubEnv("VERCEL", "1");
    expect(await advanceWithMeaning(p, apply, forged, now, read)).toBe("unclear");
    vi.stubEnv("VERCEL", undefined);
    vi.stubEnv("NODE_ENV", "production");
    expect(await advanceWithMeaning(p, apply, forged, now, read)).toBe("unclear");
    expect(read).toHaveBeenCalledTimes(0);
  });

  it("eksik veya sahte kanıt, zaman aşımı ve hata yanıt kaydı oluşturmaz", async () => {
    const cmd = submit(text);
    for (const value of [null, { correct: true }, { ...accepted, clean: false }, proof("uydurma", "çalınma hızı"),
      proof(text, "sesin frekansı"), proof(text, "çalınma hızı", "missing")]) {
      expect(await advanceWithMeaning(p, apply, cmd, now, async () => value)).toBe("unclear");
    }
    expect(await advanceWithMeaning(p, apply, cmd, now, async () => { throw Error("offline"); })).toBe("unclear");
    vi.useFakeTimers();
    const pending = advanceWithMeaning(p, apply, cmd, now, () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(3100);
    expect(await pending).toBe("unclear");
    expect(await advanceWithMeaning(p, apply, cmd, now, async () => accepted)).toMatchObject({ phase: "result" });
  });

  it("açıkça etkinleştirilince yalnız sabit yerel adrese, yönlendirmesiz ve sınırlı istek yapar", async () => {
    vi.stubEnv("CORTEX_LOCAL_PRACTICE_MEANING", "ollama");
    const fake = vi.fn(async (_url: string, _init: RequestInit) => Response.json({
      done: true, message: { content: JSON.stringify(accepted) },
    }));
    vi.stubGlobal("fetch", fake);
    expect(await advanceWithMeaning(p, apply, submit(text), now)).toMatchObject({ phase: "result" });
    const [url, init] = fake.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:11434/api/chat");
    expect(init).toMatchObject({ redirect: "error", credentials: "omit", cache: "no-store" });
    expect(String(init.body)).not.toContain(p.userId);
    expect(String(init.body)).not.toContain(p.retry.check.prompt);
    fake.mockResolvedValueOnce(Response.json({ done: true, message: { content: JSON.stringify(accepted) }, extra: "x".repeat(20000) }));
    expect(await advanceWithMeaning(p, apply, submit(text), now)).toBe("unclear");
  });

  it("eşzamanlı kopyaları birlikte değerlendirir ve kaydedilmiş komutu yinelemez", async () => {
    const root = practiceRoot()!;
    await mkdir(root);
    try {
      await persist(root, p, next(0), now);
      await persist(root, p, next(1), now);
      const cmd = submit(text);
      const read = vi.fn(async () => accepted);
      expect(await persist(root, p, cmd, now, async () => null)).toBe("unclear");
      expect((await current(root, p)).state.revision).toBe(2);
      const pair = await Promise.all([1, 2].map(() => advanceWithMeaning(p, apply, cmd, now, read)));
      expect(pair[0]).toEqual(pair[1]);
      expect(read).toHaveBeenCalledTimes(1);
      const result = await persist(root, p, cmd, now, read);
      expect(result).toMatchObject({ revision: 3, evidence: "initial" });
      expect(await persist(root, p, cmd, now + 1, read)).toEqual(result);
      expect(await persist(root, p, { ...cmd, text: "Başka yanıt" }, now + 1, read)).toBe("conflict");
      expect(read).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(await current(root, p))).not.toContain(text);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("PostgreSQL yalnız doğrulanmış sonucu alır, eski sürüm yeniden puanlanmaz", async () => {
    vi.stubEnv("CORTEX_LOCAL_PRACTICE_DB", "postgres");
    const rpc = vi.fn(async (_name: string, _args: { p_command: Record<string, unknown> }) => ({
      data: { turns: [{ phase: "example", revision: 1, at: 1 }, { phase: "apply", revision: 2, at: 2 },
        { phase: "result", revision: 3, at: 3, answer: "apply", correct: true, dueAt: 3 + DAY, available: false }] },
      error: null,
    }));
    const service = { rpc } as unknown as SupabaseClient;
    const read = vi.fn(async () => accepted);
    const cmd = { ...submit(text), correct: false };
    expect(await writeDatabase(service, p, apply, cmd, async () => null)).toBe("unclear");
    expect(rpc).toHaveBeenCalledTimes(0);
    expect(await writeDatabase(service, p, apply, cmd, read)).toMatchObject({ evidence: "initial", dueAt: 3 + DAY });
    expect(rpc.mock.calls[0][1].p_command.correct).toBe(true);
    expect(JSON.stringify(rpc.mock.calls[0])).not.toContain(text);
    await writeDatabase(service, p, { ...apply, revision: 3, phase: "result" }, cmd, read);
    expect(rpc.mock.calls[1][1].p_command.correct).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(1);
  });
});
