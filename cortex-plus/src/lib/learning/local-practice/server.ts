import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { layoutBoard } from "@/lib/board/layout";
import { parseBoardScript } from "@/lib/board/script";
import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import type { NodeContext } from "@/lib/learning/node/context";
import { assessPracticeResponse, view, type Practice } from "./contract";
import { readDatabase, writeDatabase } from "./postgres";
import { teacherCharacterFromMetadata, isTeacherCharacterId, TEACHER_CHARACTER_METADATA_KEY } from "@/lib/teacher/characters";
import { ownedAttachment } from "./attachment";
import { matchesUpload, uploadRoot, uploadedPdf } from "./uploads";
import { current, localScope, persist } from "./store";
import type { InlineBoard } from "./types";

async function activeLesson(service: SupabaseClient, p: Practice) {
  if (p.upload) {
    const { data: prep } = await service.from("exam_preps").select("exam_type, document_id, exam_date, target_score")
      .eq("user_id", p.userId).eq("id", p.prepId).maybeSingle();
    if (prep?.exam_type !== "local_general" || prep.document_id !== p.documentId ||
        prep.exam_date !== null || prep.target_score !== null || !await uploadedPdf(p)) return false;
  }
  if (p.upload?.attachment && (await ownedAttachment(service, p.userId, p.documentId))?.fingerprint !== p.upload.attachment) return false;
  const [{ data: attempt }, { data: document }] = await Promise.all([
    service.from("exam_prep_node_attempts").select("payload")
      .eq("user_id", p.userId).eq("exam_prep_id", p.prepId).eq("node_id", p.nodeId)
      .eq("topic_id", p.topicId).eq("id", p.attemptId).eq("generation_id", p.generationId)
      .eq("status", "active").maybeSingle(),
    service.from("documents").select("id").eq("id", p.documentId).eq("user_id", p.userId).is("deleted_at", null).maybeSingle(),
  ]);
  if (!document || attempt?.payload?.type !== "lesson" || attempt.payload.building) return false;
  // Do not silently replace any check or ignore additional screens in an ordinary lesson.
  const parsed = lessonV3Schema.safeParse(attempt.payload.lesson);
  if (!parsed.success || (p.upload && !await matchesUpload(p, parsed.data))) return false;
  const screens = parsed.data.screens;
  if (screens.length !== 2 || !screens.every((s) =>
    s.concept === p.concept && s.source?.file === p.file && s.source?.page === p.page &&
    s.blocks.length === 1) || screens[0].blocks[0].type !== "text") return false;
  const block = screens[1].blocks[0];
  if (block.type !== "example") return false;
  return { prompt: block.example.prompt, solution: block.example.solution };
}

function matchesSource(p: Practice, refs: unknown) {
  return Array.isArray(refs) && refs.some((ref) =>
    ref?.documentId === p.documentId && Array.isArray(ref.pages) && ref.pages.includes(p.page));
}

async function resolve(context: NodeContext, attemptId?: string, generationId?: string | null) {
  if (context.kind !== "lesson" || !context.teachingV2 || context.node.status !== "ready" ||
      !attemptId || !generationId || context.lessonFormat !== 3) return null;
  const scope = await localScope(context.userId);
  const p = scope?.lessons.find((row) => row.prepId === context.prepId && row.nodeId === context.nodeId &&
    row.topicId === context.topic?.id && row.attemptId === attemptId && row.generationId === generationId);
  if (!scope || !p || !matchesSource(p, context.topicSourceRefs)) return null;
  if (!await activeLesson(context.service, p)) return null;
  const state = scope.database ? await readDatabase(context.service, p) : (await current(scope.root, p)).state;
  if (!state) return null;
  return { ...scope, p, state, practice: view(p, state, scope.now) };
}

export async function practiceForResume(context: NodeContext, attemptId: string, generationId: string | null) {
  const loaded = await resolve(context, attemptId, generationId);
  return loaded ? { practice: loaded.practice } : {};
}

async function inlineBoard(root: string, raw: unknown, title: string): Promise<InlineBoard | null> {
  const { script, dropped } = parseBoardScript(raw, title);
  if (!script || dropped || script.steps.some((s) => !["say", "draw", "write", "highlight"].includes(s.type))) return null;
  const { model } = layoutBoard(script);
  if (!model.speech.length || !model.beats.length) return null;
  const clips: InlineBoard["clips"] = {};
  for (const line of model.speech) {
    // Only locally provisioned clips matching exact speech. No generation or paid audio fallback.
    const name = createHash("sha256").update(line.text).digest("hex");
    const path = join(root, name + ".clip");
    const raw = await readFile(path, "utf8").catch(() => null);
    if (!raw) continue;
    const clip = z.object({ mp3: z.string().min(4).max(200000).base64(), durationMs: z.number().positive().max(60000) }).safeParse(JSON.parse(raw));
    if (clip.success) clips[line.id] = clip.data;
  }
  return { model, clips };
}

