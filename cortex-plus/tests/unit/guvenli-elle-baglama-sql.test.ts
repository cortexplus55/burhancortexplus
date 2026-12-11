import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/*
  Güvenli elle bağlama göçü (11 Aralık 2026, G-4) gerçek Postgres'te (PGlite): auth.identities korumasının yeni kaydı,
  aynı e-postanın kendiliğinden birleşmesini ve e-posta kimliğini bozmadığı; farklı e-postalı Google / Apple kimliğini
  yalnız izinle eklediği; "Bu ben değilim" işlevi, kod deneme sayacı ve oturum kapatma; tarayıcı rollerinin hiçbir şeye
  erişemediği.
*/

const MIGRATION = readFileSync("supabase/migrations/20261211120000_guvenli_elle_baglama.sql", "utf8");

const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";
const S1 = "10000000-0000-4000-8000-000000000001";
const S2 = "10000000-0000-4000-8000-000000000002";

let pg: PGlite;

async function addIdentity(user: string, provider: string, email: string | null) {
  const result = await pg.query<{ id: string }>(
    `INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
     VALUES ($1, $2, gen_random_uuid()::text, $3::jsonb) RETURNING id`,
    [user, provider, JSON.stringify(email ? { email } : {})],
  );
  return result.rows[0]!.id;
}

