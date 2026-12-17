import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  computeTopicState,
  readTopicState,
  READY_SCORE,
  summarizeTopicStateShadow,
  WEAK_SPOT_PENALTY_CAP,
  type OpenWeakSpot,
} from "@/lib/learning/topic-state";
import { recomputePrepTopicStates, reportTopicStateShadow } from "@/lib/learning/topic-state-store";
import type { PolicyEvidence } from "@/lib/learning/mastery-policy";

/*
  Hazırlık Motoru Aşama 6 (17 Aralık 2026): tek hazırlık puanı, gölge mod. Bayrak `prep_engine_state` (kapalı).
  Puan: kaynak ağırlıklı, 14 günlük yarılanmalı ipucusuz doğruluk × kanıt payı − açık yanılgı cezası (10, en çok 30).
  Tek eşik 75 = hazır. Ekranlar eski ölçüyü göstermeye devam eder; günlük rapor iki ölçünün farkını sayar.
*/

const read = (path: string) => readFileSync(path, "utf8");
const NOW = new Date("2026-12-17T10:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

function answers(count: number, correct: boolean, opts: Partial<PolicyEvidence> & { days?: number } = {}): PolicyEvidence[] {
  return Array.from({ length: count }, (_, i) => ({
    sourceKind: opts.sourceKind ?? "quiz",
    correct,
    hintAssisted: opts.hintAssisted ?? false,
    isFirstAttempt: opts.isFirstAttempt ?? true,
    attemptId: opts.attemptId ?? `a${i % 2}`,
    createdAt: opts.createdAt ?? daysAgo(opts.days ?? 0),
  }));
}

const spot = (id: string, days = 0): OpenWeakSpot => ({ id, claim: `Yanılgı ${id}`, createdAt: daysAgo(days) });

describe("computeTopicState", () => {
  it("kanıt yoksa başlanmadı, puan 0", () => {
    const state = computeTopicState({ evidence: [], openWeakSpots: [], now: NOW });
    expect(state.status).toBe("not_started");
    expect(state.score).toBe(0);
  });

  it("yeterli kanıtla bütün doğrular hazır; tek açık yanılgı hazırı kapatır ve puanı düşürür", () => {
    const evidence = answers(10, true);
    expect(computeTopicState({ evidence, openWeakSpots: [], now: NOW })).toMatchObject({ score: 100, status: "ready" });
    const withSpot = computeTopicState({ evidence, openWeakSpots: [spot("m1")], now: NOW });
    expect(withSpot.score).toBe(90);
    expect(withSpot.status).toBe("studying");
    expect(withSpot.openWeakSpots).toEqual([{ id: "m1", claim: "Yanılgı m1", createdAt: daysAgo(0) }]);
  });

  it("az kanıtla 3/3 doğru hazır değildir (kanıt payı)", () => {
    const state = computeTopicState({ evidence: answers(3, true, { attemptId: "tek" }), openWeakSpots: [], now: NOW });
    expect(state.score).toBe(30);
    expect(state.status).toBe("studying");
    expect(state.accuracy).toBe(100);
  });

  it("eşik tam 75'te hazır, altında değil", () => {
    // 3 doğru + 1 yanlış (aynı ağırlık), kanıt yeterli: %75; son yanlış cezası 8 → 67. Ceza olmasın diye yanlış en eskide.
    const evidence = [...answers(1, false, { days: 3 }), ...answers(15, true)];
    const state = computeTopicState({ evidence, openWeakSpots: [], now: NOW });
    expect(state.score).toBeGreaterThanOrEqual(READY_SCORE);
    expect(state.status).toBe("ready");
    const low = computeTopicState({ evidence: [...answers(6, false, { days: 1 }), ...answers(10, true, { days: 1 })], openWeakSpots: [], now: NOW });
    expect(low.score).toBeLessThan(READY_SCORE);
    expect(low.status).toBe("studying");
  });

  it("14 günlük yarılanma: eski yanlışlar yeni doğruların yanında hafif sayılır", () => {
    const old = answers(5, false, { days: 56, attemptId: "eski" });
    const fresh = answers(5, true, { attemptId: "yeni" });
    const state = computeTopicState({ evidence: [...old, ...fresh], openWeakSpots: [], now: NOW });
    // 56 gün = 4 yarılanma: eski ağırlık 1/16. Doğruluk %94.
    expect(state.accuracy).toBe(94);
    const sameDay = computeTopicState({ evidence: [...answers(5, false, { attemptId: "eski" }), ...fresh], openWeakSpots: [], now: NOW });
    expect(sameDay.accuracy).toBeLessThan(state.accuracy);
  });

  it("kaynak ağırlığı: kart öz bildirimi testten hafif", () => {
    const quiz = computeTopicState({ evidence: [...answers(4, true), ...answers(4, false, { sourceKind: "quiz", days: 2 })], openWeakSpots: [], now: NOW });
    const cards = computeTopicState({ evidence: [...answers(4, true), ...answers(4, false, { sourceKind: "card_hard", days: 2 })], openWeakSpots: [], now: NOW });
    expect(cards.accuracy).toBeGreaterThan(quiz.accuracy);
  });

  it("yanılgı cezası 30'da durur; liste en yeni beşi taşır, sayı hepsini", () => {
    const spots = Array.from({ length: 7 }, (_, i) => spot(`m${i}`, i));
    const state = computeTopicState({ evidence: answers(10, true), openWeakSpots: spots, now: NOW });
    expect(state.score).toBe(100 - WEAK_SPOT_PENALTY_CAP);
    expect(state.openWeakSpots.map((s) => s.id)).toEqual(["m0", "m1", "m2", "m3", "m4"]);
    expect(state.openWeakSpotCount).toBe(7);
  });

  it("kayıttan okuma ve bozuk satır", () => {
    expect(readTopicState({ score: 82, status: "ready", open_weak_spots: [], evidence_count: 12, accuracy: 90 })).toMatchObject({ score: 82, status: "ready", evidenceCount: 12 });
    expect(readTopicState({ score: 82, status: "bilinmiyor" })).toBeNull();
    expect(readTopicState(null)).toBeNull();
  });
});

describe("gölge rapor özeti", () => {
  it("fark, büyük fark ve hazır uyuşmazlığı sayılır", () => {
    const summary = summarizeTopicStateShadow([
      { prepId: "p1", score: 80, status: "ready", legacyPct: 60, legacyReady: false },
      { prepId: "p1", score: 40, status: "studying", legacyPct: 45, legacyReady: false },
      { prepId: "p2", score: 0, status: "not_started", legacyPct: null, legacyReady: null },
    ]);
    expect(summary).toMatchObject({ rows: 3, preps: 2, compared: 2, meanAbsDiff: 12.5, maxAbsDiff: 20, bigDiff: 1, readyNew: 1, readyLegacy: 0, readyMismatch: 1 });
    expect(summary.byStatus).toEqual({ not_started: 1, studying: 1, ready: 1 });
  });
});

type Row = Record<string, unknown>;

function fakeService(tables: { prep?: Row | null; topics?: Row[]; evidence?: Row[]; misconceptions?: Row[]; mastery?: Row[]; upsertError?: { code?: string; message: string } | null; stateRows?: Row[]; evidenceError?: boolean }) {
  const writes: Row[][] = [];
  const builder = (table: string) => {
    const result = () => {
      if (table === "exam_preps") return { data: tables.prep ?? null, error: null };
      if (table === "exam_prep_topics") return { data: tables.topics ?? [], error: null };
      if (table === "exam_prep_answer_evidence") return tables.evidenceError ? { data: null, error: { message: "boom" } } : { data: tables.evidence ?? [], error: null };
      if (table === "exam_prep_misconceptions") return { data: tables.misconceptions ?? [], error: null };
      if (table === "exam_prep_topic_mastery") return { data: tables.mastery ?? [], error: null };
      if (table === "prep_topic_state") return { data: tables.stateRows ?? [], error: null };
      return { data: null, error: null };
    };
    const chain: Record<string, unknown> = {};
    for (const name of ["select", "eq", "order", "limit", "is", "gte", "in"]) chain[name] = () => chain;
    chain.maybeSingle = async () => result();
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    chain.upsert = async (rows: Row[]) => {
      writes.push(rows);
      return { error: tables.upsertError ?? null };
    };
    return chain;
  };
  return { service: { from: builder } as never, writes };
}

const TOPICS = [
  { id: "t1", label: "Hücre bölünmesi" },
  { id: "t2", label: "Kalıtım" },
];

describe("recomputePrepTopicStates", () => {
  it("her ünite için puan, durum, yanılgı ve eski ölçü yazılır; kanıt konu adıyla eşlenir", async () => {
    const evidence = answers(10, true).map((row) => ({
      topic_key: "hücre bölünmesi",
      source_kind: row.sourceKind,
      correct: row.correct,
      hint_assisted: row.hintAssisted,
      is_first_attempt: row.isFirstAttempt,
      attempt_id: row.attemptId,
      created_at: row.createdAt,
    }));
    const { service, writes } = fakeService({
      prep: { id: "p1", target_score: 80 },
      topics: TOPICS,
      evidence,
      misconceptions: [{ id: "m1", topic_label: "Kalıtım", claim: "Baskın gen her zaman görünür.", created_at: daysAgo(1) }],
      mastery: [{ topic_key: "hücre bölünmesi", evidence_count: 10, confidence: 0.9, independent_correct: 10, independent_total: 10, first_attempt_correct: 10, first_attempt_total: 10 }],
    });
    const result = await recomputePrepTopicStates(service, { userId: "u1", prepId: "p1", now: NOW });
    expect(result).toEqual({ written: 2 });
    const rows = writes[0]!;
    const cell = rows.find((row) => row.topic_id === "t1")!;
    expect(cell).toMatchObject({ prep_id: "p1", user_id: "u1", score: 100, status: "ready", evidence_count: 10, open_weak_spot_count: 0 });
    expect(typeof cell.legacy_pct).toBe("number");
    const genetics = rows.find((row) => row.topic_id === "t2")!;
    expect(genetics).toMatchObject({ score: 0, status: "not_started", open_weak_spot_count: 1, legacy_pct: null });
    expect((genetics.open_weak_spots as OpenWeakSpot[])[0]?.claim).toBe("Baskın gen her zaman görünür.");
  });

  it("hazırlık başkasınınsa ya da kanıt okunamazsa yazılmaz; tablo yoksa sessizce atlar", async () => {
    expect(await recomputePrepTopicStates(fakeService({ prep: null }).service, { userId: "u1", prepId: "p1" })).toEqual({ skipped: "not_found" });
    const failed = fakeService({ prep: { id: "p1" }, topics: TOPICS, evidenceError: true });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await recomputePrepTopicStates(failed.service, { userId: "u1", prepId: "p1" })).toEqual({ skipped: "read_failed" });
    expect(failed.writes).toHaveLength(0);
    error.mockRestore();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const missing = fakeService({ prep: { id: "p1" }, topics: TOPICS, upsertError: { code: "42P01", message: 'relation "prep_topic_state" does not exist' } });
    expect(await recomputePrepTopicStates(missing.service, { userId: "u1", prepId: "p1" })).toEqual({ skipped: "no_table" });
    warn.mockRestore();
  });

  it("günlük rapor yalnız sayıları günlüğe yazar", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const summary = await reportTopicStateShadow(
      fakeService({ stateRows: [{ prep_id: "p1", score: 80, status: "ready", legacy_pct: 70, legacy_ready: true }] }).service,
      NOW,
    );
    expect(summary).toMatchObject({ rows: 1, compared: 1, meanAbsDiff: 10, readyMismatch: 0 });
    expect(info).toHaveBeenCalledWith("prep_topic_state_shadow_report", expect.objectContaining({ rows: 1 }));
    info.mockRestore();
    expect(await reportTopicStateShadow(fakeService({ stateRows: [] }).service, NOW)).toBeNull();
  });
});

