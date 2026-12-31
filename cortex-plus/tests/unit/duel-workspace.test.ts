import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { studyRequest } from "@/lib/learning/duel-group";
import { groupCommand, groupRequest, type GroupCommand, type GroupView } from "@/lib/learning/duel-workspace";

vi.mock("server-only", () => ({}));

// Yalnız Supabase taşıması taklit. SQL, izin, tekillik ve silme davranışı PostgreSQL'de.
function client(pg: PGlite) {
  return { from(table: string) {
    expect(["adaptive_learning_events", "duel_blocks", "duel_group_work", "flashcard_sets",
      "flashcards", "documents", "document_pages"]).toContain(table);
    const args: unknown[] = [], filters: string[] = [];
    const param = (v: unknown) => "$" + args.push(v && typeof v === "object" ? JSON.stringify(v) : v);
    let projection = "*", order = "", limit = "", mutation = "";
    async function execute(single = false) {
      const where = filters.length ? " WHERE " + filters.join(" AND ") : "";
      const sql = mutation ? mutation + where + " RETURNING " + projection :
        "SELECT " + projection + " FROM " + table + where + order + limit;
      try {
        const { rows } = await pg.query(sql, args);
        if (single) expect(rows.length).toBeLessThanOrEqual(1);
        return { data: single ? rows[0] ?? null : rows };
      } catch (e) {
        if ((e as { code?: string }).code !== "23505") throw e;
        return { error: e };
      }
    }
    return {
      select(fields: string) { projection = fields; return this; },
      eq(k: string, v: unknown) { filters.push(k + "=" + param(v)); return this; },
      in(k: string, v: string[]) { filters.push(k + " IN (" + v.map(param).join(",") + ")"); return this; },
      is(k: string, v: null) { expect(v).toBeNull(); filters.push(k + " IS NULL"); return this; },
      order(k: string, o: { ascending: boolean }) { order = " ORDER BY " + k + (o.ascending ? " ASC" : " DESC"); return this; },
      limit(n: number) { limit = " LIMIT " + n; return this; },
      insert(row: Record<string, unknown>) {
        mutation = "INSERT INTO " + table + "(" + Object.keys(row) + ") VALUES (" + Object.values(row).map(param) + ")";
        return this;
      },
      update(row: Record<string, unknown>) {
        mutation = "UPDATE " + table + " SET " + Object.entries(row).map(([k, v]) => k + "=" + param(v)).join(",");
        return this;
      },
      maybeSingle() { return execute(true); },
      then(resolve: (v: unknown) => void, reject: (e: unknown) => void) { return execute().then(resolve, reject); },
    };
  } } as unknown as SupabaseClient;
}

it("kişisel sonuç, grup dışı alan ve onaysız paylaşım komuta eklenemez", () => {
  const draft = { action: "share", kind: "card", id: randomUUID(), revision: null, version: "c".repeat(64) };
  expect(groupCommand.safeParse(draft).success).toBe(false);
  expect(groupCommand.safeParse({ ...draft, consent: false }).success).toBe(false);
  expect(groupCommand.safeParse({ ...draft, consent: true, kind: "conversation" }).success).toBe(false);
  expect(groupCommand.safeParse({ action: "view", member_id: randomUUID() }).success).toBe(false);
  expect(groupCommand.safeParse({ action: "finish", version: draft.version, choices: [0], correct: 1 }).success).toBe(false);
});

