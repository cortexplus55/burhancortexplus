import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/*
  Sıralı ders yolu (3 Aralık 2026, Merkezi Kredi): yalnız etkin adım açılır ya da 0 Kredi ile atlanır; ilerideki adım
  kilitli kalır. Göç 20261203121000 gerçek SQL olarak koşar (önce eski tamamlama göçü, sonra bu göç; canlıdaki sıra).
  Ders bağımsız: adımların türü ve sırası herhangi bir konunun yoludur.
*/

const PREP = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const OTHER = "55555555-5555-4555-8555-555555555555";
const node = (n: number) => `33333333-3333-4333-8333-33333333330${n}`;
const attempt = (n: number) => `44444444-4444-4444-8444-44444444440${n}`;
const MIGRATION = readFileSync("supabase/migrations/20261203121000_ders_yolu_atla.sql", "utf8");

describe("skip_exam_prep_node ve sıralı tamamlama", () => {
  const db = new PGlite();

  async function skip(n: number, user = USER) {
    const { rows } = await db.query<{ out: { skipped: boolean; nextId: string | null; creditsCharged: number } }>(
      "SELECT public.skip_exam_prep_node($1, $2, $3) AS out",
      [user, PREP, node(n)],
    );
    return rows[0]!.out;
  }

  async function complete(n: number) {
    await db.query(
      "INSERT INTO exam_prep_node_attempts(id, node_id, exam_prep_id, user_id, status, total) VALUES ($1, $2, $3, $4, 'active', 1)",
      [attempt(n), node(n), PREP, USER],
    );
    const { rows } = await db.query<{ out: { nextId: string | null } }>(
      "SELECT public.complete_exam_prep_node($1, $2, $3, $4, 1, 1, '{}'::jsonb) AS out",
      [USER, PREP, node(n), attempt(n)],
    );
    return rows[0]!.out.nextId;
  }

  async function statuses() {
    const { rows } = await db.query<{ sort_order: number; kind: string; status: string }>(
      "SELECT sort_order, kind, status FROM exam_prep_nodes ORDER BY sort_order",
    );
    return rows.map((row) => `${row.sort_order}:${row.kind}:${row.status}`);
  }

  async function readiness() {
    const { rows } = await db.query<{ readiness_score: number | null }>("SELECT readiness_score FROM exam_preps WHERE id = $1", [PREP]);
    return rows[0]!.readiness_score;
  }

  beforeAll(async () => {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.exam_preps (id uuid PRIMARY KEY, user_id uuid NOT NULL, readiness_score integer);
      CREATE TABLE public.exam_prep_nodes (
        id uuid PRIMARY KEY, exam_prep_id uuid NOT NULL, kind text NOT NULL, title text NOT NULL,
        sort_order integer NOT NULL DEFAULT 0,
        status text NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'ready', 'done')),
        session_meta jsonb NOT NULL DEFAULT '{}'::jsonb);
      CREATE TABLE public.exam_prep_node_attempts (
        id uuid PRIMARY KEY, node_id uuid NOT NULL, exam_prep_id uuid NOT NULL, user_id uuid NOT NULL,
        status text NOT NULL DEFAULT 'active', score integer, total integer, answers jsonb);`);
    await db.query("INSERT INTO exam_preps(id, user_id) VALUES ($1, $2)", [PREP, USER]);
    // 0 ders (etkin) · 1 konu testi · 2 doğru/yanlış · 3 podcast — hepsi ilerideyse kilitli.
    const rows: [number, string, string][] = [
      [0, "lesson", "ready"],
      [1, "quiz", "locked"],
      [2, "true_false", "locked"],
      [3, "podcast", "locked"],
    ];
    for (const [order, kind, status] of rows) {
      await db.query("INSERT INTO exam_prep_nodes(id, exam_prep_id, kind, title, sort_order, status) VALUES ($1, $2, $3, $3, $4, $5)", [
        node(order),
        PREP,
        kind,
        order,
        status,
      ]);
    }
    await db.exec(readFileSync("supabase/migrations/20261022120000_complete_node_in_order.sql", "utf8"));
    await db.exec(MIGRATION);
  }, 30_000);
  afterAll(() => db.close());

  it("ilerideki adım atlanamaz: yalnız etkin adım", async () => {
    await expect(skip(1)).rejects.toThrow(/node_not_active/);
    await expect(skip(3)).rejects.toThrow(/node_not_active/);
    expect(await statuses()).toEqual(["0:lesson:ready", "1:quiz:locked", "2:true_false:locked", "3:podcast:locked"]);
  });

  it("başkasının hazırlığı atlanamaz", async () => {
    await expect(skip(0, OTHER)).rejects.toThrow(/prep_not_found/);
  });

  it("Atla (0 Kredi): etkin adım atlanır, sıradaki adım açılır, ilerisi kilitli kalır", async () => {
    const out = await skip(0);
    expect(out).toEqual({ skipped: true, nextId: node(1), creditsCharged: 0 });
    expect(await statuses()).toEqual(["0:lesson:skipped", "1:quiz:ready", "2:true_false:locked", "3:podcast:locked"]);
    const { rows } = await db.query<{ skipped_at: Date | null }>("SELECT skipped_at FROM exam_prep_nodes WHERE id = $1", [node(0)]);
    expect(rows[0]!.skipped_at).not.toBeNull();
  });

  it("aynı adımı ikinci kez atlamak hiçbir şeyi değiştirmez", async () => {
    expect(await skip(0)).toEqual({ skipped: true, nextId: node(1), creditsCharged: 0 });
    expect(await statuses()).toEqual(["0:lesson:skipped", "1:quiz:ready", "2:true_false:locked", "3:podcast:locked"]);
  });

  it("atlanan adım tamamlanmış sayılmaz; etkin adım bitince sıradaki açılır", async () => {
    expect(await complete(1)).toBe(node(2));
    expect(await statuses()).toEqual(["0:lesson:skipped", "1:quiz:done", "2:true_false:ready", "3:podcast:locked"]);
    // Ağırlıklar: ders 1, test 2, doğru/yanlış 2, podcast 1 → yalnız bitmiş test sayılır: 2/6.
    expect(await readiness()).toBe(33);
  });

  it("atlanan adım sonradan açılıp bitirilir; etkin adımın önüne yeni adım açmaz", async () => {
    expect(await complete(0)).toBe(node(2));
    expect(await statuses()).toEqual(["0:lesson:done", "1:quiz:done", "2:true_false:ready", "3:podcast:locked"]);
    expect(await readiness()).toBe(50);
  });

  it("sonraki atlama yol sonuna kadar sırayla ilerler", async () => {
    expect(await skip(2)).toEqual({ skipped: true, nextId: node(3), creditsCharged: 0 });
    expect(await skip(3)).toEqual({ skipped: true, nextId: null, creditsCharged: 0 });
    expect(await statuses()).toEqual(["0:lesson:done", "1:quiz:done", "2:true_false:skipped", "3:podcast:skipped"]);
  });

  it("durum kısıtı 'skipped'i kabul eder, bilinmeyen durumu reddeder", async () => {
    await expect(db.query("UPDATE exam_prep_nodes SET status = 'bogus' WHERE id = $1", [node(3)])).rejects.toThrow();
    const { rows } = await db.query<{ def: string }>(
      "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'exam_prep_nodes_status_check'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.def).toContain("skipped");
  });

  it("göç iki kez çalışınca aynı sonuç; satırlara dokunmaz", async () => {
    const before = await statuses();
    await db.exec(MIGRATION);
    expect(await statuses()).toEqual(before);
    const { rows } = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid = 'public.exam_prep_nodes'::regclass AND contype = 'c'",
    );
    expect(rows[0]!.n).toBe(1);
  });

  it("yalnız sunucu çağırır", async () => {
    for (const routine of ["skip_exam_prep_node", "complete_exam_prep_node"]) {
      const { rows } = await db.query<{ grantee: string }>(
        "SELECT grantee FROM information_schema.routine_privileges WHERE routine_name = $1 AND privilege_type = 'EXECUTE'",
        [routine],
      );
      const grantees = rows.map((row) => row.grantee);
      expect(grantees).toContain("service_role");
      expect(grantees).not.toContain("anon");
      expect(grantees).not.toContain("authenticated");
    }
  });
});
