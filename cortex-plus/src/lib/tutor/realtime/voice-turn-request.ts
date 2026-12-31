import { z } from "zod";
import {
  VOICE_AUDIO_MAX_BYTES,
  VOICE_AUDIO_PARTS_MAX,
  VOICE_HISTORY_TURN_CHARS,
  VOICE_HISTORY_TURNS,
  VOICE_IMAGE_MAX_BYTES,
  type VoiceTurnKind,
} from "@/lib/tutor/realtime/config";
import type { VoiceHistoryTurn } from "@/lib/tutor/realtime-instructions";

/*
  Tur ucunun gövdesi (multipart/form-data, 4 Aralık 2026). Saf ayrıştırıcı: uç ve testler aynı kodu koşar.
    sessionId     oturum
    kind          "speech" | "greeting" | "image"
    audio         ses parçaları (en çok VOICE_AUDIO_PARTS_MAX; birleşen sözler); yalnız ses türleri
    priorText     birleşen önceki sözlerin metni (JSON dizi)
    pointedStep   öğrenci tarafından yalnız bu soru için seçilen satır (en çok 160 karakter)
    history       oturumun son satırları (JSON [{role,text}])
    image         öğrencinin fotoğrafı (JPEG / PNG / WEBP)
    speed         konuşma hızı (0.9 / 1 / 1.15)
    clientTiming  önceki turun istemci ölçümü (JSON; yalnız kayıt)
    teacherRecent öğretmen o sırada konuşuyorduysa az önce söylediği söz (dinleme bekçisi yankıyı buna bakarak ayırır)
    afterHoldMs   öğretmen susturulduktan sonra sesin sürdüğü süre (ms)
  Ses ve görsel yalnız modele gider, saklanmaz.
*/

const AUDIO_TYPES = /^audio\/(wav|x-wav|wave|webm|ogg|mp4|mpeg|mp3|m4a|x-m4a|aac)(;.*)?$/i;
const IMAGE_TYPES = /^image\/(jpeg|png|webp)$/i;

const stepSchema = z.string().trim().min(1).max(160).optional();
const fieldsSchema = z.object({
  pointedStep: stepSchema,
  sessionId: z.string().uuid(),
  deckOperationId: z.string().uuid().optional(),
  kind: z.enum(["speech", "greeting", "image"]),
  speed: z.coerce.number().min(0.5).max(1.5).default(1),
});

const historySchema = z
  .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(VOICE_HISTORY_TURN_CHARS * 2) }))
  .max(VOICE_HISTORY_TURNS * 2);
const priorSchema = z.array(z.string().max(2000)).max(VOICE_AUDIO_PARTS_MAX);
export const liveSpeechSchema = z.object({
  metered: z.literal(true).optional(),
  pointedStep: stepSchema,
  sessionId: z.string().uuid(),
  history: historySchema,
  speed: z.number().min(0.5).max(1.5),
  opus: z.boolean(),
}).strict();
export const TEACHER_RECENT_MAX_CHARS = 2400;
const timingSchema = z.record(z.string(), z.union([z.number(), z.string(), z.null()])).optional();

export type VoiceTurnRequest = {
  metered?: true;
  pointedStep?: string;
  sessionId: string;
  deckOperationId?: string;
  priorDeckUncertain?: boolean;
  supportsSpeechCheck?: boolean;
  kind: VoiceTurnKind;
  speed: number;
  audioParts: File[];
  priorText: string[];
  history: VoiceHistoryTurn[];
  image: File | null;
  clientTiming: Record<string, number | string | null> | null;
  teacherRecent: string | null;
  afterHoldMs: number | null;
  /** İstemci akışlı sesi çalabiliyor ("stream" = "1"). */
  stream: boolean;
  opus?: boolean;
};