async function rejected(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return (error as { message?: string }).message ?? "error";
  }
}

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY, email text, raw_app_meta_data jsonb, updated_at timestamptz
    );
    CREATE TABLE auth.identities (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      provider text NOT NULL, provider_id text NOT NULL, identity_data jsonb, created_at timestamptz DEFAULT now()
    );
    CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid NOT NULL);
    CREATE TABLE public.user_device_sessions (session_id uuid, user_id uuid, revoked_at timestamptz);
  `);
  await pg.exec(MIGRATION);
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec(`
    DELETE FROM public.identity_link_permits; DELETE FROM public.account_reauth_codes;
    DELETE FROM public.account_security_events; DELETE FROM auth.sessions; DELETE FROM public.user_device_sessions;
    DELETE FROM auth.identities; DELETE FROM auth.users;
  `);
  await pg.query(
    `INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
     ($1, 'elif@example.com', '{"provider":"email","providers":["email"]}'), ($2, 'can@example.com', '{}')`,
    [U1, U2],
  );
});

describe("auth.identities koruması", () => {
  it("yeni kayıt (hesabın ilk kimliği) izinsiz eklenir: Google ile kayıt etkilenmez", async () => {
    expect(await rejected(addIdentity(U2, "google", "baska@gmail.com"))).toBeNull();
  });

  it("e-posta kimliği ve aynı e-postanın kendiliğinden birleşmesi izinsiz eklenir", async () => {
    await addIdentity(U1, "email", "elif@example.com");
    expect(await rejected(addIdentity(U1, "google", "ELIF@example.com "))).toBeNull();
  });

  it("farklı e-postalı Google / Apple kimliği izinsiz eklenemez", async () => {
    await addIdentity(U1, "email", "elif@example.com");
    expect(await rejected(addIdentity(U1, "google", "saldirgan@gmail.com"))).toMatch(/identity_link_not_permitted/);
    expect(await rejected(addIdentity(U1, "apple", null))).toMatch(/identity_link_not_permitted/);
  });

  it("geçerli izinle eklenir ve izin tüketilir; süresi geçmiş izin işe yaramaz", async () => {
    await addIdentity(U1, "email", "elif@example.com");
    await pg.query(`INSERT INTO public.identity_link_permits VALUES ($1, 'google', now() + interval '10 minutes')`, [U1]);
    expect(await rejected(addIdentity(U1, "google", "elif.ikinci@gmail.com"))).toBeNull();
    const left = await pg.query(`SELECT 1 FROM public.identity_link_permits WHERE user_id = $1`, [U1]);
    expect(left.rows).toHaveLength(0);

    await pg.query(`INSERT INTO public.identity_link_permits VALUES ($1, 'apple', now() - interval '1 minute')`, [U1]);
    expect(await rejected(addIdentity(U1, "apple", "x@privaterelay.appleid.com"))).toMatch(/identity_link_not_permitted/);
  });

  it("izin başka sağlayıcı için geçmez", async () => {
    await addIdentity(U1, "email", "elif@example.com");
    await pg.query(`INSERT INTO public.identity_link_permits VALUES ($1, 'apple', now() + interval '10 minutes')`, [U1]);
    expect(await rejected(addIdentity(U1, "google", "elif.ikinci@gmail.com"))).toMatch(/identity_link_not_permitted/);
  });
});

describe("undo_identity_link", () => {
  it("yeni kimliği siler ve sağlayıcı listesini kalan kimliklerden kurar", async () => {
    await addIdentity(U1, "email", "elif@example.com");
    await pg.query(`INSERT INTO public.identity_link_permits VALUES ($1, 'google', now() + interval '10 minutes')`, [U1]);
    const google = await addIdentity(U1, "google", "baska@gmail.com");
    await pg.query(
      `UPDATE auth.users SET raw_app_meta_data = '{"provider":"email","providers":["email","google"]}' WHERE id = $1`,
      [U1],
    );
    const result = await pg.query<{ r: { removed: boolean; provider: string } }>(
      `SELECT public.undo_identity_link($1, $2) AS r`,
      [U1, google],
    );
    expect(result.rows[0]!.r).toEqual({ removed: true, provider: "google" });
    const meta = await pg.query<{ m: { providers: string[]; provider: string } }>(
      `SELECT raw_app_meta_data AS m FROM auth.users WHERE id = $1`,
      [U1],
    );
    expect(meta.rows[0]!.m.providers).toEqual(["email"]);
    expect(meta.rows[0]!.m.provider).toBe("email");
  });

  it("son yöntemi silmez; başkasının kimliğine dokunmaz", async () => {
    const only = await addIdentity(U2, "google", "can@gmail.com");
    const last = await pg.query<{ r: { removed: boolean; reason: string } }>(`SELECT public.undo_identity_link($1, $2) AS r`, [U2, only]);
    expect(last.rows[0]!.r).toMatchObject({ removed: false, reason: "last_method" });
    const other = await pg.query<{ r: { removed: boolean; reason: string } }>(`SELECT public.undo_identity_link($1, $2) AS r`, [U1, only]);
    expect(other.rows[0]!.r).toMatchObject({ removed: false, reason: "not_found" });
    const count = await pg.query(`SELECT 1 FROM auth.identities WHERE id = $1`, [only]);
    expect(count.rows).toHaveLength(1);
  });
});

describe("kod deneme sayacı ve oturum kapatma", () => {
  it("deneme karşılaştırmadan önce sayılır, sınırda durur", async () => {
    await pg.query(
      `INSERT INTO public.account_reauth_codes (user_id, code_hash, expires_at) VALUES ($1, repeat('a', 43), now() + interval '10 minutes')`,
      [U1],
    );
    const seen: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      const row = await pg.query<{ attempts: number }>(`SELECT * FROM public.reauth_code_attempt($1, 5)`, [U1]);
      if (row.rows[0]) seen.push(row.rows[0].attempts);
    }
    expect(seen).toEqual([1, 2, 3, 4, 5]);
  });

  it("retire_auth_session yalnız aynı hesabın o oturumunu kapatır", async () => {
    await pg.query(`INSERT INTO auth.sessions VALUES ($1, $2), ($3, $4)`, [S1, U1, S2, U2]);
    await pg.query(`INSERT INTO public.user_device_sessions VALUES ($1, $2, null)`, [S1, U1]);
    const foreign = await pg.query<{ r: boolean }>(`SELECT public.retire_auth_session($1, $2) AS r`, [U1, S2]);
    expect(foreign.rows[0]!.r).toBe(false);
    const own = await pg.query<{ r: boolean }>(`SELECT public.retire_auth_session($1, $2) AS r`, [U1, S1]);
    expect(own.rows[0]!.r).toBe(true);
    const sessions = await pg.query(`SELECT id FROM auth.sessions`);
    expect(sessions.rows).toEqual([{ id: S2 }]);
    const device = await pg.query<{ revoked_at: string | null }>(`SELECT revoked_at FROM public.user_device_sessions`);
    expect(device.rows[0]!.revoked_at).not.toBeNull();
  });
});

describe("erişim", () => {
  it("tarayıcı rolleri tablolara ve işlevlere erişemez", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const table of ["identity_link_permits", "account_security_events", "account_reauth_codes"]) {
        const error = await rejected(pg.exec(`SET ROLE ${role}; SELECT * FROM public.${table}; RESET ROLE;`));
        expect(error, `${role} ${table}`).toMatch(/permission denied/);
        await pg.exec("RESET ROLE;");
      }
      const fn = await rejected(pg.exec(`SET ROLE ${role}; SELECT public.undo_identity_link(null, null); RESET ROLE;`));
      expect(fn).toMatch(/permission denied/);
      await pg.exec("RESET ROLE;");
    }
  });

  it("iki kez çalıştırmak zararsız", async () => {
    expect(await rejected(pg.exec(MIGRATION))).toBeNull();
  });
});