describe("bağlantılar (bayrak arkasında)", () => {
  it("bitişte ve deneme notlanınca bayrak açıksa yeniden hesaplanır; günlük tur raporu çağırır; hesap silmede tablo", () => {
    const complete = read("src/lib/learning/node/complete.ts");
    expect(complete).toContain("if (await isFeatureEnabled(service, PREP_ENGINE_STATE_FLAG, userId)) {");
    expect(complete).toContain("deferTask(() => recomputePrepTopicStates(service, { userId, prepId }), background);");
    const grade = read("src/lib/learning/mock-exam/grade-exam.ts");
    expect(grade).toContain("if (await isFeatureEnabled(service, PREP_ENGINE_STATE_FLAG, userId)) {");
    expect(read("src/app/api/cron/subscription-renewal/route.ts")).toContain("reportTopicStateShadow(service, now)");
    expect(read("src/lib/privacy/account-deletion.ts")).toContain('"prep_topic_state"');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "prep_engine_state"');
  });

  it("hiçbir ekran bu aşamada tabloyu okumaz (gölge mod)", () => {
    for (const file of ["src/components/parity/exam-prep-home.tsx", "src/app/deneme-sinavlari/[prepId]/page.tsx", "src/lib/learning/prep-progress-view.ts"]) {
      expect(read(file), file).not.toContain("prep_topic_state");
    }
  });
});

