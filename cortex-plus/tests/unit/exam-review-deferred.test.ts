import { expect, it, vi } from "vitest";
import { fakeSupabase } from "./helpers/query-recorder";
import { openLocalSession } from "@/lib/learning/node/local-session";
import { scoreAttempt } from "@/lib/learning/node/score";

const { charge, build } = vi.hoisted(() => ({ charge: vi.fn(), build: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/learning/node/open-charge", () => ({ chargeNodeOpen: charge }));
vi.mock("@/lib/learning/exam-local-session", () => ({ buildLocalSessionPayload: build }));
vi.mock("@/lib/learning/node/shared", () => ({ readWalletBalance: () => ({}) }));
vi.mock("@/lib/learning/node/payload", () => ({ publicPayloadForUser: (_s: unknown, _u: unknown, payload: unknown) => payload }));
vi.mock("@/lib/api/guards", () => ({ errorResponse: (status: number) => Response.json({}, { status }) }));

it.each([true, false])("K030 · ertelenen tek soru beş soruluk üretim veya kredi çağırmaz, kayıt başarısı %s", async saved => {
  const mockReview = { examId: "e", firstQuestionId: "q" };
  const db = fakeSupabase(() => saved ? { data: { id: "attempt" } } : { error: "offline" });
  const result = await openLocalSession({
    service: db.service, userId: "u", prepId: "p", nodeId: "n", prep: {}, kind: "focused",
    node: { status: "ready", session_meta: { adaptiveReason: "mock", mockReview } },
  } as unknown as Parameters<typeof openLocalSession>[0], {
    title: "Pratik", topicLabel: "İvme", topic: null, clientRequestId: undefined,
  } as Parameters<typeof openLocalSession>[1]);
  expect(result).toBeInstanceOf(Response);
  expect((result as Response).status).toBe(saved ? 200 : 500);
  expect(charge).not.toHaveBeenCalled();
  expect(build).not.toHaveBeenCalled();
  if (saved) {
    const answer = await (result as Response).json();
    expect(answer.payload).toMatchObject({ mockReview, type: "practice_empty" });
    expect(scoreAttempt("focused", answer.payload, {}, true)).toMatchObject({ score: 0, total: 0 });
  }
});
