import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import { openaiClient } from "@/lib/ai/openai-client";
import { env } from "@/lib/env";
import { liveModel } from "@/lib/ai/model-retirement";
import { recordUsage, type UsageCode } from "@/lib/credits/service";
import { meteredLine } from "./metered-line";
import { AUDIO_BUCKET } from "@/lib/learning/audio-cache";
import { runWithTeacherModel, type AskJson } from "@/lib/learning/teacher-engine-run";
import {
  VIDEO_FIX_PREFIX,
  VIDEO_VERIFY_SYSTEM,
  parseSketchScript,
  parseVideoScript,
  sketchFixUserPrompt,
  sketchStructureIssues,
  sketchSystem,
  sketchVerifySystem,
  sketchVerifyUserPrompt,
  speechText,
  videoFixUserPrompt,
  persistVideoStyle,
  videoImagePrompt,
  videoStructureIssues,
  videoSystem,
  videoUserPrompt,
  videoVerifyUserPrompt,
  videoDomain,
  type SketchDiagram,
  type SketchScript,
  type VideoInput,
  type VideoScript,
} from "@/lib/learning/video-lesson";
import type { AcademicDomain, VisualArchetype } from "@/lib/learning/visual-scenes/archetype";
import type { ReelBeat, ReelVisual } from "@/lib/learning/visual-scenes/schema";

/** Bir sahnenin saklanan hâli: anlatım, resim ve ses yolu, sesin süresi. */
/** keyFact: resmin üstünde büyük yazılan kilit bilgi (18 Ekim 2026; eski videolarda yok). */
/**
 * Çizimli özette `imagePath` boştur. `diagram` / `visualSchema` parametrik SVG verisidir.
 * Eski videolar yalnız resim yolu taşır.
 */
export type StoredVideoScene = {
  narration: string;
  imagePath: string;
  audioPath: string;
  durationMs: number;
  keyFact?: string;
  sceneTitle?: string;
  formula?: string;
  voice?: "ada" | "kerem";
  diagram?: SketchDiagram;
  visualSchema?: SketchDiagram;
  /** Faz 1-B: 5 sahneli akıştaki yeri ve branşa özel SVG sahnesinin verisi (eski kayıtlarda yok). */
  beat?: ReelBeat;
  reel?: ReelVisual;
  academicDomain?: AcademicDomain;
  visualArchetype?: VisualArchetype;
};

type Issue = { scene: number; severity: "high" | "low"; problem: string; fix?: string };

function parseIssues(raw: unknown): Issue[] {
  const list = (raw as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const row = (item ?? {}) as Record<string, unknown>;
    const problem = typeof row.problem === "string" ? row.problem.trim() : "";
    if (!problem) return [];
    return [
      {
        scene: Number(row.scene) || 0,
        severity: row.severity === "low" ? ("low" as const) : ("high" as const),
        problem: problem.slice(0, 300),
        fix: typeof row.fix === "string" ? row.fix.slice(0, 300) : undefined,
      },
    ];
  });
}

/** Senaryo → yapı + kaynak denetimi → en çok bir düzeltme. Yüksek sorun kalırsa video yazılmaz. */
export async function videoScriptLoop(
  ask: AskJson,
  input: VideoInput,
): Promise<{ script: VideoScript | null; problems: string[] }> {
  let script = parseVideoScript(await ask(videoSystem(input.mode), videoUserPrompt(input)), input.topicLabel);
  if (!script) return { script: null, problems: ["Senaryo kurulamadı."] };
  const review = async (draft: VideoScript) => {
    const structural = videoStructureIssues(draft);
    const factual = parseIssues(await ask(VIDEO_VERIFY_SYSTEM, videoVerifyUserPrompt(draft, input)));
    const line = (issue: Issue) => `scenes[${issue.scene}]: ${issue.problem}${issue.fix ? ` → ${issue.fix}` : ""}`;
    return {
      high: [
        ...structural.filter((issue) => issue.severity === "high").map((issue) => issue.problem),
        ...factual.filter((issue) => issue.severity === "high").map(line),
      ],
      all: [...structural.map((issue) => issue.problem), ...factual.map(line)],
    };
  };
  let found = await review(script);
  if (found.all.length) {
    const fixed = parseVideoScript(
      await ask(VIDEO_FIX_PREFIX + videoSystem(input.mode), videoFixUserPrompt(script, found.all, input)),
      input.topicLabel,
    );
    if (fixed) {
      script = fixed;
      found = await review(script);
    }
  }
  return found.high.length ? { script: null, problems: found.high } : { script, problems: [] };
}