describe("göç: prep_topic_state (gerçek PostgreSQL)", () => {
  const MIGRATION = read("supabase/migrations/20261217170000_prep_topic_state.sql");
  const db = new PGlite();
  const OWNER = "11111111-1111-4111-8111-111111111111";
  const OTHER = "33333333-3333-4333-8333-333333333333";
  const PREP = "22222222-2222-4222-8222-222222222222";
  const TOPIC = "44444444-4444-4444-8444-444444444444";

  beforeAll(async () => {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
      CREATE TABLE public.exam_preps (id uuid PRIMARY KEY);
      CREATE TABLE public.exam_prep_topics (id uuid PRIMARY KEY, exam_prep_id uuid REFERENCES public.exam_preps (id) ON DELETE CASCADE);
      GRANT USAGE ON SCHEMA public TO authenticated;`);
    await db.query("INSERT INTO auth.users (id) VALUES ($1), ($2)", [OWNER, OTHER]);
    await db.query("INSERT INTO public.exam_preps (id) VALUES ($1)", [PREP]);
    await db.query("INSERT INTO public.exam_prep_topics (id, exam_prep_id) VALUES ($1, $2)", [TOPIC, PREP]);
    await db.exec(MIGRATION);
    await db.exec(MIGRATION);
    await db.query(
      "INSERT INTO public.prep_topic_state (prep_id, topic_id, user_id, score, status) VALUES ($1, $2, $3, 80, 'ready')",
      [PREP, TOPIC, OWNER],
    );
  });
  afterAll(() => db.close());

  it("öğrenci yalnız kendi satırını okur, yazamaz; başkası göremez", async () => {
    await db.exec(`SET test.uid = '${OWNER}'; SET ROLE authenticated;`);
    expect((await db.query("SELECT score FROM public.prep_topic_state")).rows).toEqual([{ score: 80 }]);
    await expect(db.query("UPDATE public.prep_topic_state SET score = 100")).rejects.toThrow();
    await db.exec(`RESET ROLE; SET test.uid = '${OTHER}'; SET ROLE authenticated;`);
    expect((await db.query("SELECT score FROM public.prep_topic_state")).rows).toHaveLength(0);
    await db.exec("RESET ROLE");
  });

  it("puan ve durum kısıtı; hazırlık silinince gider; göç yalnız ekler", async () => {
    await expect(
      db.query("INSERT INTO public.prep_topic_state (prep_id, topic_id, user_id, score, status) VALUES ($1, $2, $3, 120, 'ready')", [PREP, TOPIC, OWNER]),
    ).rejects.toThrow();
    await expect(
      db.query("UPDATE public.prep_topic_state SET status = 'bilinmiyor'"),
    ).rejects.toThrow();
    await db.query("DELETE FROM public.exam_preps WHERE id = $1", [PREP]);
    expect((await db.query("SELECT 1 FROM public.prep_topic_state")).rows).toHaveLength(0);
    expect(MIGRATION.replace(/--.*$/gm, "")).not.toMatch(/\bDROP\b|\bDELETE\s+FROM\b|ALTER TABLE public\.(?!prep_topic_state)/i);
  });
});