function json(raw: FormDataEntryValue | null): unknown {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function parseVoiceTurnForm(form: FormData): { ok: true; value: VoiceTurnRequest } | { ok: false; error: string } {
  const fields = fieldsSchema.safeParse({
    pointedStep: form.get("pointedStep") ?? undefined,
    sessionId: form.get("sessionId"),
    deckOperationId: form.get("deckOperationId") ?? undefined,
    kind: form.get("kind"),
    speed: form.get("speed") ?? undefined,
  });
  if (!fields.success) return { ok: false, error: "invalid_fields" };
  const audioParts = form.getAll("audio").filter((entry): entry is File => typeof entry === "object" && entry !== null && "size" in entry);
  if (audioParts.length > VOICE_AUDIO_PARTS_MAX) return { ok: false, error: "too_many_parts" };
  let total = 0;
  for (const part of audioParts) {
    if (!AUDIO_TYPES.test(part.type || "")) return { ok: false, error: "invalid_audio" };
    if (part.size < 44) return { ok: false, error: "invalid_audio" };
    total += part.size;
  }
  if (total > VOICE_AUDIO_MAX_BYTES) return { ok: false, error: "audio_too_large" };
  const prior = priorSchema.safeParse(json(form.get("priorText")) ?? []);
  if (!prior.success) return { ok: false, error: "invalid_prior" };
  const history = historySchema.safeParse(json(form.get("history")) ?? []);
  if (!history.success) return { ok: false, error: "invalid_history" };
  const timing = timingSchema.safeParse(json(form.get("clientTiming")) ?? undefined);
  const rawImage = form.get("image");
  let image: File | null = null;
  if (rawImage && typeof rawImage === "object" && "size" in rawImage) {
    if (!IMAGE_TYPES.test(rawImage.type || "") || rawImage.size > VOICE_IMAGE_MAX_BYTES) return { ok: false, error: "invalid_image" };
    image = rawImage;
  }
  const rawTeacher = form.get("teacherRecent");
  const teacherRecent = typeof rawTeacher === "string" && rawTeacher.trim() ? rawTeacher.trim().slice(-TEACHER_RECENT_MAX_CHARS) : null;
  const rawAfterHold = Number(form.get("afterHoldMs"));
  const afterHoldMs = form.get("afterHoldMs") !== null && Number.isFinite(rawAfterHold) ? Math.max(0, Math.min(60_000, rawAfterHold)) : null;
  const kind = fields.data.kind;
  if (kind === "speech" && !audioParts.length && !prior.data.length) return { ok: false, error: "no_audio" };
  if (kind === "image" && !image) return { ok: false, error: "no_image" };
  return {
    ok: true,
    value: {
      sessionId: fields.data.sessionId,
      ...(kind !== "greeting" && form.get("metered") === "1" ? { metered: true } : {}),
      ...(kind === "speech" && !image && form.get("supportsSpeechCheck") === "1" ? { supportsSpeechCheck: true } : {}),
      ...(kind === "speech" && fields.data.pointedStep ? { pointedStep: fields.data.pointedStep } : {}),
      kind,
      ...(kind === "speech" && !image && fields.data.deckOperationId
        ? { deckOperationId: fields.data.deckOperationId, priorDeckUncertain: form.get("priorDeckUncertain") === "1" }
        : {}),
      speed: fields.data.speed,
      audioParts,
      priorText: prior.data,
      history: history.data.map((turn) => ({ role: turn.role, text: turn.text.slice(0, VOICE_HISTORY_TURN_CHARS) })),
      image,
      clientTiming: timing.success && timing.data ? timing.data : null,
      teacherRecent,
      afterHoldMs,
      stream: form.get("stream") === "1",
      ...(form.get("stream") === "1" && form.get("codec") === "opus" ? { opus: true } : {}),
    },
  };
}

/** Görselin model için veri URI'si. */
export async function imageDataUrl(file: File): Promise<string> {
  const bytes = Buffer.from(await file.arrayBuffer());
  return `data:${file.type || "image/jpeg"};base64,${bytes.toString("base64")}`;
}