/** Çizimli özet: aynı denetim halkası, resim şeması yok. */
export async function sketchScriptLoop(
  ask: AskJson,
  input: VideoInput,
): Promise<{ script: SketchScript | null; problems: string[] }> {
  // Faz 1-B: disiplin kodla sınıflandırılır (model çağrısız); istem arketipin sahne şemasını taşır.
  const domain = videoDomain(input);
  const corpus = input.mode === "topic" ? undefined : [input.topicLabel, ...input.pages.map((page) => page.text)].join("\n");
  let script = parseSketchScript(await ask(sketchSystem(input.mode, domain), videoUserPrompt(input)), input.topicLabel, domain);
  if (!script) return { script: null, problems: ["Senaryo kurulamadı."] };
  const review = async (draft: SketchScript) => {
    const structural = sketchStructureIssues(draft, corpus);
    // Çizim ölçüleri (`magnitude`) denetime gitmez: olgu değildir (1 Aralık 2026).
    const factual = parseIssues(await ask(sketchVerifySystem(input.mode), sketchVerifyUserPrompt(draft, input)));
    const line = (issue: Issue) => `scenes[${issue.scene}]: ${issue.problem}${issue.fix ? ` → ${issue.fix}` : ""}`;
    return {
      high: [
        ...structural.filter((issue) => issue.severity === "high").map((issue) => issue.problem),
        ...factual.filter((issue) => issue.severity === "high").map(line),
      ],
      all: [...structural.map((issue) => issue.problem), ...factual.map(line)],
    };
  };
  let found = await review(script);
  if (found.all.length) {
    const fixed = parseSketchScript(
      await ask(VIDEO_FIX_PREFIX + sketchSystem(input.mode, domain), sketchFixUserPrompt(script, found.all, input)),
      input.topicLabel,
      domain,
    );
    if (fixed) {
      script = fixed;
      found = await review(script);
    }
  }
  if (found.high.length) return { script: null, problems: found.high };
  return {
    script: {
      ...script,
      academicDomain: script.academicDomain ?? domain.academicDomain,
      visualArchetype: script.visualArchetype ?? domain.visualArchetype,
    },
    problems: [],
  };
}

/**
 * Resim modeli merdiveni (24 Ekim 2026 lansman testi): canlıda video ders tümüyle düşüyordu —
 * 400 The model gpt-image-1 does not exist. Canlı anahtarın projesi bu modeli görmüyor (yerel anahtar görüyor).
 * Model yok derse sıradaki denenir; çalışan model süreç boyunca hatırlanır, sonraki sahneler ondan başlar.
 */
/*
  10 Aralık 2026 (L-0): gpt-image-1.5 ve gpt-image-1-mini 1 Aralık 2026'da kapandı; gpt-image-2 10 Şubat 2027'de
  kapanıyor. Yerine geçenler (OpenAI): gpt-image-2.6-flare ("hızlı görsel üretim") ve gpt-image-2.6-sunburst.
*/
export const IMAGE_MODEL_FALLBACKS = ["gpt-image-2.6-flare", "gpt-image-2.6-sunburst"] as const;
let workingImageModel: string | null = null;

export function imageModelLadder(configured: string, working: string | null = workingImageModel): string[] {
  const models = [working, configured, ...IMAGE_MODEL_FALLBACKS].filter((model): model is string => Boolean(model)).map((model) => liveModel(model));
  return [...new Set(models)];
}

/** Modelin bu projede olmadığını söyleyen hata (başka bir 400 — ör. parametre — sıradakine geçirmez). */
export function isMissingModelError(error: unknown): boolean {
  const row = error as { status?: unknown; code?: unknown; message?: unknown } | null;
  const message = typeof row?.message === "string" ? row.message : "";
  return row?.status === 404 || row?.code === "model_not_found" || /does not exist|model_not_found|not have access to model/i.test(message);
}

/** Tek sahne resmi. gpt-image modelleri b64 döner; dall-e-3 dikey boyutu farklı. */
async function sceneImage(openai: OpenAI, prompt: string): Promise<{ image: Buffer; model: string }> {
  let lastError: unknown = null;
  for (const model of imageModelLadder(env.OPENAI_IMAGE_MODEL)) {
    try {
      const response = model.startsWith("dall-e")
        ? await openai.images.generate({ model, prompt, size: "1024x1792", n: 1, response_format: "b64_json" })
        : await openai.images.generate({
            model,
            prompt,
            size: "1024x1536",
            quality: "low",
            n: 1,
            output_format: "webp",
            output_compression: 80,
          });
      const b64 = response.data?.[0]?.b64_json;
      if (!b64) throw new Error("image_empty");
      if (workingImageModel !== model) {
        workingImageModel = model;
        if (model !== env.OPENAI_IMAGE_MODEL) console.warn("video_image_model_fallback", { configured: env.OPENAI_IMAGE_MODEL, used: model });
      }
      return { image: Buffer.from(b64, "base64"), model };
    } catch (error) {
      if (!isMissingModelError(error)) throw error;
      lastError = error;
    }
  }
  throw lastError ?? new Error("image_model_unavailable");
}

