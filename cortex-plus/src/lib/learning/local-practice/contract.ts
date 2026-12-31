import "server-only";
import { z } from "zod";
import { lightAnswers, lightContext, lightFeedback, lightRetry } from "./light-role";
import { methodHint } from "../response-evidence";
import { ratioFeedback, type RatioIssue } from "../ratio-reasoning";
import { gradeSectionCheck } from "@/lib/learning/lesson-play";
import { sectionCheckSchema } from "@/lib/learning/teaching-standards";
import { decideNext } from "@/lib/learning/decide-next";
import { teacherCharacter, TEACHER_CHARACTER_IDS, type TeacherCharacterId } from "@/lib/teacher/characters";
import { nearDuplicate } from "@/lib/learning/item-dedup";
import type { PracticeView } from "./types";
import type { MeaningReader } from "../answer-meaning";
import { resolveLocalMeaning } from "./local-meaning";

const id = z.string().uuid();
const label = z.string().trim().min(2).max(160);
const task = z.object({
  check: sectionCheckSchema,
  feedbackFromSource: z.boolean().optional(),
  // Authored alternatives are complete phrases, never regular expressions or executable code.
  alternatives: z.array(z.array(label).max(12)).max(4).optional(),
  misconceptions: z.array(z.object({ phrase: label, point: z.number().int().min(0).max(3) })).max(16).default([]),
}).refine(({ check }) => check.type === "explain" ? !!check.expectedPoints?.length :
  check.type === "numerical" && !!check.answer, "Açık soru anahtarı eksik");
