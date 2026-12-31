import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { TEACHER_CHARACTER_IDS, TEACHER_CHARACTER_METADATA_KEY } from "@/lib/teacher/characters";
import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import { practiceSchema, type Practice } from "./contract";
import { localDatabase, practiceRoot } from "./gate";

// Retain the original authored sample strictly by digest. All other files go through the page reader.
const id = z.string().uuid();
const catalog = z.object({
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  label: z.string(), intro: z.string(), problem: z.string(), solution: z.string(),
  definition: z.record(z.string(), z.unknown()),
});
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const directory = (root: string, userId: string) => join(root, "uploads", id.parse(userId));

export function uploadRoot() {
  const root = practiceRoot();
  return root && !localDatabase() && existsSync(join(root, "upload.json")) ? root : null;
}

async function published(dir: string, requestId: string) {
  const path = join(dir, id.parse(requestId), "lesson.json");
  const { definition } = JSON.parse(await readFile(path, "utf8"));
  const p = practiceSchema.parse(definition);
  if (p.upload?.requestId !== requestId) throw new Error("invalid_upload");
  return p;
}

export async function uploadsFor(userId: string) {
  const root = uploadRoot();
  if (!root) return [];
  const dir = directory(root, userId);
  if (!existsSync(dir)) return [];
  const names = (await readdir(dir)).filter(name => id.safeParse(name).success);
  const lessons = await Promise.all(names.map(name => published(dir, name)));
  return lessons.filter(p => p.userId === userId);
}

// The same concept and page can have more than one generated explanation.
// Only trust the LessonV3 that was published atomically with this practice.
export async function matchesUpload(p: Practice, lesson: unknown) {
  const root = uploadRoot();
  if (!root || !p.upload) return false;
  const path = join(directory(root, p.userId), p.upload.requestId, "lesson.json");
  const original = JSON.parse(await readFile(path, "utf8"));
  const saved = lessonV3Schema.safeParse(original.lesson);
  return saved.success && isDeepStrictEqual(saved.data, lesson) &&
    isDeepStrictEqual(practiceSchema.parse(original.definition), p);
}

export async function uploadedPdf(p: Practice) {
  const root = uploadRoot();
  if (!root || !p.upload) return null;
  const bytes = await readFile(join(directory(root, p.userId), p.upload.requestId, "source.pdf")).catch(() => null);
  return bytes && digest(bytes) === p.upload.sha256 ? bytes : null;
}

function sampleLesson(content: z.infer<typeof catalog>, file: string) {
  const common = { concept: content.definition.concept, source: { file, page: content.definition.page } };
  return lessonV3Schema.parse({ format: 3, title: content.label, screens: [
    { ...common, heading: "Kısa anlatım", blocks: [{ type: "text", text: content.intro }] },
    { ...common, heading: "Çözümlü örnek", blocks: [
      { type: "example", example: { prompt: content.problem, solution: content.solution } },
    ] },
  ] });
}

export const selectionSchema = z.object({
  page: z.number().int().min(1).max(100),
  level: z.enum(["unsure", "new", "familiar"]),
  skipCheck: z.boolean().optional(),
  listen: z.boolean().optional(),
  goal: z.enum(["understand", "use", "compare"]).optional(),
});
type Selection = z.infer<typeof selectionSchema>;

function guide(method: NonNullable<Practice["general"]>["method"], metadata: Record<string, unknown>,
  level: Selection["level"], goal: Selection["goal"]) {
  const preferred = z.enum(TEACHER_CHARACTER_IDS).safeParse(metadata[TEACHER_CHARACTER_METADATA_KEY]);
  const match = lessonFit(method, level, goal);
  if (!preferred.success) return match;
  return {
    teacher: preferred.data,
    reason: "Ayarlarındaki öğretmen tercihini kullanıyoruz.",
    ...(match.teacher !== preferred.data ? { alternative: match } : {}),
  };
}

