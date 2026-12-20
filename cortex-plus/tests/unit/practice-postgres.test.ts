import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildDataExport } from "@/lib/privacy/data-export";
import { localDatabase, practiceRoot } from "@/lib/learning/local-practice/gate";
import { practiceSchema, view, type Checkpoint } from "@/lib/learning/local-practice/contract";
import { readDatabase, writeDatabase } from "@/lib/learning/local-practice/postgres";
import { fakeSupabase, has } from "./helpers/query-recorder";
import lessons from "../fixtures/lesson-practice.json";

const runId = randomUUID();
const p = practiceSchema.parse({ ...lessons[0], userId: randomUUID(), prepId: randomUUID(), nodeId: randomUUID(),
  documentId: randomUUID(), topicId: randomUUID(), attemptId: randomUUID(), generationId: randomUUID() });
const apply: Checkpoint = { phase: "apply", revision: 2, answers: {} };
const command = { requestId: randomUUID(), revision: 2, action: "submit" as const, text: "Kırmızı ışık yansır." };
const turns = [
  { phase: "example", revision: 1, at: 1000 },
  { phase: "apply", revision: 2, at: 2000 },
  { phase: "result", revision: 3, at: 3000, answer: "apply", correct: true, dueAt: 86403000, available: false },
];

function api() {
  const fake = fakeSupabase(() => ({ data: [] }));
  return { ...fake, service: fake.service as unknown as SupabaseClient };
}
beforeEach(() => {
  for (const key of ["VERCEL", "VERCEL_ENV", "E2E_FIXTURE"]) vi.stubEnv(key, "");
  vi.stubEnv("CORTEX_LOCAL_PRACTICE_DB", "postgres");
  vi.stubEnv("CORTEX_LOCAL_PRACTICE", runId);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:3177");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "local-test-only");
  vi.stubEnv("SUPABASE_SECRET_KEY", "local-test-only");
});
afterEach(() => { vi.unstubAllEnvs(); });

it("veritabanı ayarı tek başına yetki vermez, bilinmeyen ayar dosyaya düşmez", async () => {
  const fake = api();
  vi.stubEnv("CORTEX_LOCAL_PRACTICE", undefined);
  expect(localDatabase()).toBeFalsy();
  await expect(readDatabase(fake.service, p)).rejects.toThrow("practice_closed");
  vi.stubEnv("CORTEX_LOCAL_PRACTICE", runId);
  vi.stubEnv("CORTEX_LOCAL_PRACTICE_DB", "other");
  expect(practiceRoot()).toBeNull();
  vi.stubEnv("CORTEX_LOCAL_PRACTICE_DB", "postgres");
  vi.stubEnv("VERCEL_ENV", "production");
  expect(localDatabase()).toBeFalsy();
  expect(fake.rpcCalls).toEqual([]);
});

it("yalnız sunucunun değerlendirdiği ölçüt gider, metin veya tarih gitmez", async () => {
  const fake = api();
  fake.setRpcResult({ data: { turns: [...turns.slice(0, 2), {
    phase: "repair", revision: 3, at: 3000, answer: "apply", correct: false, point: 0,
  }] } });
  expect(await writeDatabase(fake.service, p, apply, command)).toMatchObject({ phase: "repair", feedback: p.repairs[0].text });
  expect(fake.rpcCalls).toHaveLength(1);
  expect(fake.rpcCalls[0]).toMatchObject({ name: "lesson_practice_turn", args: {
    p_identity: { userId: p.userId, documentId: p.documentId, generationId: p.generationId, conceptId: p.conceptId },
    p_command: { correct: false, point: 0, hash: expect.stringMatching(/^[0-9a-f]{64}$/) },
  } });
  const sent = JSON.stringify(fake.rpcCalls);
  for (const s of [runId, command.text, p.transfer.check.prompt, "expectedPoints", "dueAt", "completedAt"]) expect(sent).not.toContain(s);
  expect(await writeDatabase(fake.service, p, apply, { ...command, text: "Bilmiyorum." })).toBe("unclear");
  expect(fake.rpcCalls).toHaveLength(1);
});

it("istemci saati ve dosya saati vadenin önüne geçemez", async () => {
  const fake = api();
  fake.setRpcResult({ data: { turns } });
  const state = (await readDatabase(fake.service, p))!;
  expect(view(p, state, Number.MAX_SAFE_INTEGER)).toMatchObject({ phase: "result" });
  fake.setRpcResult({ data: { turns: turns.map((t) => t.dueAt ? { ...t, available: true } : t) } });
  expect(view(p, (await readDatabase(fake.service, p))!, 0)).toMatchObject({ phase: "transfer", prompt: p.transfer.check.prompt });
});

it("kayıt kesintisi ve kopuk sürüm dizisi başarı sayılmaz", async () => {
  const fake = api();
  fake.setRpcResult({ error: { code: "unavailable" } });
  await expect(writeDatabase(fake.service, p, apply, command)).rejects.toThrow("practice_unavailable");
  fake.setRpcResult({ data: { turns: turns.slice(1) } });
  await expect(readDatabase(fake.service, p)).rejects.toThrow("invalid_sequence");
  fake.setRpcResult({ data: { error: "conflict" } });
  expect(await writeDatabase(fake.service, p, apply, command)).toBe("conflict");
});

it("kişisel veri çıktısında sadece sahibinin özet alanları istenir, kapalıyken sorgu yapılmaz", async () => {
  const fake = api();
  await buildDataExport(fake.service, p.userId);
  const rows = fake.calls.filter((c) => c.table === "lesson_practice_turns");
  expect(rows).toHaveLength(1);
  expect(has(rows[0], "eq", "user_id", p.userId)).toBe(true);
  expect(rows[0].columns).toBe("exam_prep_id,topic_id,concept_id,phase,answer_kind,correct,occurred_at,due_at");
  vi.stubEnv("CORTEX_LOCAL_PRACTICE_DB", undefined);
  await buildDataExport(fake.service, p.userId);
  expect(fake.calls.filter((c) => c.table === "lesson_practice_turns")).toHaveLength(1);
});