it("yalnız eşleşmiş iki üye, sürümlü izin, ortak hedef ve her öğrenciye özel tek sonuç", async () => {
  const pg = new PGlite();
  const db = client(pg);
  const [a, b, c, deck, card, doc] = Array.from({ length: 6 }, () => randomUUID());
  const duel = { id: randomUUID(), exam_prep_id: randomUUID(), creator_id: a,
    questions: [{ text: "1 + 1", options: ["0", "1", "2", "3"], answer: 2 }] };
  const run = (actor: string, command: GroupCommand) => groupRequest(db, duel, actor, groupCommand.parse(command));
  const view = async (user: string) => (await run(user, { action: "view" })).body as GroupView;
  try {
    await pg.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE profiles(id uuid PRIMARY KEY);
      CREATE TABLE prep_duels(id uuid PRIMARY KEY);
      CREATE TABLE duel_blocks(blocker_id uuid, blocked_user_id uuid);
      CREATE TABLE adaptive_learning_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,
        exam_prep_id uuid, event_type text, topic_key text, idempotency_key text UNIQUE, payload jsonb);
      CREATE TABLE flashcard_sets(id uuid PRIMARY KEY, user_id uuid, created_at timestamptz);
      CREATE TABLE flashcards(id uuid PRIMARY KEY, set_id uuid, front_text text, back_text text, sort_order int);
      CREATE TABLE documents(id uuid PRIMARY KEY, user_id uuid, file_name text, storage_path text, page_count int,
        source_page_count int, updated_at timestamptz, created_at timestamptz, mime_type text,
        status text, deleted_at timestamptz, part_of uuid);
      CREATE TABLE document_pages(document_id uuid, page_number int, text_content text, clean_text text);`);
    await pg.exec(readFileSync("supabase/migrations/20261231084000_private_duel_workspace.sql", "utf8"));
    await pg.query("INSERT INTO profiles VALUES ($1),($2),($3)", [a, b, c]);
    await pg.query("INSERT INTO prep_duels VALUES ($1)", [duel.id]);
    await pg.query("INSERT INTO flashcard_sets VALUES ($1,$2,now())", [deck, a]);
    await pg.query("INSERT INTO flashcards VALUES ($1,$2,'Nokta','Cümle sonu',0),(gen_random_uuid(),$2,'Diğer','ÖZEL',1)", [card, deck]);
    await pg.query("INSERT INTO documents VALUES ($1,$2,'ÖZEL',$3,1,1,now(),now(),'application/pdf','completed',null,null)",
      [doc, a, a + "/" + doc + "/kaynak.pdf"]);
    await pg.query("INSERT INTO document_pages VALUES ($1,1,'Noktalama',null)", [doc]);
    const invitation = await studyRequest(db, duel, a, { action: "invite" });
    expect((await run(a, { action: "view" })).status).toBe(404);
    await studyRequest(db, duel, b, { action: "join", invite: invitation!.invite! });
    expect((await run(c, { action: "view" })).status).toBe(404);
    expect((await view(b)).partner).toEqual({ card: null, document: null });
    expect((await run(b, { action: "choices", kind: "card" })).body).toEqual({ items: [] });
    const goal = { action: "goal", minutes: 15, revision: null } as const;
    expect((await run(b, goal)).status).toBe(404);
    expect((await run(a, goal)).status).toBe(200);
    expect((await view(b)).goal?.minutes).toBe(15);
    for (const kind of ["card", "document"] as const) {
      const id = kind === "card" ? card : doc;
      const preview = { action: "preview", kind, id } as const;
      expect((await run(b, preview)).status).toBe(404);
      const source = (await run(a, preview)).body as { version: string; material: object };
      const cmd = { ...preview, action: "share", version: source.version, consent: true, revision: null } as const;
      expect((await run(a, { ...cmd, version: "e".repeat(64) })).status).toBe(409);
      const both = await Promise.all([run(a, cmd), run(a, cmd)]);
      expect(both.map(r => r.status).sort()).toEqual([200, 409]);
      const revision = (await view(b)).partner[kind]!;
      const open = { action: "open", kind, revision } as const;
      expect((await run(b, open)).body).toEqual({ material: kind === "card" ?
        { kind, front: "Nokta", back: "Cümle sonu" } : { kind, pages: ["Noktalama"] } });
      expect((await run(b, { ...open, checkOnly: true })).body).toEqual({ valid: true });
      expect((await run(c, open)).status).toBe(404);
      expect((await run(b, { ...open, action: "withdraw" })).status).toBe(409);
      expect((await run(a, { ...open, action: "withdraw" })).status).toBe(200);
      expect((await run(a, cmd)).status).toBe(409);
      expect((await run(b, open)).status).toBe(404);
      const fresh = (await view(a)).mine[kind]!.revision;
      expect((await run(a, { ...cmd, revision: fresh })).status).toBe(200);
      expect((await run(b, open)).status).toBe(404);
      const access = { ...open, revision: (await view(b)).partner[kind]! };
      if (kind === "card") await pg.exec("UPDATE flashcards SET back_text = 'ÖZEL'");
      else await pg.exec("UPDATE documents SET deleted_at = now()");
      expect((await run(b, access)).status).toBe(404);
      await pg.query(kind === "card" ? "DELETE FROM flashcards WHERE id=$1" : "DELETE FROM documents WHERE id=$1", [id]);
      expect((await view(b)).partner[kind]).toBeNull();
    }
    const paper = (await view(a)).practice!;
    expect(paper.questions[0]).not.toHaveProperty("answer");
    const finish = { action: "finish" as const, version: paper.version, choices: [2] };
    expect((await run(a, finish)).status).toBe(200);
    expect((await view(b)).practice).toMatchObject({ completed: 1, myCorrect: null });
    expect((await run(b, { ...finish, choices: [1] })).status).toBe(200);
    expect((await run(b, finish)).status).toBe(409);
    expect((await view(a)).practice).toMatchObject({ completed: 2, myCorrect: 1 });
    expect((await view(b)).practice).toMatchObject({ completed: 2, myCorrect: 0 });
    await pg.query("INSERT INTO duel_blocks VALUES ($1,$2)", [b, a]);
    for (const member of [a, b]) expect((await run(member, { action: "view" })).status).toBe(404);
    await pg.exec("SET ROLE authenticated");
    await expect(pg.query("SELECT * FROM duel_group_work")).rejects.toMatchObject({ code: "42501" });
    await pg.exec("RESET ROLE; GRANT SELECT ON duel_group_work TO authenticated; SET ROLE authenticated");
    expect((await pg.query("SELECT * FROM duel_group_work")).rows).toHaveLength(0);
  } finally {
    await pg.close();
  }
}, 30000);