export const practiceSchema = z.object({
  userId: id, prepId: id, nodeId: id, attemptId: id, generationId: id, topicId: id,
  documentId: id, conceptId: label, concept: label, version: z.number().int().positive(),
  page: z.number().int().positive(), file: label,
  sourceHref: z.string().regex(/^\/ornek\/[a-zA-Z0-9_-]+\.pdf$/).optional(),
  upload: z.object({ requestId: id, attachment: z.string().regex(/^[a-f0-9]{64}$/).optional(), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).optional(),
  // Present only in a local, explicitly authored general-learning manifest.
  general: z.object({ teacherBoard: z.boolean(), skipCheck: z.boolean().optional(), level: z.enum(["unsure", "new", "familiar"]).optional(),
    teacher: z.enum(TEACHER_CHARACTER_IDS).optional(), reason: label.optional(),
    alternative: z.object({ teacher: z.enum(TEACHER_CHARACTER_IDS), reason: label }).optional(),
    method: z.enum(["scale", "contrast", "narrative"]).optional(),
    goal: z.enum(["understand", "use", "compare"]).optional(), listen: z.boolean().optional() }).optional(),
  board: z.unknown().optional(),
  repairs: z.array(z.object({ text: z.string().trim().min(8).max(600), board: z.unknown().optional() })).min(1).max(4),
  apply: task, retry: task, transfer: task,
}).refine((p) => {
  if (p.upload && (!p.general || p.sourceHref)) return false;
  const tasks = [p.apply, p.retry, p.transfer];
  return tasks.every(({ check, misconceptions }, i) =>
    !tasks.slice(0, i).some((prev) => nearDuplicate(check.prompt, prev.check.prompt)) &&
    (check.expectedPoints?.length ?? 1) <= p.repairs.length &&
    misconceptions.every((m) => m.point < p.repairs.length));
}, "Bağımsız sorular ve her ölçüt için onarım gerekli");

export type Practice = z.infer<typeof practiceSchema>;
export type Command = { teacher?: TeacherCharacterId | "auto"; action: "teacher" | "next" | "submit" | "help" | "defer"; requestId: string; revision: number; text?: string };
export type Checkpoint = {
  revision: number;
  phase: "intro" | "example" | "apply" | "repair" | "retry" | "result" | "report";
  answers: Partial<Record<"apply" | "retry" | "transfer", { correct: boolean; at: number; point?: number; ratioIssue?: RatioIssue; lightIssue?: number }>>;
  teacher?: TeacherCharacterId;
  supportRequested?: boolean;
  deferred?: boolean;
  completedAt?: number;
  dueAt?: number;
  /** PostgreSQL compares the exact instant before timestamps are rounded for display. */
  available?: boolean;
};
export const initialCheckpoint: Checkpoint = { phase: "intro", revision: 0, answers: {} };
export const DAY = 24 * 60 * 60 * 1000;

export function assessPracticeResponse(item: Practice["apply"], text: string) {
  const rubric = item.alternatives?.length || item.misconceptions?.length ? item : undefined;
  return gradeSectionCheck(item.check, { text }, rubric);
}

function grade(p: Practice, item: Practice["apply"], text: string) {
  const verdict = assessPracticeResponse(item, text);
  if (verdict.unmeasured && !verdict.clarification && lightContext(p, item)) {
    const role = gradeSectionCheck(item.check, { text }, lightAnswers);
    if (!role.unmeasured && !role.half) {
      return { correct: role.correct, point: 0, lightIssue: role.repairPoint };
    }
  }
  if (verdict.unmeasured || verdict.half) return null;
  return { correct: verdict.correct, point: verdict.repairPoint ?? 0, ratioIssue: verdict.ratioIssue };
}

// The dated engine retains its own priorities. A single undated lesson has no
// exam, test score or plan entitlement. Supply only the real node and review.
function guidance(p: Practice, phase: PracticeView["phase"], state: Checkpoint, now: number) {
  if (!p.upload || !p.general) return {};
  const { level, goal, listen, method } = p.general;
  const teacher = state.teacher ?? p.general.teacher;
  const reason = state.teacher ? "Bu ders için seçtiğin öğretmenle ilerliyoruz." : p.general.reason;
  const opening = method === "contrast" ? "Işığın görevini ve şekerin hangi maddelerden yapıldığını ayıralım." :
    method === "scale" ? "İki miktarın nasıl birlikte değiştiğini izleyelim." :
    method === "narrative" ? "Olayı yaşayanla sonradan yorumlayanı ayıralım." : "";
  const detail = level === "new" ? " Her adımı tek tek ele alalım." :
    level === "familiar" ? " Bildiğin noktaları kısa tutalım." : "";
  const decision = decideNext({
    today: new Date(now).toISOString().slice(0, 10), examDate: null, paidPlan: false,
    nodes: [{ id: p.nodeId, kind: "lesson", title: p.concept, topicId: p.topicId, sortOrder: 0,
      status: state.completedAt == null ? "ready" : "done" }],
    units: [{ id: p.topicId, label: p.concept, sortOrder: 0, prerequisiteIds: [] }],
    states: new Map(), lastTestUnitId: null, reviewsDue: phase === "transfer" ? 1 : 0,
  });
  const reasonText = decision.rule === "reviews_due" ? "En az bir gün geçti. Yeni bir durumda yardımsız dene." : {
    intro: goal === "use" ? "Günlük hayatta kullanmak için önce kuralı görelim." :
      goal === "compare" ? "Karşılaştırma için önce temel ayrımı tanıyalım." : "Önce sayfadaki ana fikri birlikte anlayalım.",
    example: "Şimdi fikrin nasıl kullanıldığını görelim.",
    apply: "İstersen kendi başına dene. Geçersen yanıt kaydetmeyiz.",
    repair: state.supportRequested
      ? methodHint(p.apply.check.prompt, p.apply.check.type === "numerical" ? "numerical" : "explain") ?? "Yardım istedin. Farklı bir yoldan bakalım."
      : "Karışan noktayı farklı bir yoldan inceleyelim.",
    retry: "Yeni bir örnekle neyin netleştiğini görebilirsin.",
    result: state.deferred ? "Uygulamayı erteledin. Bu adım ölçülmedi." :
      (state.answers.retry ?? state.answers.apply)?.correct ? "Bu örneği çözdün. Şimdi başka bir konu seçebilirsin." :
        "Bu nokta hâlâ karışıyor. İstersen örneği tekrar incele.",
    transfer: "Yardımsız yeni bir örnek deneyebilirsin.",
    report: state.answers.transfer?.correct ? "Bu konu için yeni bir kanıtın var." : "Tekrar için çözümlü örneğe dönebilirsin.",
  }[phase];
  const outcomes = Object.fromEntries(Object.entries(state.answers).map(([key, a]) => [key, a.correct]));
  return { uploaded: true, teacherName: teacherCharacter(teacher).name, teacherId: teacherCharacter(teacher).id,
    override: state.teacher, listen, reasonText,
    ...(phase === "intro" && opening ? { opening: opening + detail } : {}),
    ...(phase === "repair" && state.supportRequested ? { assisted: true } : {}),
    ...(phase === "result" || phase === "report" ? { outcomes, assisted: state.supportRequested } : {}),
    ...(phase === "example" && p.general.skipCheck ? { skipCheck: true } : {}),
    ...(reason ? { teacherReason: reason } : {}),
    ...(p.general.alternative && p.general.alternative.teacher !== teacher
      ? { alternative: p.general.alternative } : {}),
    ...(phase === "result" && state.deferred ? { deferred: true } : {}) };
}

export function view(p: Practice, state: Checkpoint, now: number): PracticeView {
  const { revision, answers, dueAt } = state;
  const phase = state.phase === "result" && dueAt != null && (state.available ?? now >= dueAt) ? "transfer" : state.phase;
  const question = phase === "apply" || phase === "retry" || phase === "transfer" ? p[phase].check : null;
  const href = p.upload ? "/api/learning/general-lesson?documentId=" + p.documentId +
    (p.upload.attachment ? "&prepId=" + p.prepId : "") : p.sourceHref;
  const step = answers.transfer ? "transfer" : answers.retry ? "retry" : "apply";
  const last = answers[step];
  // Keep the later keys out of the shared help material. Reveal only the explanation
  // belonging to a measured miss, after that specific question has closed.
  const secondMiss = step === "retry" && answers.apply?.correct === false && last?.correct === false;
  const coaching = !question && last?.correct === false && last.ratioIssue
    ? ratioFeedback(p[step].check.prompt, last.ratioIssue, secondMiss) : undefined;
  // Old lessons use one criterion. New pages carry an authored repair per role.
  // Never introduce the analogy for a different source with the same point index.
  const role = last?.lightIssue != null && lightContext(p, p[step]) ? last.lightIssue :
    p.conceptId === "light-as-energy" && last?.point != null && p.repairs[last.point]?.text === lightFeedback[last.point]
      ? last.point : undefined;
  const light = !question && last?.correct === false && role != null
    ? (secondMiss ? lightRetry : lightFeedback)[role] : undefined;
  const feedback = light ?? (coaching ? coaching.message + " " + coaching.explanation : !question && last?.correct === false && p[step].feedbackFromSource
    ? p[step].check.explanation : undefined);
  const repair = phase === "repair" && state.supportRequested ? p.repairs[0] :
    last?.point == null ? null : p.repairs[last.point];
  const evidence = answers.transfer?.correct ? "delayed" : answers.transfer ? "review" :
    answers.retry?.correct ? "after_repair" : answers.apply?.correct ? "initial" : "none";
  return {
    ...guidance(p, phase, state, now),
    phase, revision, evidence, concept: p.concept, file: p.file, page: p.page,
    ...(href ? { sourceHref: href + "#page=" + p.page } : {}),
    board: phase === "repair" ? !!repair?.board : !!p.board && (phase === "intro" || !!p.general),
    ...(p.general ? { general: true, openBoard: phase === "intro" && !!p.board && p.general.teacherBoard } : {}),
    ...(question ? { prompt: question.prompt } : {}),
    ...(feedback ? { feedback } : repair && !question ? { feedback: repair.text } : {}),
    ...(phase === "result" ? { dueAt } : {}),
  };
}

export function advance(p: Practice, state: Checkpoint, cmd: Command, now: number): Checkpoint | "unclear" | "conflict" {
  return advanceChecked(p, state, cmd, now);
}

export async function advanceWithMeaning(p: Practice, state: Checkpoint, command: Command, now: number, reader?: MeaningReader) {
  const cmd = { ...command };
  const initial = advance(p, state, cmd, now);
  if (initial !== "unclear" || cmd.action !== "submit" || !cmd.text || cmd.text.trim().length > 600) return initial;
  const { phase } = view(p, state, now);
  if (phase !== "apply" && phase !== "retry" && phase !== "transfer") return initial;
  // Kısmi yanıtı öğretmene tamamlattırma. Düzeltilmiş metin aynı adımda yeniden değerlendirilir.
  if (p[phase].check.type !== "explain" || assessPracticeResponse(p[phase], cmd.text).clarification) return initial;
  const decision = await resolveLocalMeaning(p, phase, cmd, reader);
  if (!decision) return initial;
  return advanceChecked(p, state, cmd, now, { correct: decision.correct, point: decision.repairPoint ?? 0 });
}

// Only this module can supply a verified result. A command never carries a grade.
function advanceChecked(p: Practice, state: Checkpoint, cmd: Command, now: number,
  verified?: { correct: boolean; point: number; ratioIssue?: RatioIssue; lightIssue?: number }): Checkpoint | "unclear" | "conflict" {
  if (cmd.revision !== state.revision) return "conflict";
  const { phase } = view(p, state, now);
  const next = { ...state, revision: state.revision + 1 };
  if (cmd.action === "teacher") {
    if (!p.upload || !p.general || !cmd.teacher || cmd.text !== undefined || state.revision >= 26) return "conflict";
    return { ...next, teacher: cmd.teacher === "auto" ? undefined : cmd.teacher };
  }
  if (cmd.teacher !== undefined) return "conflict";
  if (cmd.action === "help" || cmd.action === "defer") {
    if (!p.upload || !p.general || cmd.text !== undefined) return "conflict";
    if (cmd.action === "help") return phase === "apply"
      ? { ...next, phase: "repair", supportRequested: true } : "conflict";
    if (!["example", "apply", "repair", "retry"].includes(phase)) return "conflict";
    return { ...next, phase: "result", deferred: true, completedAt: now, dueAt: now + DAY };
  }
  if (cmd.action === "next") {
    if (phase === "intro") return { ...next, phase: "example" };
    if (phase === "example") return p.upload && p.general?.skipCheck
      ? { ...next, phase: "result", deferred: true, completedAt: now, dueAt: now + DAY }
      : { ...next, phase: "apply" };
    if (phase === "repair") return { ...next, phase: "retry" };
    return "conflict";
  }
  if (cmd.action !== "submit" || (phase !== "apply" && phase !== "retry" && phase !== "transfer")) return "conflict";
  const text = cmd.text?.trim();
  if (!text || text.length > 600 || (p.upload && /[?？]/u.test(text))) return "unclear";
  const outcome = grade(p, p[phase], text) ?? verified;
  if (!outcome) return "unclear";
  next.answers = { ...state.answers, [phase]: {
    at: now, correct: outcome.correct,
    ...(outcome.ratioIssue ? { ratioIssue: outcome.ratioIssue } : {}),
    ...(outcome.lightIssue != null ? { lightIssue: outcome.lightIssue } : {}),
    ...(!outcome.correct ? { point: outcome.point } : {}),
  } };
  if (phase === "transfer") return { ...next, phase: "report" };
  if (phase === "apply" && !outcome.correct) return { ...next, phase: "repair" };
  return { ...next, phase: "result", completedAt: now, dueAt: now + DAY };
}
