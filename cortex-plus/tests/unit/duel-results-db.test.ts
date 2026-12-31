import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { duelCode, duelRank, publicQuestions, scoreDuel, type DuelQuestion } from "@/lib/learning/duel";

// K064. The shared link and public page use the server. Verify the direct
// database policies separately so a classmate cannot query other raw results.
it("aynı davette doğru sayısı önce gelir, dış hesap yanıtları ve sonuçları okuyamaz", async () => {
  const db = new PGlite();
  const [owner, fast, slow, outside, prep] = Array.from({ length: 5 }, () => crypto.randomUUID());
  try {
    await db.exec(`
      CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('app.student',true),'')::uuid
      $$;
      CREATE TABLE profiles(id uuid PRIMARY KEY);
      CREATE TABLE exam_preps(id uuid PRIMARY KEY);`);
    await db.exec(readFileSync("supabase/migrations/20260930120000_prep_duels.sql", "utf8"));
    await db.exec("GRANT SELECT ON prep_duels, prep_duel_runs TO authenticated");
    await db.query("INSERT INTO profiles SELECT unnest($1::uuid[])", [[owner, fast, slow, outside]]);
    await db.query("INSERT INTO exam_preps VALUES ($1)", [prep]);
    const questions: DuelQuestion[] = Array.from({ length: 7 }, (_, index) => ({
      text: String(index + 1) + " + 1", options: [2, 3, 4, 5].map(n => String(n + index)), answer: 0,
    }));
    const code = duelCode();
    await db.query("INSERT INTO prep_duels(exam_prep_id, creator_id, title, questions, share_code) VALUES ($1,$2,$3,$4,$5)",
      [prep, owner, "Toplama", JSON.stringify(questions), code]);
    for (const id of [fast, slow]) {
      const { rows: [invite] } = await db.query<{ id: string; questions: DuelQuestion[] }>(
        "SELECT id,questions FROM prep_duels WHERE share_code=$1", [code]);
      const view = publicQuestions(invite.questions);
      expect(view).toEqual(questions.map(q => ({ text: q.text, options: q.options })));
      const answers = view.map((_, i) => ({ ms: id === fast ? 20 : 19900, choice: id === fast && i === 0 ? 1 : 0 }));
      const result = scoreDuel(invite.questions, answers);
      await db.query("INSERT INTO prep_duel_runs(duel_id,player_id,display_name,answers,correct,score) VALUES ($1,$2,$3,$4,$5,$6)",
        [invite.id, id, id === fast ? "A" : "B", JSON.stringify(answers), result.correct, result.score]);
    }
    await db.exec("SET ROLE authenticated");
    const asStudent = async (id: string) => {
      await db.query("SELECT set_config('app.student',$1,false)", [id]);
      return (await db.query<{ player_id: string; score: number; correct: number }>(
        "SELECT player_id, score, correct FROM prep_duel_runs ORDER BY correct DESC, score DESC, created_at ASC")).rows;
    };
    const board = await asStudent(owner);
    expect(board.map(row => row.player_id)).toEqual([slow, fast]);
    expect(board[1].score).toBeGreaterThan(board[0].score);
    expect(board.map(row => duelRank(board, row))).toEqual([1, 2]);
    for (const id of [slow, fast]) expect((await asStudent(id)).map(row => row.player_id)).toEqual([id]);
    expect(await asStudent(outside)).toEqual([]);
    expect((await db.query("SELECT questions FROM prep_duels")).rows).toEqual([]);
  } finally {
    await db.close();
  }
}, 30_000);
