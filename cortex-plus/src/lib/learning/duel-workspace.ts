import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { allowed, inPair, pairedResults } from "./duel-group";
import { DUEL_QUESTIONS, publicQuestions, scoreDuel, type DuelPublicQuestion } from "./duel";
import { materialChoices, readMaterial, versionOf, type MaterialKind } from "./duel-material";

const uuid = z.string().uuid();
const version = z.string().regex(/^[0-9a-f]{64}$/);
const source = { kind: z.enum(["card", "document"]) };
export const groupCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("view") }).strict(),
  z.object({ action: z.literal("choices"), ...source }).strict(),
  z.object({ action: z.literal("preview"), ...source, id: uuid }).strict(),
  z.object({ action: z.literal("share"), ...source, id: uuid, version, revision: uuid.nullable(), consent: z.literal(true) }).strict(),
  z.object({ action: z.literal("withdraw"), ...source, revision: uuid }).strict(),
  z.object({ action: z.literal("open"), ...source, revision: uuid, checkOnly: z.literal(true).optional() }).strict(),
  z.object({ action: z.literal("goal"), minutes: z.number().int().min(1).max(180), revision: uuid.nullable() }).strict(),
  z.object({ action: z.literal("finish"), version, choices: z.array(z.number().int().min(0).max(4)).min(1).max(DUEL_QUESTIONS) }).strict(),
]);
export type GroupCommand = z.infer<typeof groupCommand>;
export type GroupView = {
  goal: { revision: string; minutes: number } | null;
  mine: Record<MaterialKind, { revision: string; shared: boolean } | null>;
  partner: Record<MaterialKind, string | null>;
  practice: { questions: DuelPublicQuestion[]; version: string; completed: number; myCorrect: number | null } | null;
};
const paper = z.array(z.object({
  text: z.string().trim().min(1), options: z.array(z.string().trim().min(1)).min(2).max(5),
  answer: z.number().int().nonnegative(),
}).refine(q => q.answer < q.options.length && new Set(q.options).size === q.options.length)).min(1).max(DUEL_QUESTIONS);

const table = "duel_group_work";
type Row = {
  member_id: string; kind: MaterialKind | "goal" | "practice"; revision: string;
  source_version: string | null; card_id: string | null; document_id: string | null; amount: number | null;
};
type Duel = { id: string; creator_id: string; exam_prep_id: string; questions: unknown };
const missing = { status: 404, body: { error: "not_available" } };
const conflict = { status: 409, body: { error: "stale" } };
const ok = (body: object) => ({ status: 200, body });

