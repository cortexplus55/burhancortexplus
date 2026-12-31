import { expect, it, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { POST } from "@/app/api/learning/exam-prep/podcast/route";
import { podcastCacheKey } from "@/lib/learning/podcast-episode";

const auth = vi.hoisted(() => ({ withUser: vi.fn(), generate: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: auth.withUser,
  errorResponse: (status: number, code: string, body?: object) => Response.json({ code, ...body }, { status }),
}));
vi.mock("@/lib/learning/teacher-podcast-run", () => ({ runTeacherPodcast: auth.generate }));
vi.mock("@/lib/ai/inflight-share", () => ({ shareInFlight: (_key: string, run: () => unknown) => run() }));

const prepId = crypto.randomUUID(), topicId = crypto.randomUUID(), userId = crypto.randomUUID();
const label = "Fotosentez";
const chapters = [{ title: label, lines: [{ speaker: "ada", text: "Işık enerjisi kimyasal enerjiye dönüşür." }] }];

it.each(["checked", "plain"] as const)("hazırlık %s • kayıt tek başına teslim değildir", async variant => {
  for (const state of ["pending", "refunded", "renamed", "lost", "other", "wrong", "committed", "shared"]) {
    const slot = ["podcast", userId, prepId, topicId, "ozet", variant === "plain" ? "plain" : "check", "slot0"].join(":");
    const row = { user_id: state === "other" ? crypto.randomUUID() : userId, title: label, topic_label: label, topic_key: podcastCacheKey(label, variant), length: "ozet", chapters };
    const { service, calls, rpcCalls } = fakeSupabase(q => {
      if (q.table === "exam_preps") return { data: { id: prepId } };
      if (q.table === "exam_prep_topics") return { data: { id: topicId, label } };
      if (q.table === "exam_prep_podcasts") {
        if (has(q, "in", "topic_key")) return { data: [row] };
        return { data: has(q, "eq", "topic_key", row.topic_key) ? row : null };
      }
      if (q.table === "credit_reservations") {
        if (has(q, "like", "idempotency_key", slot + ":refunded:%")) return { data: state === "renamed" ? [{ id: "old" }] : [] };
        if (!has(q, "eq", "idempotency_key", slot) || !has(q, "eq", "user_id", userId) || state === "lost") return { error: {} };
        return { data: ["renamed", "shared"].includes(state) ? null : {
          id: "r", amount: 15, ledger_key: "key", status: state === "wrong" ? "committed" : state,
        } };
      }
      if (q.table === "credit_ledger") return { data: { amount: 15, delta: state === "wrong" ? -14 : -15 } };
    });
    auth.withUser.mockResolvedValue({ ok: true, ctx: { userId, service } });
    const response = await POST(new Request("http://localhost/api/learning/exam-prep/podcast", {
      method: "POST", body: JSON.stringify({ prepId, topicId, length: "ozet", cacheOnly: true }),
    }));
    const body = await response.json();
    if (["committed", "shared"].includes(state)) {
      expect(response.status).toBe(200);
      expect(body).toMatchObject({ reused: true, chapters });
    } else {
      expect(response.status, state).toBe(409);
      expect(body).toMatchObject({ settlement: "pending" });
      expect(body).not.toHaveProperty("chapters");
    }
    expect(calls.every(q => q.op === "select")).toBe(true);
    expect(rpcCalls).toEqual([]);
    expect(auth.generate).not.toHaveBeenCalled();
  }
});