/** Paylaşımlı video kullanıcı klasörüne yazılmaz: hesap silinince (KVKK) diğer öğrencilerin kopyası bozulmasın. */
function videoBase(input: { userId: string; sharedUsageCode?: UsageCode }, videoId: string): string {
  return input.sharedUsageCode ? `video/shared/${videoId}` : `video/${input.userId}/${videoId}`;
}

/**
 * Çizimli özetin sahneleri. Resim modeli çağrılmaz.
 * Bütün sahnelerin sesi tek `Promise.all` ile birlikte üretilir.
 */
async function synthesizeSketchReel(
  service: SupabaseClient,
  input: VideoInput & { userId: string; sharedUsageCode?: UsageCode },
  script: SketchScript,
  videoId: string,
  voiceMeter: () => ReturnType<typeof meteredLine>,
): Promise<StoredVideoScene[]> {
  const base = videoBase(input, videoId);
  return Promise.all(
    script.scenes.map(async (scene, index): Promise<StoredVideoScene> => {
      const synthesizeLine = voiceMeter();
      const voice = await synthesizeLine(speechText(scene.narration), scene.voice);
      if (!voice) throw new Error("speech_failed");
      const audioPath = `${base}/scene-${index}.${voice.format.ext}`;
      const uploaded = await service.storage.from(AUDIO_BUCKET).upload(audioPath, voice.audio, {
        contentType: voice.format.mime,
        upsert: true,
      });
      if (uploaded.error) throw new Error("storage_failed");
      return {
        narration: scene.narration,
        imagePath: "",
        audioPath,
        durationMs: voice.durationMs,
        sceneTitle: scene.sceneTitle,
        voice: scene.voice,
        ...(scene.diagram ? { diagram: scene.diagram, visualSchema: scene.diagram } : {}),
        ...(scene.beat && scene.reel ? { beat: scene.beat, reel: scene.reel } : {}),
        ...(script.academicDomain ? { academicDomain: script.academicDomain } : {}),
        ...(script.visualArchetype ? { visualArchetype: script.visualArchetype } : {}),
        ...(scene.formula ? { formula: scene.formula } : {}),
        ...(scene.keyFact ? { keyFact: scene.keyFact } : {}),
      };
    }),
  );
}

/**
 * Video ders üretimi: kredi bir kez ayrılır. Resimli video VIDEO_GENERATE (280).
 * Çizimli özet SKETCH_VIDEO_GENERATE (25): sahne resmi yok. Senaryo ve ses hazırsa
 * kredi kesinleşir, biri olmazsa iade.
 */
export async function runVideoLesson(
  service: SupabaseClient,
  input: VideoInput & {
    userId: string;
    prepId: string;
    topicId: string | null;
    idempotencyKey: string;
    /** Paylaşımlı hazır ünite (2 Kasım 2026): kredi yok, maliyet bu kodla; dosyalar `video/shared/` altında. */
    sharedUsageCode?: UsageCode;
    /** Gerçek aşama (1 Aralık 2026): sunucu iş kaydı ekrana bunu gösterir (süreyle ilerleyen tahmin değil). */
    onStage?: (stage: "script" | "audio" | "saving") => void;
  },
): Promise<
  | { ok: true; videoId: string }
  | { ok: false; status: number; error: string; reasons: string[]; credit?: { required?: number; available?: number; deficit?: number } }