/** Açık oyun, paylaşım kodu ve hatta kullanılmamış davet okuma izni vermez. */
export async function groupRequest(db: SupabaseClient, duel: Duel, user: string, cmd: GroupCommand) {
  const pair = await pairedResults(db, duel, user);
  const entry = pair?.audience.entry;
  if (!entry?.state.partner) return missing;
  const tag = entry.state.partner;
  const scope = () => db.from(table).select("member_id,kind,revision,source_version,card_id,document_id,amount")
    .eq("duel_id", duel.id).eq("partner_tag", tag);
  const result = await scope().limit(9);
  if (result.error) throw new Error("group_read_failed");
  const rows = (result.data ?? []) as Row[];
  if (rows.some(r => !inPair(duel, entry, r.member_id))) return missing;
  const peer = rows.find(r => r.member_id !== user)?.member_id;
  if (peer && !(await allowed(db, duel, peer))) return missing;

  const own = (kind: Row["kind"]) => rows.find(r => r.member_id === user && r.kind === kind);
  const sharedId = (row: Row) => row.kind === "card" ? row.card_id : row.document_id;
  const received = (kind: MaterialKind) => rows.find(r => r.member_id !== user && r.kind === kind && sharedId(r));
  const current = (kind: MaterialKind) => {
    const row = own(kind);
    return row ? { revision: row.revision, shared: !!sharedId(row) } : null;
  };

  // İzin geri çekilince boş satır ve yeni sürüm kalır. Gecikmiş ilk paylaşım izni yeniden açamaz.
  async function write(kind: Row["kind"], revision: string | null, patch: Partial<Row>) {
    const key = { duel_id: duel.id, member_id: user, partner_tag: tag, kind };
    const value = { ...patch, revision: randomUUID() };
    const changes = revision === null
      ? db.from(table).insert({ ...key, ...value })
      : db.from(table).update(value).eq("duel_id", duel.id).eq("member_id", user)
        .eq("partner_tag", tag).eq("kind", kind).eq("revision", revision);
    const { data, error } = await changes.select("revision").maybeSingle();
    if (error?.code === "23505" || error?.code === "23503") return conflict;
    if (error) throw new Error("group_write_failed");
    return data ? ok({ saved: true }) : conflict;
  }

  switch (cmd.action) {
    case "goal":
      if (user !== duel.creator_id) return missing;
      return write("goal", cmd.revision, { amount: cmd.minutes });
    case "choices":
      return ok({ items: await materialChoices(db, user, cmd.kind) });
    case "preview":
    case "share": {
      const source = await readMaterial(db, user, cmd.kind, cmd.id);
      if (!source) return missing;
      if (cmd.action === "preview") return ok(source);
      if (source.version !== cmd.version || current(cmd.kind)?.shared) return conflict;
      return write(cmd.kind, cmd.revision, {
        source_version: source.version, [cmd.kind === "card" ? "card_id" : "document_id"]: cmd.id,
      });
    }
    case "withdraw":
      return write(cmd.kind, cmd.revision, { source_version: null, card_id: null, document_id: null });
    case "open": {
      const row = received(cmd.kind);
      if (!row || row.revision !== cmd.revision) return missing;
      const source = await readMaterial(db, row.member_id, cmd.kind, sharedId(row)!);
      if (!source || source.version !== row.source_version) return missing;
      // Kaynak okunurken izin değişmiş olabilir.
      const check = await scope().eq("member_id", row.member_id).eq("kind", cmd.kind)
        .eq("revision", cmd.revision).maybeSingle();
      if (check.error) throw new Error("grant_check_failed");
      if (!check.data || sharedId(check.data) !== sharedId(row) || !(await allowed(db, duel,
        user === duel.creator_id ? row.member_id : user))) return missing;
      return ok(cmd.checkOnly ? { valid: true } : { material: source.material });
    }
  }

  // Aynı kayıtlı sorular. Deneme sonucu düello sıralamasına veya öğrenme puanına yazılmaz.
  const parsed = paper.safeParse(duel.questions);
  const questions = parsed.success ? parsed.data : [];
  const visible = publicQuestions(questions);
  const revision = versionOf(duel.id, visible);
  const key = versionOf(duel.id, questions);
  const attempts = rows.filter(r => r.kind === "practice");
  const available = questions.length > 0 && attempts.every(r => r.source_version === key);
  if (cmd.action === "finish") {
    if (!available || cmd.version !== revision || cmd.choices.length !== questions.length ||
        cmd.choices.some((c, i) => c >= questions[i].options.length)) return conflict;
    const score = scoreDuel(questions, cmd.choices.map(choice => ({ choice, ms: 0 })));
    return write("practice", null, { source_version: key, amount: score.correct });
  }
  const goal = rows.find(r => r.kind === "goal" && r.member_id === duel.creator_id);
  return ok({
    goal: goal ? { revision: goal.revision, minutes: goal.amount! } : null,
    mine: { card: current("card"), document: current("document") },
    partner: { card: received("card")?.revision ?? null, document: received("document")?.revision ?? null },
    practice: available ? { questions: visible, version: revision, completed: attempts.length,
      myCorrect: own("practice")?.amount ?? null } : null,
  } satisfies GroupView);
}