const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

// Entered only through withUser → loadNodeContext → grade-check. The client cannot
// choose the task, due date, rubric, source or stored outcome.
export async function localPracticeAction(context: NodeContext) {
  try {
    const { lessonTurn, attemptId, generationId, clientRequestId, checkAnswer } = context.parsed.data;
    const loaded = await resolve(context, attemptId, generationId);
    if (!loaded || !lessonTurn) return fail(404, "not_found");
    const { root, p, now, practice, state } = loaded;
    if (lessonTurn.action === "board") {
      if (!practice.board || lessonTurn.revision !== practice.revision) return fail(409, "conflict");
      // An unaided check can be read on the board too, but only the stem is visible.
      const raw = practice.prompt ? { title: "Uygulama", steps: [
        { type: "say", text: practice.prompt }, { type: "write", text: practice.prompt },
      ] } : practice.phase === "repair" ? p.repairs[state.answers.apply?.point ?? 0]?.board : p.board;
      const board = await inlineBoard(root, raw, p.concept);
      return board ? NextResponse.json({ ok: true, board }) : fail(503, "no_board");
    }
    if (!clientRequestId || (lessonTurn.action === "teacher" &&
      (!p.upload || loaded.database || checkAnswer || !lessonTurn.teacher)) ||
      (lessonTurn.action !== "teacher" && lessonTurn.teacher)) return fail(400, "invalid_input");
    if ((lessonTurn.action === "help" || lessonTurn.action === "defer") && (!p.upload || loaded.database || checkAnswer)) {
      return fail(400, "invalid_input");
    }
    const command = { action: lessonTurn.action, revision: lessonTurn.revision,
      requestId: clientRequestId, text: checkAnswer?.text, teacher: lessonTurn.teacher };
    const outcome = loaded.database ? await writeDatabase(context.service, p, state, command)
      : await persist(root, p, command, now);
    if (outcome === "conflict") return fail(409, outcome);
    if (outcome === "unclear") {
      // Reuse only the local, non-scoring feedback. No second reader call or transfer hint.
      if (practice.phase === "apply" && command.action === "submit" && command.text && command.text.length <= 600) {
        const verdict = assessPracticeResponse(p.apply, command.text);
        if (verdict.unmeasured && verdict.clarification && verdict.message) {
          return NextResponse.json({ ok: false, error: outcome, feedback: verdict.message }, { status: 422 });
        }
      }
      return fail(422, outcome);
    }
    return NextResponse.json({ ok: true, practice: outcome });
  } catch {
    return fail(503, "practice_unavailable");
  }
}

// Only a pre-provisioned local lesson can enter here. Never synthesize an exam or
// resurrect a removed attempt when a source, node or ownership record is missing.
export async function generalLessonEntry(service: SupabaseClient, userId: string, prepId: string, documentId: string | null) {
  const scope = await localScope(userId);
  const rows = scope?.lessons.filter(p => p.general && p.prepId === prepId && p.documentId === documentId);
  if (!rows || rows.length !== 1 || !await authorizedLesson(service, userId, rows[0])) return null;
  const lesson = rows[0];
  return { title: lesson.concept, file: lesson.file, page: lesson.page, href: "/deneme-sinavlari/" + prepId + "/dugum/" + lesson.nodeId };
}

export async function duePractice(service: SupabaseClient, userId: string) {
  const scope = await localScope(userId);
  if (!scope) return null;
  for (const p of scope.lessons) {
    const state = scope.database ? await readDatabase(service, p) : (await current(scope.root, p)).state;
    if (!state || view(p, state, scope.now).phase !== "transfer") continue;
    if (await authorizedLesson(service, userId, p)) {
      return { concept: p.concept, href: "/deneme-sinavlari/" + p.prepId + "/dugum/" + p.nodeId };
    }
  }
  return null;
}

async function authorizedLesson(service: SupabaseClient, userId: string, p: Practice) {
  if (p.userId !== userId) return false;
  // Uploads recheck the complete undated preparation in activeLesson, also on direct node requests.
  if (!p.upload) {
    const { data: prep } = await service.from("exam_preps").select("id").eq("user_id", userId).eq("id", p.prepId).maybeSingle();
    if (!prep) return false;
  }
  const { data: node } = await service.from("exam_prep_nodes").select("id")
    .eq("exam_prep_id", p.prepId).eq("id", p.nodeId).eq("status", "ready").eq("kind", "lesson").maybeSingle();
  if (!node) return false;
  const { data: topic } = await service.from("exam_prep_topics").select("source_refs")
    .eq("exam_prep_id", p.prepId).eq("id", p.topicId).maybeSingle();
  return matchesSource(p, topic?.source_refs) && await activeLesson(service, p);
}

