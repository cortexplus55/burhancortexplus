import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { stepKeyedNodes } from "@/lib/learning/exam-prep-reschedule-apply";
import { stepKeyForNode, stepKeyUpdates } from "@/lib/learning/step-key";

/*
  Hazırlık Motoru Aşama 2 (12 Aralık 2026): kalıcı adım anahtarı. Yeniden planlama bekleyen adımı silip yeniden
  yazmak yerine aynı iş anahtarlı düğümü yerinde günceller; tamamlanmış adımların durumu ve kilit sırası korunur,
  plandan düşen bitmemiş adım arşive kopyalanır. Göç gerçek PostgreSQL'de (PGlite).
*/

const ROOT = path.resolve(__dirname, "../..");
const MIGRATION = readFileSync(path.join(ROOT, "supabase/migrations/20261212130000_step_keys.sql"), "utf8");

const USER = "11111111-1111-4111-8111-111111111111";
const PREP = "22222222-2222-4222-8222-222222222222";

function meta(topicId: string, role: string, extra: Record<string, unknown> = {}) {
  return { topicId, role, calendarDate: "2026-12-20", ...extra };
}

describe("adım anahtarı (saf)", () => {
  it("anahtar tarihten bağımsız; uyarlamalı ve kimliksiz adımda yok", () => {
    const a = stepKeyForNode("lesson", meta("t1", "learn"));
    const b = stepKeyForNode("lesson", { ...meta("t1", "learn"), calendarDate: "2027-01-05" });
    expect(a).toBe("t1:learn:lesson:0");
    expect(b).toBe(a);
    expect(stepKeyForNode("quiz", meta("t1", "practice", { practiceVariant: 1 }))).toBe("t1:practice:quiz:0:v1");
    expect(stepKeyForNode("focused", { ...meta("t1", "practice"), adaptive: "low" })).toBeNull();
    expect(stepKeyForNode("lesson", {})).toBeNull();
    expect(stepKeyUpdates([{ id: "a", kind: "lesson", session_meta: meta("t1", "learn") }, { id: "b", kind: "lesson", session_meta: {} }])).toEqual([
      { id: "a", step_key: "t1:learn:lesson:0" },
    ]);
  });

  it("taslaklar bekleyen düğümlerle eşlenir; her düğüm bir kez; anahtarsız taslak yeni düğüm", () => {
    const pending = [
      { id: "p-quiz", kind: "quiz" as const, sort_order: 5, status: "locked", session_meta: meta("t2", "practice") },
      { id: "p-lesson", kind: "lesson" as const, sort_order: 4, status: "ready", session_meta: meta("t2", "learn") },
    ];
    const drafts = [
      { kind: "lesson", title: "Ders", day_index: 2, sort_order: 10, session_meta: { ...meta("t2", "learn"), calendarDate: "2026-12-22" } },
      { kind: "lesson", title: "Ders", day_index: 3, sort_order: 11, session_meta: meta("t2", "learn") },
      { kind: "podcast", title: "Podcast", day_index: 3, sort_order: 12, session_meta: { topicId: "t2" } },
      { kind: "quiz", title: "Test", day_index: 3, sort_order: 13, session_meta: meta("t2", "practice") },
    ];
    const keyed = stepKeyedNodes(drafts, pending);
    expect(keyed.map((node) => node.reuse_id ?? null)).toEqual(["p-lesson", null, null, "p-quiz"]);
    expect(keyed[2].step_key).toBeNull();
    expect(keyed[0].step_key).toBe("t2:learn:lesson:0");
  });
});

