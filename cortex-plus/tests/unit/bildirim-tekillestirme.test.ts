import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { notifyInApp, notifyInAppMany, type NotifyInput } from "@/lib/notifications/in-app";

/*
  Anahtarlı uygulama içi bildirimler (29 Kasım 2026, canlı hata). Tekilleştirme dizini kısmi
  (`WHERE dedupe_key IS NOT NULL`); kod `upsert(onConflict: "user_id,dedupe_key")` yazıyordu, Postgres kısmi dizini
  koşulsuz ON CONFLICT hedefi saymadığı için 20 Kasım'dan beri anahtarlı her bildirim düşüyordu (7 günde 346 kez:
  hakkın %80'i, konu öğrenildi, video/podcast hazır, çalışma hatırlatması, davet ödülü). Öbür testler sahte veritabanıyla
  koştuğu için görmedi: bu test göçteki tabloyu ve dizini gerçek Postgres'te (PGlite) kurar.
*/

const MIGRATION = readFileSync("supabase/migrations/20261120120000_faz6_bildirim_eposta.sql", "utf8");
const TABLE_DDL = MIGRATION.match(/CREATE TABLE IF NOT EXISTS public\.in_app_notifications \([\s\S]*?\n\);/)![0];
const UNIQUE_DDL = MIGRATION.match(/CREATE UNIQUE INDEX IF NOT EXISTS in_app_notifications_user_dedupe_key[\s\S]*?;/)![0];

const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";

let pg: PGlite;

