import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shortExamScope } from "@/lib/learning/mock-exam/short-scope";

const prepId = "e78c3025-864a-4184-ae4e-bc0000000001";
const pool = vi.hoisted(() => vi.fn());
const durable = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/guards", () => ({
  withUser: async () => ({ ok: true, ctx: { service: fixture(), userId: "u" } }),
  errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));
vi.mock("@/lib/ai/generate", () => ({ isPremiumUser: async () => true }));
vi.mock("@/lib/auth/roles", () => ({ isAdminUser: async () => false }));
vi.mock("@/lib/learning/mock-exam/pool-exam", () => ({ tryPoolMockExam: pool }));
vi.mock("@/lib/learning/mock-exam-durable", () => ({ startDurableMockExam: durable }));
vi.mock("@/lib/learning/mock-exam/fallback-exam", () => ({
  hasInFlightMockBuild: async () => false, mockExamSpecKey: () => "key",
  recoverStaleMockBuilds: async () => ({ kind: "none" }),
}));
import { POST } from "@/app/api/learning/exam-prep/mock-exam/route";

function fixture(options: { completed?: boolean; failed?: boolean } = {}) {
  const done = { kind: "lesson", status: "done", exam_prep_id: prepId };
  const tables: Record<string, Record<string, unknown>[]> = {
    exam_preps: [{ id: prepId, user_id: "u", intro_deferred_at: "2026-12-27",
      intro_completed_at: options.completed ? "2026-12-28" : null }],
    exam_prep_topics: [
      { id: "a", label: "Oranlar", document_topic_node_id: "pdf-a" },
      { id: "b", label: "Üslü sayılar" }, { id: "c", label: "Olasılık" },
      { id: "d", label: "İşlem" }, { id: "e", label: "İşlem" },
      { id: "f", label: "Kümeler" }, { id: "g", label: "Mantık" },
    ].map(topic => ({ ...topic, exam_prep_id: prepId })),
    exam_prep_nodes: [
      { ...done, session_meta: { topicId: "pdf-a" } },
      { ...done, session_meta: { topicId: "a" } },
      { ...done, session_meta: { topicId: "b" } },
      { ...done, session_meta: { topicTitle: "Olasılık" } },
      { ...done, session_meta: { topicTitle: "İşlem" } },
      { ...done, session_meta: { topicId: "other", topicTitle: "Kümeler" } },
      { ...done, status: "skipped", session_meta: { topicId: "f" } },
      { ...done, kind: "quiz", session_meta: { topicId: "g" } },
      { ...done, exam_prep_id: "other", session_meta: { topicId: "g" } },
    ],
  };
  return {
    from(table: string) {
      let rows = tables[table];
      const base = {
        select: () => base,
        eq: (col: string, value: string) => { rows = rows.filter(row => row[col] === value); return base; },
        order: () => base,
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => void) => resolve({ data: rows, error:
          options.failed && table === "exam_prep_nodes" ? { code: "timeout" } : null }),
      };
      return base;
    },
  } as unknown as SupabaseClient;
}

describe("K021 · tanı ertelendiğinde kısa denemenin kapsamı", () => {
  it("iki kimlik biçimi ve tekil eski ad eşleşir, atlanan ders, başka hazırlık ve sınav yeterli değildir", async () => {
    expect(await shortExamScope(fixture(), "u", { prepId })).toEqual(["a", "b", "c"]);
    expect(await shortExamScope(fixture(), "u", { prepId, scope: "topics", topicIds: ["g", "b"] })).toEqual(["b"]);
    expect(await shortExamScope(fixture(), "u", { prepId, scope: "topics", topicIds: ["f"] })).toEqual([]);
  });
  it("tanı tamamlanınca kısıt kalkar", async () => {
    expect(await shortExamScope(fixture({ completed: true }), "u", { prepId })).toBeNull();
  });
  it("başkasının planı ve okunamayan ilerleme tüm sınava dönmez", async () => {
    await expect(shortExamScope(fixture(), "other", { prepId })).rejects.toThrow("short_scope_unavailable");
    await expect(shortExamScope(fixture({ failed: true }), "u", { prepId })).rejects.toThrow("short_scope_unavailable");
  });
});

it("K021 · eski istemci tümünü istese de havuz ve işçi yalnız çalışılan konuları alır", async () => {
  const post = (fields: object) => POST(new Request("http://localhost/api/learning/exam-prep/mock-exam", {
    method: "POST", body: JSON.stringify({ prepId, preset: "short", ...fields }),
  }));
  pool.mockResolvedValue(null);
  durable.mockResolvedValue({ ok: false, status: 409, error: "operation_in_progress" });
  for (const topicIds of [[], ["82e24d2c-abaa-46b9-bf34-44f4afec213b"]]) {
    expect((await post({ scope: "topics", topicIds })).status).toBe(400);
  }
  expect(pool).not.toHaveBeenCalled();
  expect(durable).not.toHaveBeenCalled();
  expect((await post({ scope: "all" })).status).toBe(409);
  for (const effect of [pool, durable]) {
    expect(effect).toHaveBeenCalledTimes(1);
    expect(effect.mock.calls[0][0]).toMatchObject({ scope: "topics", topicIds: ["a", "b", "c"] });
  }
  await post({ preset: "real", scope: "all" });
  expect(pool.mock.calls[1][0]).toMatchObject({ scope: "all", preset: "real" });
});
