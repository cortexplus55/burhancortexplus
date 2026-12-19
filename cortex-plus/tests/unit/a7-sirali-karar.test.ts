import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { decideNext, summarizeDecisionShadow, type DecideInput, type DecideNode, type DecideState } from "@/lib/learning/decide-next";

vi.mock("@/lib/billing/entitlements", () => ({ isPremiumUser: async () => false }));

import { recordNextDecision } from "@/lib/learning/decide-next-store";

/*
  Hazırlık Motoru Aşama 7 (17 Aralık 2026): sıradaki adım kararı, gölge mod. Bayrak `prep_engine_decide` (kapalı).
  Kurallar sırayla: (a) sınav çok yakın, (b) önkoşul açığı, (c) tekrar, (d) son testte eşik altı, (e) plan. Aynı girdiye
  aynı karar; hata ya da boş girdide plan. Aynı PR: yol eklemede hazırlık kilidi, yanlış sayacı tek SQL ifadesi.
*/

const read = (path: string) => readFileSync(path, "utf8");

const node = (id: string, kind: string, sortOrder: number, topicId: string | null, status = "locked", title = `${kind} ${id}`): DecideNode => ({
  id,
  kind,
  title,
  status,
  sortOrder,
  topicId,
});

const NODES: DecideNode[] = [
  node("n1", "lesson", 1, "u1", "done", "Hücre zarı"),
  node("n2", "quiz", 2, "u1", "done"),
  node("n3", "focused", 3, "u1"),
  node("n4", "lesson", 4, "u2", "ready", "Mitoz bölünme"),
  node("n5", "quiz", 5, "u2"),
  node("n6", "written_exam", 9, null),
];

const state = (score: number, extra: Partial<DecideState> = {}): DecideState => ({
  score,
  status: score >= 75 ? "ready" : score > 0 ? "studying" : "not_started",
  openWeakSpotCount: 0,
  firstWeakSpot: null,
  ...extra,
});

function input(extra: Partial<DecideInput> = {}): DecideInput {
  return {
    today: "2026-12-17",
    examDate: "2027-02-01",
    paidPlan: false,
    nodes: NODES,
    units: [
      { id: "u1", label: "Hücre", sortOrder: 1, prerequisiteIds: [] },
      { id: "u2", label: "Hücre bölünmesi", sortOrder: 2, prerequisiteIds: ["u1"] },
    ],
    states: new Map([
      ["u1", state(80)],
      ["u2", state(0)],
    ]),
    reviewsDue: 0,
    lastTestUnitId: null,
    ...extra,
  };
}

