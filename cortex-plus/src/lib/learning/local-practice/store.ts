import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { link, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { advanceWithMeaning, initialCheckpoint, practiceSchema, view, type Checkpoint, type Command, type Practice } from "./contract";
import type { MeaningReader } from "../answer-meaning";
import { localDatabase, practiceRoot } from "./gate";
import { uploadsFor } from "./uploads";

export { practiceRoot };

async function json(path: string) {
  return JSON.parse(await readFile(path, "utf8")) as unknown;
}

export async function localScope(userId: string) {
  const root = practiceRoot();
  if (!root) return null;
  const content = z.array(practiceSchema).max(32).parse(await json(join(root, "lessons.json")));
  content.push(...await uploadsFor(userId));
  const database = !!localDatabase();
  const now = database ? 0 : z.number().int().positive().safe().parse(await json(join(root, "clock.json")));
  return { root, now, database, lessons: content.filter((lesson) => lesson.userId === userId) };
}

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
// Include the full authored contract. A changed source, task, attempt or generation cannot inherit evidence.
const file = (root: string, p: Practice, rev: number) => join(root, digest(p) + "." + rev + ".json");
type Entry = { state: Checkpoint; requestId: string; fingerprint: string };

async function readEntry(root: string, p: Practice, revision: number): Promise<Entry | null> {
  try {
    const row = await json(file(root, p, revision)) as Entry;
    if (row.state.revision !== revision) throw new Error("checkpoint_invalid");
    return row;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function current(root: string, p: Practice) {
  const entries: Entry[] = [];
  for (let revision = 1; revision <= (p.upload ? 32 : 6); revision++) {
    const entry = await readEntry(root, p, revision);
    if (!entry) break;
    entries.push(entry);
  }
  return { state: entries.at(-1)?.state ?? initialCheckpoint, entries };
}

export async function persist(root: string, p: Practice, cmd: Command, now: number, reader?: MeaningReader) {
  const { state, entries } = await current(root, p);
  const fingerprint = digest([cmd.action, cmd.revision, cmd.text ?? "", ...(cmd.teacher ? [cmd.teacher] : [])]);
  const prior = entries.find((row) => row.requestId === cmd.requestId);
  if (prior) return prior.fingerprint === fingerprint ? view(p, state, now) : "conflict";
  const next = await advanceWithMeaning(p, state, cmd, now, reader);
  if (typeof next === "string") return next;
  const entry: Entry = { state: next, requestId: cmd.requestId, fingerprint };
  const temp = join(root, randomUUID() + ".tmp");
  await writeFile(temp, JSON.stringify(entry), { mode: 0o600, flag: "wx" });
  try {
    // Publish a complete file once. Concurrent requests cannot replace the winning revision.
    await link(temp, file(root, p, next.revision));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const winner = await readEntry(root, p, next.revision);
    if (winner?.requestId !== cmd.requestId || winner.fingerprint !== fingerprint) return "conflict";
    return view(p, winner.state, now);
  } finally {
    await unlink(temp);
  }
  return view(p, next, now);
}
