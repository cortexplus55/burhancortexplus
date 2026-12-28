import { expect, it, vi } from "vitest";
import { fakeSupabase } from "./helpers/query-recorder";
import { openLocalSession } from "@/lib/learning/node/local-session";
import { completeAction } from "@/lib/learning/node/complete";
import { scoreAttempt } from "@/lib/learning/node/score";

const { charge, build } = vi.hoisted(() => ({ charge: vi.fn(), build: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/learning/node/open-charge", () => ({ chargeNodeOpen: charge }));
vi.mock("@/lib/learning/exam-local-session", () => ({ buildLocalSessionPayload: build }));
vi.mock("@/lib/learning/node/shared", () => ({ NODE_MAX_DURATION_SECONDS: 300, readWalletBalance: () => ({}) }));
vi.mock("@/lib/learning/node/payload", () => ({ publicPayloadForUser: (_s: unknown, _u: unknown, payload: unknown) => payload }));
vi.mock("@/lib/api/guards", () => ({ errorResponse: (status: number) => Response.json({}, { status }) }));

const mockReview = { examId: "e", firstQuestionId: "q" };
const session_meta = { adaptiveReason: "mock", mockReview };

it("K030 · tekrar açıldığında bile deneme, ödeme ve üretim oluşturmadan yalnız bağlantıyı verir", async () => {
  const db = fakeSupabase(() => ({ error: "offline" }));
  for (const status of ["ready", "skipped", "done"]) {
    const result = await openLocalSession({
      service: db.service, userId: "u", prepId: "p", nodeId: "n", prep: {}, kind: "focused",
      node: { status, session_meta },
    } as unknown as Parameters<typeof openLocalSession>[0], {
      title: "Pratik", topicLabel: "İvme", topic: null, clientRequestId: undefined,
    } as Parameters<typeof openLocalSession>[1]);
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(200);
    const answer = await (result as Response).json();
    expect(answer.attemptId).toBeUndefined();
    expect(answer.payload).toMatchObject({ mockReview, type: "practice_empty" });
    expect(scoreAttempt("focused", answer.payload, {}, true)).toMatchObject({ score: 0, total: 0 });
  }
  expect(charge).not.toHaveBeenCalled();
  expect(build).not.toHaveBeenCalled();
  expect(db.calls).toHaveLength(0);
  expect(db.rpcCalls).toHaveLength(0);
});

it.each([true, false])("K030 · eski oturumdan gelen tamamla da ödül veya ilerleme yazamaz, düğümde işaret %s", async marked => {
  const db = fakeSupabase(() => ({ data: {
    id: "old", status: "active", payload: { type: "practice_empty", mockReview },
  } }));
  const result = await completeAction({
    service: db.service, userId: "u", prepId: "p", nodeId: "n", prep: {}, kind: "focused",
    node: { status: "ready", session_meta: marked ? session_meta : null },
    parsed: { data: { attemptId: "old", answers: { 0: "foo" } } },
  } as unknown as Parameters<typeof completeAction>[0]);
  expect(result.status).toBe(409);
  expect(db.calls.filter(c => c.op !== "select")).toHaveLength(0);
  expect(db.rpcCalls).toHaveLength(0);
});