describe("decideNext", () => {
  it("(e) varsayılan: planın sıradaki adımı ve gerekçesi; bugünkü yolla aynı", () => {
    const decision = decideNext(input());
    expect(decision).toMatchObject({ rule: "plan", nodeId: "n3", legacyNodeId: "n3" });
    expect(decision.reasonText).toBe("Planındaki sıradaki adım: «focused n3».");
  });

  it("(a) sınava 3 gün: ücretsizde en zayıf ünitenin kısa testi; ücretli planda yazılı deneme; 4 günde kural yok", () => {
    const close = decideNext(input({ examDate: "2026-12-20" }));
    expect(close).toMatchObject({ rule: "exam_close", nodeId: "n5", kind: "quiz", topicId: "u2" });
    expect(close.reasonText).toBe("Sınavına 3 gün kaldı; en zayıf ünite «Hücre bölünmesi» (%0), kısa bir testle pekiştirelim.");
    const paid = decideNext(input({ examDate: "2026-12-17", paidPlan: true }));
    expect(paid).toMatchObject({ rule: "exam_close", nodeId: "n6", kind: "written_exam" });
    expect(paid.reasonText).toBe("Sınavın bugün; tam bir yazılı denemeyle kendini ölçelim.");
    expect(decideNext(input({ examDate: "2026-12-21" })).rule).not.toBe("exam_close");
    // Geçmiş sınav yakın sayılmaz; yazılı deneme erken önerilmez.
    expect(decideNext(input({ examDate: "2026-12-10", paidPlan: true })).rule).toBe("plan");
  });

  it("(b) sıradaki ders açık zayıflığı olan önkoşula dayanıyorsa o zayıflığa alıştırma", () => {
    const decision = decideNext(
      input({
        states: new Map([
          ["u1", state(70, { openWeakSpotCount: 2, firstWeakSpot: "Zar geçirgenliği seçicidir" })],
          ["u2", state(0)],
        ]),
      }),
    );
    expect(decision).toMatchObject({ rule: "prerequisite_gap", nodeId: "n3", kind: "focused", topicId: "u1" });
    expect(decision.reasonText).toBe(
      "«Hücre bölünmesi» dersine geçmeden önce «Hücre» ünitesindeki «Zar geçirgenliği seçicidir» noktasını kısa bir alıştırmayla kapatalım.",
    );
  });

  it("(c) tekrarı gelmiş kartlar; (d) son testte ünite 75 altı; öncelik sırası", () => {
    expect(decideNext(input({ reviewsDue: 4 }))).toMatchObject({ rule: "reviews_due", nodeId: null, kind: "review" });
    const low = decideNext(input({ lastTestUnitId: "u1", states: new Map([["u1", state(62)], ["u2", state(0)]]) }));
    expect(low).toMatchObject({ rule: "low_unit", nodeId: "n3", topicId: "u1" });
    expect(low.reasonText).toBe("Son testte «Hücre» ünitesi %62'de kaldı; aynı üniteden hedefli bir alıştırma yapalım.");
    // Tekrar, düşük üniteden önce gelir; eşik tam 75'te kural yok.
    expect(decideNext(input({ reviewsDue: 1, lastTestUnitId: "u1", states: new Map([["u1", state(62)]]) })).rule).toBe("reviews_due");
    expect(decideNext(input({ lastTestUnitId: "u1", states: new Map([["u1", state(75)]]) })).rule).toBe("plan");
  });

  it("74, 75 ve üç günlük sınır genel ders eklenirken değişmez", () => {
    const last = (n:number) => decideNext(input({lastTestUnitId:"u1",states:new Map([["u1",state(n)]])})).rule;
    expect([last(74), last(75)]).toEqual(["low_unit","plan"]);
    expect(decideNext(input({examDate:"2026-12-20",paidPlan:true}))).toMatchObject({rule:"exam_close",kind:"written_exam"});
  });

  it("belirlenimci: aynı girdi aynı karar; bozuk girdide plan", () => {
    const a = decideNext(input({ examDate: "2026-12-19" }));
    const b = decideNext(input({ examDate: "2026-12-19" }));
    expect(a).toEqual(b);
    expect(decideNext(input({ nodes: [], units: [], examDate: null })).rule).toBe("plan");
    const broken = { ...input(), units: null as unknown as DecideInput["units"] };
    expect(decideNext(broken).rule).toBe("plan");
  });

  it("gölge rapor: kural dağılımı ve uyuşma", () => {
    const summary = summarizeDecisionShadow([
      { prepId: "p1", rule: "plan", chosenNodeId: "n3", legacyNodeId: "n3" },
      { prepId: "p1", rule: "reviews_due", chosenNodeId: null, legacyNodeId: "n3" },
      { prepId: "p2", rule: "low_unit", chosenNodeId: "n9", legacyNodeId: "n8" },
    ]);
    expect(summary).toMatchObject({ rows: 3, preps: 2, agree: 1, offPath: 1 });
    expect(summary.byRule).toMatchObject({ plan: 1, reviews_due: 1, low_unit: 1, exam_close: 0, prerequisite_gap: 0 });
  });
});

