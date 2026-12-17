import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/*
  V2 (17 Aralık 2026): RLS hızlandırma göçü. Politikalar canlıdan okunduğu hâliyle (tests/fixtures/v2-rls-policies-17-aralik.json,
  pg_policies'in kendisi) PGlite'ta kurulur; her tablo için her kimliğin (oturumsuz, iki öğrenci, veli, yönetici) gördüğü ve
  yazabildiği satırlar göçten ÖNCE ve SONRA karşılaştırılır. Fark çıkarsa birleştirilmez.
*/

type PolicyRow = { t: string; p: string; cmd: string; perm: string; roles: string[]; q: string | null; c: string | null };

const MIGRATION = readFileSync("supabase/migrations/20261217150000_v2_rls_hizlandirma.sql", "utf8");
const ROLLBACK = readFileSync("supabase/rollback/20261217_v2_rls_geri_al.sql", "utf8");
const POLICIES = JSON.parse(readFileSync("tests/fixtures/v2-rls-policies-17-aralik.json", "utf8")) as PolicyRow[];

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";
const PARENT = "44444444-4444-4444-8444-444444444444";
const IDENTITIES: Array<{ name: string; role: "anon" | "authenticated"; sub: string | null }> = [
  { name: "oturumsuz", role: "anon", sub: null },
  { name: "A", role: "authenticated", sub: A },
  { name: "B", role: "authenticated", sub: B },
  { name: "veli", role: "authenticated", sub: PARENT },
  { name: "yönetici", role: "authenticated", sub: ADMIN },
];

/** Testte kurulan tablolar: birleştirilen dört tablo ve her politika kalıbının (kendi satırı, belge/hazırlık üzerinden, yönetici, veli bağı) örnekleri. */
const TABLES: Record<string, string> = {
  profiles: "id uuid PRIMARY KEY, school_id uuid",
  classrooms: "id uuid PRIMARY KEY, teacher_id uuid, name text",
  classroom_members: "classroom_id uuid, student_id uuid, PRIMARY KEY (classroom_id, student_id)",
  parent_student_links: "id uuid PRIMARY KEY, parent_id uuid, student_id uuid, status text",
  plans: "id text PRIMARY KEY, active boolean",
  subscriptions: "id uuid PRIMARY KEY, plan_id text, user_id uuid",
  payments: "id uuid PRIMARY KEY, plan_id text, user_id uuid, beneficiary_user_id uuid",
  user_apps: "id uuid PRIMARY KEY, user_id uuid, visibility text",
  documents: "id uuid PRIMARY KEY, user_id uuid, deleted_at timestamptz",
  document_pages: "id uuid PRIMARY KEY, document_id uuid",
  exam_preps: "id uuid PRIMARY KEY, user_id uuid",
  exam_prep_topics: "id uuid PRIMARY KEY, exam_prep_id uuid",
  credit_ledger: "id uuid PRIMARY KEY, user_id uuid, created_at timestamptz DEFAULT now()",
  conversations: "id uuid PRIMARY KEY, user_id uuid",
  messages: "id uuid PRIMARY KEY, conversation_id uuid",
  parent_payment_requests: "id uuid PRIMARY KEY, parent_id uuid, student_id uuid",
};

let n = 0;
const id = () => `9${String(++n).padStart(7, "0")}-0000-4000-8000-000000000000`;