/** PostgREST'in davranışını taklit eden küçük istemci: `select().in().in()`, toplu `insert` (bir satır çakışırsa hepsi düşer). */
function pgService(options: { staleRead?: boolean } = {}) {
  return {
    from(table: string) {
      const filters: [string, unknown[]][] = [];
      let columns = "*";
      const query: Record<string, unknown> = {};
      query.select = (cols: string) => {
        columns = cols;
        return query;
      };
      query.in = (col: string, values: unknown[]) => {
        filters.push([col, values]);
        return query;
      };
      query.then = (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
        (async () => {
          // Yarış: okuma ile ekleme arasında başka bir iş aynı anahtarı yazdı.
          if (options.staleRead) return { data: [], error: null };
          const where = filters.map(([col], i) => `${col}::text = ANY($${i + 1}::text[])`).join(" AND ");
          const result = await pg.query(`SELECT ${columns} FROM public.${table}${where ? ` WHERE ${where}` : ""}`, filters.map(([, values]) => values));
          return { data: result.rows, error: null };
        })().then(resolve, reject);
      query.insert = async (input: Record<string, unknown> | Record<string, unknown>[]) => {
        const rows = Array.isArray(input) ? input : [input];
        try {
          await pg.transaction(async (tx) => {
            for (const row of rows) {
              const keys = Object.keys(row);
              await tx.query(
                `INSERT INTO public.${table} (${keys.join(", ")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")})`,
                keys.map((key) => row[key]),
              );
            }
          });
          return { error: null };
        } catch (error) {
          const failure = error as { code?: string; message?: string };
          return { error: { code: failure.code, message: failure.message ?? String(error) } };
        }
      };
      // Eski kodun yazımı: PostgREST'in ürettiği gibi `ON CONFLICT (sütunlar) DO NOTHING` (koşulsuz).
      query.upsert = (input: Record<string, unknown>[], opts: { onConflict: string }) => ({
        select: async () => {
          try {
            const data: unknown[] = [];
            for (const row of input) {
              const keys = Object.keys(row);
              const result = await pg.query(
                `INSERT INTO public.${table} (${keys.join(", ")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")}) ON CONFLICT (${opts.onConflict}) DO NOTHING RETURNING id, user_id, dedupe_key`,
                keys.map((key) => row[key]),
              );
              data.push(...result.rows);
            }
            return { data, error: null };
          } catch (error) {
            const failure = error as { code?: string; message?: string };
            return { data: null, error: { code: failure.code, message: failure.message ?? String(error) } };
          }
        },
      });
      return query;
    },
  };
}

const input = (userId: string, dedupeKey: string | null, kind: NotifyInput["kind"] = "study_reminder"): NotifyInput => ({
  userId,
  kind,
  title: "Bugün çalışalım",
  body: "Sınavına 5 gün kaldı.",
  actionUrl: "/deneme-sinavlari",
  dedupeKey,
});

async function count(): Promise<number> {
  const result = await pg.query<{ n: number }>("SELECT count(*)::int AS n FROM public.in_app_notifications");
  return result.rows[0]!.n;
}

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);`);
  await pg.query("INSERT INTO auth.users (id) VALUES ($1), ($2)", [U1, U2]);
  await pg.exec(TABLE_DDL);
  await pg.exec(UNIQUE_DDL);
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec("DELETE FROM public.in_app_notifications");
});

describe("anahtarlı bildirim yazımı (gerçek Postgres)", () => {
  it("kök neden: kısmi tekil dizin koşulsuz ON CONFLICT hedefi olamaz", async () => {
    await expect(
      pg.query(
        "INSERT INTO public.in_app_notifications (user_id, kind, title, body, dedupe_key) VALUES ($1, 'quota_80_pct', 't', 'b', 'k') ON CONFLICT (user_id, dedupe_key) DO NOTHING",
        [U1],
      ),
    ).rejects.toThrow(/no unique or exclusion constraint matching the ON CONFLICT/);
    // Kod artık bu yazımı kullanmıyor.
    expect(readFileSync("src/lib/notifications/in-app.ts", "utf8")).not.toMatch(/onConflict:\s*"user_id,\s*dedupe_key"/);
  });

  it("toplu yazım: anahtarlılar yazılır, aynı istekte tekrarlanan bir kez; ikinci çalıştırma hiçbirini yeniden yazmaz", async () => {
    const service = pgService();
    const batch = [input(U1, "study_reminder:2026-11-29"), input(U2, "study_reminder:2026-11-29"), input(U1, "study_reminder:2026-11-29")];
    expect(await notifyInAppMany(service as never, batch)).toBe(2);
    expect(await count()).toBe(2);
    expect(await notifyInAppMany(service as never, batch)).toBe(0);
    expect(await count()).toBe(2);
    // Ertesi günün anahtarı yeni bildirimdir.
    expect(await notifyInAppMany(service as never, [input(U1, "study_reminder:2026-11-30")])).toBe(1);
    expect(await count()).toBe(3);
  });

  it("anahtarsız bildirimler tekilleştirilmez", async () => {
    const service = pgService();
    expect(await notifyInAppMany(service as never, [input(U1, null), input(U1, null)])).toBe(2);
    expect(await count()).toBe(2);
  });

  it("tek bildirim: önce yazılır, aynı anahtarla ikincisi 'duplicate'", async () => {
    const service = pgService();
    const reward = input(U1, `referral_reward:${U2}`, "referral_reward");
    expect(await notifyInApp(service as never, reward)).toBe("created");
    expect(await notifyInApp(service as never, reward)).toBe("duplicate");
    expect(await count()).toBe(1);
  });

  it("yarış: okumadan sonra araya giren satır toplu eklemeyi düşürürse kalanlar tek tek yazılır, çakışan atlanır", async () => {
    await pg.query(
      "INSERT INTO public.in_app_notifications (user_id, kind, title, body, dedupe_key) VALUES ($1, 'quota_80_pct', 't', 'b', 'quota_80:2026-12-20')",
      [U1],
    );
    const service = pgService({ staleRead: true });
    const written = await notifyInAppMany(service as never, [input(U1, "quota_80:2026-12-20", "quota_80_pct"), input(U2, "quota_80:2026-12-20", "quota_80_pct")]);
    expect(written).toBe(1);
    expect(await count()).toBe(2);
    const rows = await pg.query<{ user_id: string }>("SELECT user_id::text FROM public.in_app_notifications WHERE dedupe_key = 'quota_80:2026-12-20' ORDER BY user_id");
    expect(rows.rows.map((row) => row.user_id)).toEqual([U1, U2]);
  });
});

it("K010 · iki işçi ilk bitişi aynı anda yazsa da çanda yalnız bir satır kalır", async () => {
  const { recordFirstMaterialsReady } = await import("@/lib/notifications/in-app");
  const stale = pgService({staleRead:true});
  await Promise.all([1,2].map(() => recordFirstMaterialsReady(stale as never, U1, U2)));
  await recordFirstMaterialsReady(stale as never, U1, U2);
  expect(await count()).toBe(1);
  const {rows} = await pg.query("SELECT user_id, action_url, dedupe_key FROM public.in_app_notifications");
  expect(rows).toEqual([{user_id:U1, action_url:"/deneme-sinavlari/" + U2, dedupe_key:"first_materials_ready:" + U2}]);
});