describe("recordNextDecision (sahte veritabanı)", () => {
  type Row = Record<string, unknown>;
  function fake(tables: Record<string, Row[] | Row | null>, insertError: { code?: string; message: string } | null = null) {
    const inserts: Row[] = [];
    const from = (table: string) => {
      const result = () => ({ data: tables[table] ?? (table === "exam_preps" ? null : []), error: null, count: table === "exam_prep_review_items" ? 2 : null });
      const chain: Record<string, unknown> = {};
      for (const name of ["select", "eq", "in", "lte", "gte", "order", "limit"]) chain[name] = () => chain;
      chain.maybeSingle = async () => result();
      chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
      chain.insert = async (row: Row) => {
        inserts.push(row);
        return { error: insertError };
      };
      return chain;
    };
    return { service: { from } as never, inserts };
  }

  const TABLES = {
    exam_preps: { id: "p1", exam_date: "2027-03-01" },
    exam_prep_topics: [{ id: "u1", label: "Hücre", sort_order: 1, document_topic_node_id: null }],
    exam_prep_nodes: [{ id: "n1", kind: "quiz", title: "Konu testi", status: "ready", sort_order: 1, session_meta: { topicId: "u1" } }],
    prep_topic_state: [{ topic_id: "u1", score: 40, status: "studying", open_weak_spots: [], open_weak_spot_count: 0 }],
  };

  it("kararı gölge olarak kaydeder (tekrarlar önce)", async () => {
    const { service, inserts } = fake(TABLES);
    const result = await recordNextDecision(service, { userId: "user", prepId: "p1", lastTestUnitId: "u1", trigger: "complete", now: new Date("2026-12-17T10:00:00Z") });
    expect(result).toMatchObject({ decision: { rule: "reviews_due" } });
    expect(inserts[0]).toMatchObject({ prep_id: "p1", user_id: "user", rule: "reviews_due", chosen_kind: "review", legacy_node_id: "n1", shadow: true, trigger: "complete" });
  });

  it("hazırlık başkasınınsa yazılmaz; tablo yoksa sessizce atlar", async () => {
    expect(await recordNextDecision(fake({ ...TABLES, exam_preps: null }).service, { userId: "user", prepId: "p1", lastTestUnitId: null, trigger: "complete" })).toEqual({
      skipped: "no_facts",
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const missing = fake(TABLES, { code: "42P01", message: 'relation "prep_decisions" does not exist' });
    expect(await recordNextDecision(missing.service, { userId: "user", prepId: "p1", lastTestUnitId: null, trigger: "mock" })).toEqual({ skipped: "no_table" });
    warn.mockRestore();
  });
});

describe("bağlantılar", () => {
  it("bitişte iki bayrak ayrı; deneme notlanınca; günlük rapor; hesap silme; yönetim anahtarı", () => {
    const complete = read("src/lib/learning/node/complete.ts");
    expect(complete).toContain("const decideOn = await isFeatureEnabled(service, PREP_ENGINE_DECIDE_FLAG, userId);");
    expect(complete).toContain('if (decideOn) await recordNextDecision(service, { userId, prepId, lastTestUnitId, trigger: "complete" });');
    expect(read("src/lib/learning/mock-exam/grade-exam.ts")).toContain('trigger: "mock"');
    expect(read("src/app/api/cron/subscription-renewal/route.ts")).toContain("reportDecisionShadow(service, now)");
    expect(read("src/lib/privacy/account-deletion.ts")).toContain('"prep_decisions"');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "prep_engine_decide"');
  });

  it("hiçbir ekran kararı okumaz (gölge mod)", () => {
    for (const file of ["src/components/parity/exam-prep-home.tsx", "src/app/deneme-sinavlari/[prepId]/page.tsx", "src/lib/learning/prep-cards.ts"]) {
      expect(read(file), file).not.toContain("prep_decisions");
    }
  });
});

describe("göç: prep_decisions, yol eklemede kilit, yanlış sayacı (gerçek PostgreSQL)", () => {
  const MIGRATION = read("supabase/migrations/20261217180000_prep_decisions.sql");
  const db = new PGlite();
  const OWNER = "11111111-1111-4111-8111-111111111111";
  const OTHER = "33333333-3333-4333-8333-333333333333";
  const PREP = "22222222-2222-4222-8222-222222222222";
  const ENTRY = "55555555-5555-4555-8555-555555555555";

  beforeAll(async () => {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
      CREATE TABLE public.exam_preps (id uuid PRIMARY KEY);
      CREATE TABLE public.exam_prep_topics (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), exam_prep_id uuid REFERENCES public.exam_preps (id) ON DELETE CASCADE);
      CREATE TABLE public.exam_prep_nodes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), exam_prep_id uuid REFERENCES public.exam_preps (id) ON DELETE CASCADE,
        kind text, title text, day_index integer, sort_order integer, status text, session_meta jsonb);
      CREATE TABLE public.mistake_entries (id uuid PRIMARY KEY, user_id uuid NOT NULL, wrong_count integer NOT NULL DEFAULT 1,
        review_count integer NOT NULL DEFAULT 0, correct_streak integer NOT NULL DEFAULT 0, mastered_at timestamptz, last_reviewed_at timestamptz);
      ALTER TABLE public.mistake_entries ENABLE ROW LEVEL SECURITY;
      CREATE POLICY own ON public.mistake_entries FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
      GRANT SELECT, UPDATE ON public.mistake_entries TO authenticated;
      GRANT USAGE ON SCHEMA public TO authenticated;`);
    await db.query("INSERT INTO auth.users (id) VALUES ($1), ($2)", [OWNER, OTHER]);
    await db.query("INSERT INTO public.exam_preps (id) VALUES ($1)", [PREP]);
    await db.query(
      "INSERT INTO public.exam_prep_nodes (exam_prep_id, kind, title, day_index, sort_order, status) VALUES ($1, 'lesson', 'A', 1, 1, 'done'), ($1, 'quiz', 'B', 1, 2, 'ready')",
      [PREP],
    );
    await db.query("INSERT INTO public.mistake_entries (id, user_id, wrong_count, correct_streak) VALUES ($1, $2, 1, 1)", [ENTRY, OWNER]);
    await db.exec(MIGRATION);
    await db.exec(MIGRATION);
  });
  afterAll(() => db.close());

  it("karar satırı: öğrenci yalnız kendisininkini okur, yazamaz; kural kısıtı", async () => {
    await db.query(
      "INSERT INTO public.prep_decisions (prep_id, user_id, rule, chosen_kind, reason_text) VALUES ($1, $2, 'plan', 'quiz', 'Planındaki sıradaki adım.')",
      [PREP, OWNER],
    );
    await expect(
      db.query("INSERT INTO public.prep_decisions (prep_id, user_id, rule, chosen_kind, reason_text) VALUES ($1, $2, 'uydurma', 'quiz', 'x')", [PREP, OWNER]),
    ).rejects.toThrow();
    await db.exec(`SET test.uid = '${OWNER}'; SET ROLE authenticated;`);
    expect((await db.query("SELECT rule FROM public.prep_decisions")).rows).toEqual([{ rule: "plan" }]);
    await expect(db.query("DELETE FROM public.prep_decisions")).rejects.toThrow();
    await db.exec(`RESET ROLE; SET test.uid = '${OTHER}'; SET ROLE authenticated;`);
    expect((await db.query("SELECT rule FROM public.prep_decisions")).rows).toHaveLength(0);
    await db.exec("RESET ROLE");
  });

  it("yol eklemesi hazırlığı kilitler ve sırayı kaydırır", async () => {
    expect(MIGRATION).toMatch(/PERFORM 1 FROM public\.exam_preps WHERE id = p_prep_id FOR UPDATE;/);
    const { rows } = await db.query<{ id: string }>("SELECT public.exam_path_insert_after($1, 1, 'focused', 'Odaklı', 1, '{}'::jsonb) AS id", [PREP]);
    expect(rows[0]?.id).toBeTruthy();
    const order = await db.query<{ kind: string; sort_order: number }>("SELECT kind, sort_order FROM public.exam_prep_nodes ORDER BY sort_order");
    expect(order.rows.map((row) => `${row.kind}:${row.sort_order}`)).toEqual(["lesson:1", "focused:2", "quiz:3"]);
  });

  it("yanlış sayacı tek ifadeyle artar; defter cevabı sayaçları birlikte yazar; başkasının satırı değişmez", async () => {
    const bumped = await db.query<{ n: number }>("SELECT public.bump_mistake_wrong_count($1, $2) AS n", [ENTRY, OWNER]);
    expect(bumped.rows[0]?.n).toBe(2);
    const stranger = await db.query<{ n: number | null }>("SELECT public.bump_mistake_wrong_count($1, $2) AS n", [ENTRY, OTHER]);
    expect(stranger.rows[0]?.n).toBeNull();

    await db.exec(`SET test.uid = '${OWNER}'; SET ROLE authenticated;`);
    const right = await db.query<Record<string, unknown>>("SELECT * FROM public.record_mistake_review($1, $2, true, 2, now())", [ENTRY, OWNER]);
    expect(right.rows[0]).toMatchObject({ correct_streak: 1, review_count: 1, wrong_count: 2 });
    const again = await db.query<Record<string, unknown>>("SELECT * FROM public.record_mistake_review($1, $2, true, 2, now())", [ENTRY, OWNER]);
    expect(again.rows[0]).toMatchObject({ correct_streak: 2, review_count: 2 });
    expect(again.rows[0]?.mastered_at).toBeTruthy();
    const wrong = await db.query<Record<string, unknown>>("SELECT * FROM public.record_mistake_review($1, $2, false, 2, now())", [ENTRY, OWNER]);
    expect(wrong.rows[0]).toMatchObject({ correct_streak: 0, review_count: 3, wrong_count: 3, mastered_at: null });
    await db.exec(`RESET ROLE; SET test.uid = '${OTHER}'; SET ROLE authenticated;`);
    // Başka öğrenci kendi kimliğini verse de RLS satırı göstermez.
    expect((await db.query("SELECT * FROM public.record_mistake_review($1, $2, false, 2, now())", [ENTRY, OWNER])).rows).toHaveLength(0);
    await db.exec("RESET ROLE");
  });

  it("göç yalnız ekler (veri silmez); hazırlık silinince kararlar gider", async () => {
    expect(MIGRATION.replace(/--.*$/gm, "")).not.toMatch(/\bDROP\b|\bDELETE\s+FROM\b/i);
    await db.query("DELETE FROM public.exam_preps WHERE id = $1", [PREP]);
    expect((await db.query("SELECT 1 FROM public.prep_decisions")).rows).toHaveLength(0);
  });
});