async function seed(pg: PGlite) {
  const ins = (table: string, cols: string, values: unknown[][]) =>
    Promise.all(values.map((row) => pg.query(`INSERT INTO public.${table} (${cols}) VALUES (${row.map((_, i) => `$${i + 1}`).join(",")})`, row)));
  const school = id();
  await ins("profiles", "id, school_id", [[A, school], [B, school], [ADMIN, null], [PARENT, null]]);
  const cA = id();
  const cB = id();
  await ins("classrooms", "id, teacher_id, name", [[cA, A, "A sınıfı"], [cB, ADMIN, "Yönetici sınıfı"]]);
  await ins("classroom_members", "classroom_id, student_id", [[cB, B]]);
  await ins("parent_student_links", "id, parent_id, student_id, status", [[id(), PARENT, A, "active"], [id(), PARENT, B, "pending"]]);
  await ins("plans", "id, active", [["plus-aylik", true], ["eski-yillik", false], ["gizli", false]]);
  await ins("subscriptions", "id, plan_id, user_id", [[id(), "eski-yillik", A]]);
  await ins("payments", "id, plan_id, user_id, beneficiary_user_id", [[id(), "gizli", PARENT, B]]);
  await ins("user_apps", "id, user_id, visibility", [[id(), A, "private"], [id(), A, "school"], [id(), ADMIN, "school"]]);
  const dA = id();
  const dB = id();
  await ins("documents", "id, user_id, deleted_at", [[dA, A, null], [dB, B, null]]);
  await ins("document_pages", "id, document_id", [[id(), dA], [id(), dB]]);
  const pA = id();
  await ins("exam_preps", "id, user_id", [[pA, A], [id(), B]]);
  await ins("exam_prep_topics", "id, exam_prep_id", [[id(), pA]]);
  await ins("credit_ledger", "id, user_id", [[id(), A], [id(), B]]);
  const convA = id();
  await ins("conversations", "id, user_id", [[convA, A], [id(), B]]);
  await ins("messages", "id, conversation_id", [[id(), convA]]);
  await ins("parent_payment_requests", "id, parent_id, student_id", [[id(), null, A], [id(), PARENT, B]]);
}

async function asIdentity<T>(pg: PGlite, who: (typeof IDENTITIES)[number], run: () => Promise<T>): Promise<T> {
  await pg.exec("BEGIN");
  try {
    await pg.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [who.sub ?? ""]);
    await pg.exec(`SET LOCAL ROLE ${who.role}`);
    return await run();
  } finally {
    await pg.exec("ROLLBACK");
  }
}

/** Her tablo × kimlik: görünen satırlar ve yazma denemelerinin sonucu (geri alınır). */
async function snapshot(pg: PGlite): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const table of Object.keys(TABLES)) {
    for (const who of IDENTITIES) {
      out[`${table}:${who.name}:select`] = await asIdentity(pg, who, async () =>
        (await pg.query<{ k: string }>(`SELECT row_to_json(t)::text AS k FROM public.${table} t ORDER BY 1`).catch((error: unknown) => ({ rows: [{ k: `HATA:${String(error).slice(0, 80)}` }] }))).rows.map(
          (row) => row.k,
        ),
      );
    }
  }
  // Birleştirilen tablolarda yazma: güncelleme ve silme kaç satıra dokunuyor, ekleme kabul ediliyor mu.
  const writes: Array<[string, string]> = [
    ["classrooms", "UPDATE public.classrooms SET name = name"],
    ["classrooms", "DELETE FROM public.classrooms"],
    ["classrooms", `INSERT INTO public.classrooms (id, teacher_id) VALUES ('${id()}', '${A}')`],
    ["parent_student_links", "UPDATE public.parent_student_links SET status = status"],
    ["parent_student_links", "UPDATE public.parent_student_links SET status = 'active'"],
    ["parent_student_links", "DELETE FROM public.parent_student_links"],
    ["parent_student_links", `INSERT INTO public.parent_student_links (id, parent_id, student_id, status) VALUES ('${id()}', '${PARENT}', '${B}', 'pending')`],
    ["parent_student_links", `INSERT INTO public.parent_student_links (id, parent_id, student_id, status) VALUES ('${id()}', '${A}', '${B}', 'pending')`],
    ["user_apps", "UPDATE public.user_apps SET visibility = visibility"],
    ["user_apps", "DELETE FROM public.user_apps"],
    ["user_apps", `INSERT INTO public.user_apps (id, user_id, visibility) VALUES ('${id()}', '${A}', 'private')`],
  ];
  for (const [index, [table, sql]] of writes.entries()) {
    for (const who of IDENTITIES) {
      out[`${table}:${who.name}:w${index}:${sql.slice(0, 40)}`] = await asIdentity(pg, who, async () => {
        try {
          const result = await pg.query(sql);
          return `ok:${result.affectedRows ?? 0}`;
        } catch (error) {
          return /row-level security|permission denied/i.test(String(error)) ? "reddedildi" : `hata:${String(error).slice(0, 60)}`;
        }
      });
    }
  }
  return out;
}