describe("göç: upsert_exam_prep_schedule (gerçek PostgreSQL)", () => {
  const db = new PGlite();
  const ids = { done: [] as string[], pending: [] as string[] };

  beforeAll(async () => {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.exam_preps (
        id uuid PRIMARY KEY, user_id uuid NOT NULL, schedule_v2 jsonb, exam_date date, daily_minutes integer,
        study_days jsonb, hard_topics_self jsonb, learning_preferences jsonb);
      CREATE TABLE public.exam_prep_nodes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), exam_prep_id uuid NOT NULL REFERENCES public.exam_preps(id) ON DELETE CASCADE,
        kind text NOT NULL, title text NOT NULL, day_index integer NOT NULL DEFAULT 1, sort_order integer NOT NULL DEFAULT 0,
        status text NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'ready', 'done', 'skipped')),
        session_meta jsonb NOT NULL DEFAULT '{}'::jsonb);
      CREATE TABLE public.exam_prep_node_attempts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), node_id uuid NOT NULL REFERENCES public.exam_prep_nodes(id));`);
    await db.exec(MIGRATION);
    await db.exec(MIGRATION); // iki kez çalışmak zararsız
  });
  afterAll(() => db.close());

  beforeEach(async () => {
    await db.exec("DELETE FROM public.exam_prep_node_attempts; DELETE FROM public.exam_prep_nodes; DELETE FROM public.exam_prep_nodes_archive; DELETE FROM public.exam_preps;");
    await db.query("INSERT INTO public.exam_preps (id, user_id, schedule_v2) VALUES ($1, $2, $3)", [PREP, USER, { v: 1 }]);
    ids.done = [];
    ids.pending = [];
    // Üç tamamlanmış adım (biri denemeli), sonra üç bekleyen adım: ilki "ready", gerisi "locked".
    const rows: Array<[string, string, number, string, Record<string, unknown>]> = [
      ["lesson", "Ders 1", 0, "done", meta("t1", "learn")],
      ["quiz", "Test 1", 1, "done", meta("t1", "practice")],
      ["true_false", "D/Y 1", 2, "done", meta("t1", "practice")],
      ["lesson", "Ders 2", 3, "ready", meta("t2", "learn")],
      ["quiz", "Test 2", 4, "locked", meta("t2", "practice")],
      ["flashcards", "Kartlar 2", 5, "locked", meta("t2", "practice")],
    ];
    for (const [kind, title, sort, status, sessionMeta] of rows) {
      const { rows: inserted } = await db.query<{ id: string }>(
        "INSERT INTO public.exam_prep_nodes (exam_prep_id, kind, title, sort_order, status, session_meta) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
        [PREP, kind, title, sort, status, sessionMeta],
      );
      (status === "done" ? ids.done : ids.pending).push(inserted[0].id);
    }
    await db.query("INSERT INTO public.exam_prep_node_attempts (node_id) VALUES ($1)", [ids.done[0]]);
  });

  async function snapshot() {
    const { rows } = await db.query<{ id: string; sort_order: number; status: string; session_meta: unknown }>(
      "SELECT id, sort_order, status, session_meta FROM public.exam_prep_nodes WHERE exam_prep_id = $1",
      [PREP],
    );
    return rows;
  }

  async function upsert(nodes: unknown[], preserved: string[] = ids.done, expectedNodes?: unknown) {
    return db.query<{ ok: boolean }>(
      "SELECT public.upsert_exam_prep_schedule($1, $2, $3, $4, $5, $6, $7, $8) AS ok",
      [USER, PREP, { v: 1 }, JSON.stringify(expectedNodes ?? (await snapshot())), preserved, { v: 2 }, { exam_date: "2027-01-10", daily_minutes: 45, study_days: [1, 2, 3] }, JSON.stringify(nodes)],
    );
  }

  it("yeniden kurulumda tamamlanmış 3 adımın durumu ve kilit sırası korunur; bekleyen adım kimliğiyle kalır", async () => {
    const before = await snapshot();
    const doneBefore = before.filter((row) => ids.done.includes(row.id));
    const result = await upsert([
      { kind: "lesson", title: "Ders 2", day_index: 4, sort_order: 3, session_meta: { ...meta("t2", "learn"), calendarDate: "2026-12-24" }, step_key: "t2:learn:lesson:0", reuse_id: ids.pending[0] },
      { kind: "quiz", title: "Test 2", day_index: 5, sort_order: 4, session_meta: meta("t2", "practice"), step_key: "t2:practice:quiz:0", reuse_id: ids.pending[1] },
      { kind: "podcast", title: "Podcast 2", day_index: 5, sort_order: 5, session_meta: { topicId: "t2" }, step_key: null },
    ]);
    expect(result.rows[0].ok).toBe(true);

    const { rows } = await db.query<{ id: string; kind: string; sort_order: number; status: string; step_key: string | null; day_index: number }>(
      "SELECT id, kind, sort_order, status, step_key, day_index FROM public.exam_prep_nodes WHERE exam_prep_id = $1 ORDER BY sort_order, kind",
      [PREP],
    );
    // Üç bitmiş adım: aynı kimlik, aynı durum, aynı sıra.
    for (const done of doneBefore) {
      expect(rows.find((row) => row.id === done.id)).toMatchObject({ status: "done", sort_order: done.sort_order });
    }
    // Bekleyen ders ve test kimliğini korur (tarih yeni gün), ilk yazılan "ready", gerisi "locked".
    expect(rows.find((row) => row.id === ids.pending[0])).toMatchObject({ status: "ready", step_key: "t2:learn:lesson:0", day_index: 4 });
    expect(rows.find((row) => row.id === ids.pending[1])).toMatchObject({ status: "locked", step_key: "t2:practice:quiz:0" });
    const podcast = rows.find((row) => row.kind === "podcast")!;
    expect(podcast).toMatchObject({ status: "locked", step_key: null });
    expect(rows.map((row) => row.sort_order)).toEqual([0, 1, 2, 3, 4, 5]);
    // Plandan düşen kartlar silindi ama arşivde.
    expect(rows.some((row) => row.id === ids.pending[2])).toBe(false);
    const archive = await db.query<{ node_id: string; node: { kind: string; title: string } }>("SELECT node_id, node FROM public.exam_prep_nodes_archive");
    expect(archive.rows).toHaveLength(1);
    expect(archive.rows[0]).toMatchObject({ node_id: ids.pending[2], node: { kind: "flashcards", title: "Kartlar 2" } });
    const prep = await db.query<{ schedule_v2: unknown; daily_minutes: number }>("SELECT schedule_v2, daily_minutes FROM public.exam_preps WHERE id = $1", [PREP]);
    expect(prep.rows[0]).toEqual({ schedule_v2: { v: 2 }, daily_minutes: 45 });
  });

  it("korunan düğüm yeniden kullanılamaz; bayat düğüm anlık görüntüsü ya da başlanmış adımın silinmesi reddedilir", async () => {
    await expect(upsert([{ kind: "lesson", title: "x", day_index: 1, sort_order: 9, session_meta: {}, reuse_id: ids.done[1] }])).rejects.toThrow(/invalid_reuse_node/);
    await expect(upsert([], ids.done, [])).rejects.toThrow(/stale_nodes/);
    await expect(upsert([], ids.done.slice(1))).rejects.toThrow(/started_node_changed/);
    // Hiçbiri yarım iş bırakmadı.
    expect(await snapshot()).toHaveLength(6);
  });

  it("göç yalnız ekler; bugünkü işlev ve tarayıcı rolleri", async () => {
    const body = MIGRATION.replace(/--.*$/gm, "");
    expect(body).not.toMatch(/\bDROP\b|\bDELETE\s+FROM\s+public\.exam_prep_nodes_archive|replace_exam_prep_schedule/i);
    expect(body).toMatch(/ADD COLUMN IF NOT EXISTS step_key text/);
    await db.exec("SET ROLE authenticated");
    await expect(db.query("SELECT * FROM public.exam_prep_nodes_archive")).rejects.toThrow();
    await db.exec("RESET ROLE");
  });
});