function lessonFit(method: NonNullable<Practice["general"]>["method"], level: Selection["level"], goal: Selection["goal"]) {
  if (!method && goal === "use") return { teacher: "aras", reason: "Aras çözümlü örneği adım adım uygulamana yardım edecek." };
  if (!method && goal === "compare") return { teacher: "duru", reason: "Duru örnekteki ayrımları görmene yardım edecek." };
  if (method === "contrast" && level === "familiar" && goal === "use") {
    return { teacher: "aras", reason: "Konuyu biraz biliyor ve uygulamak istiyorsun. Aras iki görevi kısa bir örnekle ayıracak." };
  }
  if (method === "scale") return { teacher: "aras", reason: "Aras iki miktarın nasıl birlikte değiştiğini adım adım gösterecek." };
  if (method === "narrative") return { teacher: "duru", reason: "Duru aynı olayı farklı anlatımlardan karşılaştıracak." };
  return { teacher: "bilge", reason: method === "contrast" ? "Bilge birbirine karışan iki görevi ayıracak." : "Bilge temel fikri açıklayacak." };
}

// Share an in-flight request within this process. The atomic rename below also
// protects against a second worker. No branch of this adapter can debit credit.
const running = new Map<string, Promise<string>>();
export async function saveUpload(userId: string, requestId: string, file: string, bytes: Buffer,
  input: Selection = { page: 1, level: "unsure" }, metadata: Record<string, unknown> = {},
  attached?: { documentId: string; fingerprint: string }) {
  const root = uploadRoot();
  if (!root) throw new Error("upload_closed");
  if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")) || bytes.length > 512 * 1024) return "unsupported";
  const dir = directory(root, userId);
  const dest = join(dir, id.parse(requestId));
  const { page, level, skipCheck = false, listen = false, goal } = selectionSchema.parse(input);
  const sha256 = digest(bytes);
  const key = JSON.stringify([dest, file, sha256, page, level, skipCheck, listen, goal, attached]);
  const pending = running.get(key);
  if (pending) return pending;
  const job = publish().finally(() => running.delete(key));
  running.set(key, job);
  return job;

  async function replay() {
    const prior = await published(dir, requestId);
    return prior.userId === userId && prior.file === file && prior.upload?.sha256 === sha256 &&
      prior.upload.attachment === attached?.fingerprint && (!attached || attached.documentId === prior.documentId) &&
      !!prior.general?.listen === listen && prior.general?.goal === goal && !!prior.general?.skipCheck === skipCheck && prior.page === page && (prior.general?.level ?? "unsure") === level && await uploadedPdf(prior)
      ? prior.prepId : "conflict";
  }

  async function publish() {
    if (existsSync(dest)) return replay();
    const sample = catalog.parse(JSON.parse(await readFile(join(root!, "upload.json"), "utf8")));
    if (sha256 === sample.sha256 && page !== sample.definition.page) return "page_missing";
    const data = sha256 === sample.sha256
      ? { definition: sample.definition, lesson: sampleLesson(sample, file) }
      : await (await import("./page-lesson")).pageLesson(bytes, file, page);
    if (typeof data === "string") return data;
    const { lesson } = data;
    const general = z.object({ teacherBoard: z.boolean(), method: z.enum(["scale", "contrast", "narrative"]).optional() }).parse(data.definition.general);
    const validated = practiceSchema.safeParse({
      ...data.definition, userId, documentId: attached?.documentId ?? randomUUID(), prepId: randomUUID(), topicId: randomUUID(),
      nodeId: randomUUID(), generationId: randomUUID(), attemptId: randomUUID(),
      general: { ...general, ...guide(general.method, metadata, level, goal), level, goal, listen, ...(skipCheck ? { skipCheck } : {}) },
      file, sourceHref: undefined, upload: { requestId, sha256, attachment: attached?.fingerprint },
    });
    if (!validated.success) return "insufficient";
    const definition = validated.data;
    const prep = { id: definition.prepId, user_id: userId, exam_type: "local_general",
      exam_date: null, target_score: null, document_id: definition.documentId };
    // Publish the exact PDF, source, attempt and dated-flow discriminator together. Retries never reset progress.
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const temp = await mkdtemp(join(dir, ".pending-"));
    try {
      await writeFile(join(temp, "source.pdf"), bytes, { mode: 0o600 });
      await writeFile(join(temp, "lesson.json"), JSON.stringify({ definition, lesson, prep }), { mode: 0o600 });
      await rename(temp, dest);
      return prep.id;
    } catch (error) {
      if (!["ENOTEMPTY", "EEXIST"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      return replay();
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }
}
