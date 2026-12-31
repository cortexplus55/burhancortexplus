import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { addMockRemediation } from "@/lib/learning/mock-exam/prep-writeback";
import { fakeSupabase } from "./helpers/query-recorder";

vi.mock("server-only", () => ({}));

it.each([
  ["23505", "exam_nodes_open_mock_review_key", "existing"],
  ["23505", "some_other_unique_key", "failed"],
  ["08006", "connection failure", "failed"],
])("K030 · aynı soruya ikinci istek ve diğer hatalar ayrılır (%s, %s)", async (code, message, status) => {
  const db = fakeSupabase(() => ({ data: [
    { id: "n", kind: "written_exam", status: "done", sort_order: 1, day_index: 1, session_meta: {} },
  ] }));
  db.setRpcResult({ error: { code, message } });
  const mockReview = { examId: "e", firstQuestionId: "q" };
  expect(await addMockRemediation(db.service as never, {
    prepId: "p", topic: { topicId: null, topicLabel: "Oran" }, mockReview,
  })).toBe(status);
  expect(db.rpcCalls[0]).toMatchObject({ name: "exam_path_insert_after", args: {
    p_kind: "focused", p_session_meta: { adaptiveReason: "mock", mockReview },
  } });
});

it("K030 · aynı hazırlık ve soruda tek açık tekrar, bağımsız planlar ve eski kayıtlar korunur", async () => {
  const db = new PGlite();
  const script = (folder: string) => readFileSync("supabase/" + folder + "/20261228210000_unique_exam_review.sql", "utf8");
  try {
    await db.exec("create table public.exam_prep_nodes (exam_prep_id text, kind text, status text, session_meta jsonb)");
    const insert = (prep: string, question: string, status = "locked") => db.query(
      "insert into exam_prep_nodes values ($1, 'focused', $2, $3::jsonb)",
      [prep, status, JSON.stringify({ adaptiveReason: "mock", mockReview: { examId: "e", firstQuestionId: question } })],
    );
    await db.exec(script("migrations"));
    await db.exec(script("migrations"));
    await insert("p", "q");
    await expect(insert("p", "q", "ready")).rejects.toMatchObject({ code: "23505" });
    await insert("p", "r");
    await insert("p2", "q");
    await insert("p", "q", "done");
    await db.exec("insert into exam_prep_nodes select 'p','focused','ready','{}'::jsonb from generate_series(1,2)");
    await db.exec("update exam_prep_nodes set status='done' where status='locked'");
    await insert("p", "q");
    await db.exec(script("rollback"));
    await insert("p", "q");
    expect((await db.query("select count(*)::integer as n from exam_prep_nodes")).rows).toEqual([{ n: 8 }]);
  } finally { await db.close(); }
}, 30000);