> {
  const sketch = input.renderMode === "sketch_reel";
  const stage = (value: "script" | "audio" | "saving") => {
    try {
      input.onStage?.(value);
    } catch {
      /* aşama bildirimi üretimi durdurmaz */
    }
  };
  const outcome = await runWithTeacherModel(service, {
    userId: input.userId,
    actionCode: sketch ? "SKETCH_VIDEO_GENERATE" : "VIDEO_GENERATE",
    idempotencyKey: input.idempotencyKey,
    ...(input.sharedUsageCode ? { sharedUsageCode: input.sharedUsageCode } : {}),
    label: "teacher_video",
    prepTitle: input.prepTitle,
    topic: input.topicLabel,
    work: async (ask, _started, reservationId) => {
      const voiceMeter = () => meteredLine(service, {
        userId: input.userId, reservationId, operation: reservationId || input.idempotencyKey,
        actionCode: input.sharedUsageCode ?? (sketch ? "SKETCH_VIDEO_GENERATE" : "VIDEO_GENERATE"),
        basis: input.sharedUsageCode ? "preparation" : reservationId ? "reservation" : "unlinked",
      });
      if (input.renderMode === "sketch_reel") {
        stage("script");
        const { script, problems } = await sketchScriptLoop(ask, input);
        if (!script) return { ok: false, reasons: problems };
        const videoId = crypto.randomUUID();
        stage("audio");
        const scenes = await synthesizeSketchReel(service, input, script, videoId, voiceMeter);
        stage("saving");
        const row = {
          id: videoId,
          user_id: input.userId,
          exam_prep_id: input.prepId,
          topic_id: input.topicId,
          topic_label: input.topicLabel,
          title: script.title,
          scenes,
          duration_ms: scenes.reduce((sum, scene) => sum + scene.durationMs, 0),
        };
        let { error } = await service.from("prep_videos").insert({ ...row, style: "sketch_reel" });
        // Göç `20261027190000` uygulanmadan CHECK sketch_reel'i reddeder. Sahne şeması kaydı çizimli tutar.
        const message = `${error?.code ?? ""} ${error?.message ?? ""}`;
        if (error && /23514|style_check|check constraint/i.test(message)) {
          ({ error } = await service.from("prep_videos").insert({ ...row, style: "whiteboard" }));
        }
        if (error) return { ok: false, reasons: ["save_failed"] };
        return { ok: true, result: videoId, log: { scenes: scenes.length, renderMode: "sketch_reel" } };
      }

      stage("script");
      const { script, problems } = await videoScriptLoop(ask, input);
      if (!script) return { ok: false, reasons: problems };
      stage("audio");

      const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: 120_000, maxRetries: 1 });
      const videoId = crypto.randomUUID();
      const base = videoBase(input, videoId);
      const usageCode = input.sharedUsageCode ?? "VIDEO_GENERATE";
      const scenes = await Promise.all(
        script.scenes.map(async (scene, index): Promise<StoredVideoScene> => {
          const synthesizeLine = voiceMeter();
          const [picture, voice] = await Promise.all([
            sceneImage(openai, videoImagePrompt(scene, input.style)),
            // Anahtar kelime işareti (**…**) seslendirilmez.
            synthesizeLine(speechText(scene.narration), "ada"),
          ]);
          if (!voice) throw new Error("speech_failed");
          const { image, model: imageModel } = picture;
          const imageType = imageModel.startsWith("dall-e") ? "png" : "webp";
          const imagePath = `${base}/scene-${index}.${imageType}`;
          const audioPath = `${base}/scene-${index}.${voice.format.ext}`;
          const [up1, up2] = await Promise.all([
            service.storage.from(AUDIO_BUCKET).upload(imagePath, image, { contentType: `image/${imageType}`, upsert: true }),
            service.storage.from(AUDIO_BUCKET).upload(audioPath, voice.audio, { contentType: voice.format.mime, upsert: true }),
          ]);
          if (up1.error || up2.error) throw new Error("storage_failed");
          await recordUsage(service, {
            userId: input.userId, actionCode: usageCode, reservationId, model: imageModel, tokensIn: 1, tokensOut: 0,
            trace: { operation: reservationId || input.idempotencyKey, unit: "images", measurement: "derived", outcome: "completed" },
          }).catch(() => undefined);
          return { narration: scene.narration, imagePath, audioPath, durationMs: voice.durationMs, ...(scene.keyFact ? { keyFact: scene.keyFact } : {}) };
        }),
      );

      stage("saving");
      const { error } = await service.from("prep_videos").insert({
        id: videoId,
        user_id: input.userId,
        exam_prep_id: input.prepId,
        topic_id: input.topicId,
        topic_label: input.topicLabel,
        style: persistVideoStyle(input.style),
        title: script.title,
        scenes,
        duration_ms: scenes.reduce((sum, scene) => sum + scene.durationMs, 0),
      });
      if (error) return { ok: false, reasons: ["save_failed"] };
      return { ok: true, result: videoId, log: { scenes: scenes.length } };
    },
  });
  if (!outcome.ok) return outcome;
  return { ok: true, videoId: outcome.result };
}