// One authorized attempt, shared by Studio and the tutor. Nothing is copied
// into a second gradebook. Recheck the file, owner and source references.
async function uploadedContext(service: SupabaseClient, userId: string, prepId: string) {
  if (!uploadRoot() || !z.string().uuid().safeParse(prepId).success) return null;
  const scope = await localScope(userId);
  const matches = scope?.lessons.filter(p => p.upload && p.prepId === prepId);
  if (!scope || !matches || matches.length !== 1) return null;
  const p = matches[0];
  const example = await authorizedLesson(service, userId, p);
  if (!example) return null;
  const { state } = await current(scope.root, p);
  return { p, example, point: view(p, state, scope.now) };
}

export async function lessonCharacter(service: SupabaseClient, userId: string, prepId: string | null | undefined,
  metadata: Record<string, unknown> | undefined) {
  const chosen = metadata?.[TEACHER_CHARACTER_METADATA_KEY];
  if (prepId && uploadRoot()) {
    const lesson = await uploadedContext(service, userId, prepId);
    if (lesson?.point.teacherId) return lesson.point.teacherId;
  }
  return isTeacherCharacterId(chosen) ? teacherCharacterFromMetadata(metadata) : null;
}

export async function studioLesson(service: SupabaseClient, userId: string, prepId: string) {
  const ctx = await uploadedContext(service, userId, prepId);
  if (!ctx) return null;
  const { p, point } = ctx;
  const evidence = {
    none: "Henüz doğrulanmış yanıt yok", initial: "İlk uygulama doğru",
    after_repair: "Tekrardan sonra doğru", delayed: "Gecikmeli uygulama doğru", review: "Tekrar öneriliyor",
  }[point.evidence];
  // Reuse only the worked example. Never expose a check or its rubric,
  // or offer a reminder while an independent answer is due.
  const review = point.phase === "result" || point.phase === "report";
  return { title: p.concept, page: p.page, ...(review ? { card: ctx.example } : {}), evidence: point.deferred && !Object.keys(point.outcomes ?? {}).length
    ? "Ölçülmedi" : evidence, reason: point.reasonText,
    href: "/deneme-sinavlari/" + p.prepId + "/dugum/" + p.nodeId };
}

// Never guess a node or disclose answers, IDs or the next question.
export async function tutorCheckpoint(service: SupabaseClient, userId: string, prepId: string) {
  const scope = await localScope(userId);
  if (!scope) return "";
  const matches = scope.lessons.filter((p) => p.prepId === prepId);
  if (matches.length !== 1) return "";
  const p = matches[0];
  if (!await authorizedLesson(service, userId, p)) return "";
  const state = scope.database ? await readDatabase(service, p) : (await current(scope.root, p)).state;
  if (!state || (!p.upload && state.revision < 1)) return "";
  const point = view(p, state, scope.now);
  const phase = {
    intro: "anlatım", example: "çözümlü örnek", apply: "ilk uygulama", repair: "kısa tekrar",
    retry: "yeni uygulama", result: "ders sonucu", transfer: "ertesi gün uygulaması", report: "konu raporu",
  }[point.phase];
  const level = { unsure: "belirtilmedi", new: "yeni başlıyor", familiar: "biraz biliyor" }[p.general?.level ?? "unsure"];
  const outcomes = [state.answers.apply, state.answers.retry, state.answers.transfer];
  const gap = outcomes.findLast(a => a?.point != null)?.point;
  const priorGap = gap == null ? undefined : p.repairs[gap]?.board;
  const focus = z.object({ title: z.string().min(2).max(64) }).safeParse(priorGap);
  const history = p.upload ? " Sınavsız öğrenme. Öğrencinin beyan ettiği düzey " + level +
    ". Bu derste yanlış sayısı " + outcomes.filter(a => a?.correct === false).length +
    ", doğru sayısı " + outcomes.filter(a => a?.correct).length + "." +
    (focus.success && !point.prompt ? " Önceki destek konusu " + JSON.stringify(focus.data.title) + "." : "") +
    (state.supportRequested ? " Farklı anlatım istedi." : "") + (state.deferred ? " Bir uygulamayı geçti." : "") : "";
  return "Yalnız öğrenci bu derse dönerse kaldığı adım " + phase + ". Konu " +
    JSON.stringify(point.concept) + ", sayfa " + point.page + "." + history +
    (point.prompt ? " Bağımsız uygulama sürüyor. İpucu veya cevap verme." : "");
}