const pg = new PGlite();

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_user::text $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated;
    CREATE FUNCTION public.is_admin(u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u = '${ADMIN}'::uuid $$;
    CREATE FUNCTION public.profile_link_exists(a uuid, b uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE FUNCTION public.current_account_active() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
    -- Canlıdaki gibi (20250825120300, 20260925180000, 20261106150000): ziyaretçi is_admin'i çağıramaz. 17 Aralık 2026
    -- denetimi: bu satır yokken test, plans politikalarının TO public birleşmesinin ziyaretçinin fiyat okumasını
    -- düşürdüğünü göremiyordu (Postgres işlev iznini yürütme başlarken denetler; satır olmasa da düşer).
    REVOKE ALL ON FUNCTION public.is_admin(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated, service_role;
  `);
  for (const [table, columns] of Object.entries(TABLES)) {
    await pg.exec(`CREATE TABLE public.${table} (${columns}); ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.${table} TO anon, authenticated;`);
  }
  await pg.exec(`
    CREATE INDEX credit_ledger_user_created_idx ON public.credit_ledger USING btree (user_id, created_at DESC);
    CREATE INDEX ledger_user_idx ON public.credit_ledger USING btree (user_id, created_at DESC);
  `);
  for (const policy of POLICIES.filter((row) => row.t in TABLES)) {
    const roles = policy.roles.map((role) => (role === "public" ? "public" : `"${role}"`)).join(", ");
    await pg.exec(
      `CREATE POLICY "${policy.p}" ON public.${policy.t} AS ${policy.perm} FOR ${policy.cmd} TO ${roles}` +
        (policy.q ? ` USING (${policy.q})` : "") +
        (policy.c ? ` WITH CHECK (${policy.c})` : ""),
    );
  }
  await seed(pg);
});

afterAll(async () => {
  await pg.close();
});

describe("V2 göçü: erişim birebir aynı", () => {
  let before: Record<string, unknown>;

  it("göçten önce: kurulum ve örnek görünürlük beklendiği gibi", async () => {
    before = await snapshot(pg);
    // Sorgu hatası iki tarafta da "eşit" görünmesin: hiçbir okuma ya da yazma beklenmedik hata vermemeli.
    // Canlıdaki politikalarda ÖNCEDEN var olan özyineleme: classrooms ↔ classroom_members birbirini çağırıyor; öğrenci
    // oturumuyla sınıf tablosu bugün de okunamıyor. Göç bunu değiştirmez (aşağıda ayrı kurulumda birleştirme sınanır).
    const errors = Object.entries(before).filter(([, value]) => /HATA|hata:/.test(JSON.stringify(value)));
    // Ziyaretçi (oturumsuz) is_admin'i çağıramaz: politikası is_admin çağıran tabloları bugün de okuyamaz (canlıda salt
    // okuma denemesiyle doğrulandı, 17 Aralık 2026). Bu da göçle DEĞİŞMEMELİ; plans ise ziyaretçiye hep açık olmalı.
    for (const [key, value] of errors) {
      if (key.includes(":oturumsuz:") && !/^classroom(s|_members):/.test(key)) {
        expect(JSON.stringify(value), key).toContain("permission denied for function is_admin");
        expect(key, key).not.toMatch(/^plans:/);
        continue;
      }
      expect(key, key).toMatch(/^classroom(s|_members):/);
      expect(JSON.stringify(value), key).toContain("infinite recursion detected in policy for relation");
    }
    expect(Object.keys(before).length).toBe(Object.keys(TABLES).length * IDENTITIES.length + 11 * IDENTITIES.length);
    expect((before["plans:oturumsuz:select"] as string[]).map((row) => JSON.parse(row).id)).toEqual(["plus-aylik"]);
    expect((before["plans:A:select"] as string[]).map((row) => JSON.parse(row).id)).toEqual(["eski-yillik", "plus-aylik"]);
    expect((before["parent_student_links:veli:select"] as string[]).length).toBe(2);
    expect((before["parent_student_links:B:select"] as string[]).length).toBe(1);
  });

  it("göçten sonra her tablo × kimlik × işlem aynı; auth çağrıları sarılı; çift politika ve çift indeks yok", async () => {
    await pg.exec(MIGRATION);
    const after = await snapshot(pg);
    expect(after).toEqual(before);

    const raw = await pg.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_policies WHERE schemaname = 'public'
         AND (coalesce(qual,'') || ' ' || coalesce(with_check,'')) ~ '(?<!SELECT )auth\\.(uid|jwt|role)\\(\\)'`,
    );
    expect(raw.rows[0]!.n).toBe(0);

    const multi = await pg.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM (
         SELECT p.tablename, c.cmd, r.role
           FROM pg_policies p
           CROSS JOIN LATERAL unnest(CASE WHEN p.roles = '{public}' THEN ARRAY['anon','authenticated'] ELSE p.roles::text[] END) AS r(role)
           CROSS JOIN LATERAL unnest(CASE WHEN p.cmd = 'ALL' THEN ARRAY['SELECT','INSERT','UPDATE','DELETE'] ELSE ARRAY[p.cmd] END) AS c(cmd)
          WHERE p.schemaname = 'public' AND p.permissive = 'PERMISSIVE'
          GROUP BY 1, 2, 3 HAVING count(*) > 1) y`,
    );
    expect(multi.rows[0]!.n).toBe(0);
    const indexes = await pg.query<{ indexname: string }>("SELECT indexname FROM pg_indexes WHERE tablename = 'credit_ledger'");
    expect(indexes.rows.map((row) => row.indexname)).not.toContain("ledger_user_idx");
    expect(indexes.rows.map((row) => row.indexname)).toContain("credit_ledger_user_created_idx");
  });

  it("iki kez çalışınca aynı sonuç; geri alma özgün tanımları ve indeksi geri getirir, erişim yine aynı", async () => {
    await pg.exec(MIGRATION);
    expect(await snapshot(pg)).toEqual(before);
    await pg.exec(ROLLBACK);
    expect(await snapshot(pg)).toEqual(before);
    const names = await pg.query<{ policyname: string }>("SELECT policyname FROM pg_policies WHERE tablename = 'plans' ORDER BY 1");
    expect(names.rows.map((row) => row.policyname)).toEqual(["active_account_required", "plans_held_by_user", "plans_public"]);
    // Geri almadan sonra göçün açtığı politikalardan iz kalmaz.
    const leftovers = await pg.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_policies WHERE policyname IN ('plans_select', 'plans_public_anon')");
    expect(leftovers.rows[0]!.n).toBe(0);
    const restored = await pg.query<{ qual: string }>("SELECT qual FROM pg_policies WHERE tablename = 'documents' AND policyname = 'docs_own'");
    expect(restored.rows[0]!.qual).toBe("(user_id = auth.uid())");
    const indexes = await pg.query<{ indexname: string }>("SELECT indexname FROM pg_indexes WHERE tablename = 'credit_ledger'");
    expect(indexes.rows.map((row) => row.indexname)).toContain("ledger_user_idx");
  });
});

describe("canlıdaki 113 politikanın hepsinde yalnız sarma değişir", () => {
  it("göçün düzenli ifadesi her canlı tanımda yalnız auth çağrısını sarar (anlam aynı); sarılı olana dokunmaz", async () => {
    const pattern = /regexp_replace\(r\.qual, '([^']+)', '([^']+)', 'g'\)/.exec(MIGRATION);
    expect(pattern).not.toBeNull();
    const [, regex, replacement] = pattern!;
    const touched = POLICIES.filter((row) => /auth\.(uid|jwt|role)\(\)/.test(`${row.q ?? ""} ${row.c ?? ""}`));
    expect(touched).toHaveLength(113);
    let changed = 0;
    for (const row of touched) {
      for (const text of [row.q, row.c]) {
        if (!text) continue;
        const result = (await pg.query<{ out: string }>("SELECT regexp_replace($1, $2, $3, 'g') AS out", [text, regex, replacement])).rows[0]!.out;
        expect(result.replace(/\(select auth\.(uid|jwt|role)\(\)\)/g, "auth.$1()"), `${row.t}.${row.p}`).toBe(text);
        expect(/(?<!SELECT )(?<!select )auth\.(uid|jwt|role)\(\)/.test(result), `${row.t}.${row.p}`).toBe(false);
        if (result !== text) changed += 1;
      }
    }
    // document_ingestion_state zaten sarılıydı: dokunulmaz.
    expect(changed).toBeGreaterThan(110);
    const wrapped = POLICIES.find((row) => row.t === "document_ingestion_state")!;
    const same = (await pg.query<{ out: string }>("SELECT regexp_replace($1, $2, $3, 'g') AS out", [wrapped.q, regex, replacement])).rows[0]!.out;
    expect(same).toBe(wrapped.q);
  });
});

describe("classrooms birleştirmesi (özyinelemesiz ayrı kurulum)", () => {
  it("sınıf üyeliği RLS'siz okunduğunda: okuma, ekleme, güncelleme ve silme göçten önce ve sonra aynı", async () => {
    const db = new PGlite();
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated;
      CREATE FUNCTION public.is_admin(u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u = '${ADMIN}'::uuid $$;
      CREATE FUNCTION public.current_account_active() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
      CREATE TABLE public.classrooms (id uuid PRIMARY KEY, teacher_id uuid, name text);
      CREATE TABLE public.classroom_members (classroom_id uuid, student_id uuid);
      ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.classrooms TO anon, authenticated;
      GRANT SELECT ON public.classroom_members TO anon, authenticated;
      CREATE TABLE public.credit_ledger (id uuid PRIMARY KEY);
    `);
    for (const policy of POLICIES.filter((row) => row.t === "classrooms")) {
      const roles = policy.roles.map((role) => (role === "public" ? "public" : `"${role}"`)).join(", ");
      await db.exec(
        `CREATE POLICY "${policy.p}" ON public.classrooms AS ${policy.perm} FOR ${policy.cmd} TO ${roles}` +
          (policy.q ? ` USING (${policy.q})` : "") +
          (policy.c ? ` WITH CHECK (${policy.c})` : ""),
      );
    }
    const cA = "aaaaaaaa-0000-4000-8000-000000000001";
    const cX = "aaaaaaaa-0000-4000-8000-000000000002";
    await db.query("INSERT INTO public.classrooms VALUES ($1, $2, 'a'), ($3, $4, 'x')", [cA, A, cX, ADMIN]);
    await db.query("INSERT INTO public.classroom_members VALUES ($1, $2)", [cX, B]);
    const probe = async () => {
      const out: Record<string, string> = {};
      for (const who of IDENTITIES) {
        for (const sql of [
          "SELECT string_agg(name, ',' ORDER BY name) AS v FROM public.classrooms",
          "UPDATE public.classrooms SET name = name",
          "DELETE FROM public.classrooms",
          `INSERT INTO public.classrooms VALUES ('aaaaaaaa-0000-4000-8000-000000000009', '${A}', 'yeni')`,
          `INSERT INTO public.classrooms VALUES ('aaaaaaaa-0000-4000-8000-000000000008', '${B}', 'yeni')`,
        ]) {
          await db.exec("BEGIN");
          try {
            await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [who.sub ?? ""]);
            await db.exec(`SET LOCAL ROLE ${who.role}`);
            const result = await db.query<{ v?: string }>(sql);
            out[`${who.name}:${sql.slice(0, 30)}`] = `ok:${result.rows[0]?.v ?? result.affectedRows ?? 0}`;
          } catch (error) {
            out[`${who.name}:${sql.slice(0, 30)}`] = /row-level security/i.test(String(error)) ? "reddedildi" : `hata:${String(error).slice(0, 60)}`;
          } finally {
            await db.exec("ROLLBACK");
          }
        }
      }
      return out;
    };
    const before = await probe();
    expect(JSON.stringify(before)).not.toContain("hata:");
    expect(Object.entries(before).find(([key]) => key.startsWith("B:SELECT"))?.[1]).toBe("ok:x");
    await db.exec(MIGRATION);
    expect(await probe()).toEqual(before);
    const names = await db.query<{ policyname: string }>("SELECT policyname FROM pg_policies WHERE tablename = 'classrooms' ORDER BY 1");
    expect(names.rows.map((row) => row.policyname)).toEqual([
      "active_account_required",
      "class_member_read",
      "class_teacher_delete",
      "class_teacher_insert",
      "class_teacher_update",
    ]);
    await db.close();
  });
});
