import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type OpenAI from "openai";
import { openaiClient } from "@/lib/ai/openai-client";
import { reasoningEffortFor } from "@/lib/ai/model-params";
import { contentModel } from "@/lib/ai/model-router";
import { visionImage } from "@/lib/ai/vision";
import { env } from "@/lib/env";
import { recordUsage } from "@/lib/credits/service";
import { billedModel, fastTier } from "@/lib/learning/teacher-tier";
import { fastAllowedFor } from "@/lib/learning/fast-access";
import { parseModelJson } from "@/lib/learning/teaching-standards";
import { MULTI_SOLVE_MAX } from "@/lib/solve/multi-question";

/*
  Fotoğraftaki soruların sayımı (3 Aralık 2026, Merkezi Kredi; Burhan: "kredi düşmeden önce soru sayısını ve toplam
  krediyi göster, onay al"). Soru başına 2 Kredi olduğu için çözücü çağrılmadan önce kaç soru olduğu bilinmeli.

  Tek görsel okuma, düşük düşünme, numara listesi ve istenirse tek soru metni; soru ÇÖZÜLMEZ. Öğrenciden 0 Kredi; gider kullanım kaydına
  `SOLVE_DETECT` koduyla yazılır. Sayım düşerse (çağrı hatası, bozuk JSON) null döner. Önizlemesiz istemci fotoğrafı doğrudan
  çözücüye verir (1. soru, 2 Kredi) ve çözücünün `otherQuestions` listesi kalanları yine kredisiyle teklif eder.
*/

export const DETECT_SYSTEM =
  "Bu bir sayım isteğidir; hiçbir soruyu ÇÖZME, açıklama yazma. Görseldeki AYRI sınav sorularını say: her sorunun kendi " +
  "kökü ve kendi cevabı vardır. Bir sorunun şıkları (A–E), öncülleri (I, II, III), alt maddeleri (a, b) ve aynı soruya ait " +
  "şekil ya da tablo AYRI soru değildir. Yalnız tamamı görünen soruları say; kâğıdın kenarında kesilmiş, okunamayan " +
  "parça soru sayılmaz. Her soru için kâğıttaki numarasını yaz; numarası yazmıyorsa sayfadaki sırasını yaz (1, 2, 3). " +
  "Sırayı sayfadaki okuma sırasıyla ver. Görselde hiç soru okunamıyorsa readable=false. " +
  'Yalnız JSON: {"readable":true,"questions":["1","2"]}';

export type QuestionDetection = { readable: boolean; numbers: string[]; readback?: string };

/** Model çıktısını okur: numaralar sırayla, yinelenen ve sayı olmayan atılır, en çok `MULTI_SOLVE_MAX`. */
export function parseDetection(raw: unknown): QuestionDetection | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as { readable?: unknown; questions?: unknown; readback?: unknown };
  if (!Array.isArray(row.questions) && row.readable !== false) return null;
  const seen = new Set<string>();
  const numbers: string[] = [];
  for (const item of Array.isArray(row.questions) ? row.questions : []) {
    const n = String(item ?? "").match(/\d{1,2}/)?.[0]?.replace(/^0+(?=\d)/, "");
    if (!n || n === "0" || seen.has(n)) continue;
    seen.add(n);
    numbers.push(n);
  }
  const readable = row.readable !== false && numbers.length > 0;
  const copy = typeof row.readback === "string" ? row.readback.trim() : "";
  return { readable, numbers: readable ? numbers.slice(0, MULTI_SOLVE_MAX) : [],
    ...(readable && numbers.length === 1 && copy && copy.length <= 1800 && {readback:copy}) };
}

export type DetectInput = {
  service: SupabaseClient;
  userId: string;
  imageDataUrl: string;
  /** Öğrencinin notu (varsa okumaya yardım eder; soru seçmez). */
  note?: string;
  preview?: boolean;
  /** Testler sahte istemci verir. */
  client?: Pick<OpenAI, "chat">;
};

/** Görseldeki soruların numaraları; sayılamazsa null (çağıran doğrudan çözer). Asla fırlatmaz. */
export async function detectQuestions(input: DetectInput): Promise<QuestionDetection | null> {
  const { service, userId } = input;
  try {
    const openai = input.client ?? openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: 20_000, maxRetries: 0 });
    const model = contentModel();
    const fast = await fastAllowedFor(service, userId).catch(() => false);
    const response = await openai.chat.completions.create({
      model,
      response_format: { type: "json_object" },
      ...fastTier(fast),
      ...reasoningEffortFor(model, "low"),
      messages: [
        { role: "system", content: input.preview ? DETECT_SYSTEM +
          ' Tek soru varsa aynı JSON nesnesine "readback" ekle. Bu alanda yalnız basılı soru kökünü, sayıları, işaretleri ve varsa seçenekleri aynen aktar. Çözüm, el yazısı yanıt, ipucu veya yorum ekleme. Soru kökü kesikse readable=false.' : DETECT_SYSTEM },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: input.note ? `Görseldeki soruları say.\nÖğrencinin notu: ${input.note.slice(0, 400)}` : "Görseldeki soruları say.",
            },
            { type: "image_url", image_url: visionImage(input.imageDataUrl) },
          ],
        },
      ],
    } as Parameters<OpenAI["chat"]["completions"]["create"]>[0]);
    const completion = response as OpenAI.Chat.Completions.ChatCompletion;
    void recordUsage(service, {
      userId,
      actionCode: "SOLVE_DETECT",
      model: billedModel(model, completion.service_tier),
      tokensIn: completion.usage?.prompt_tokens ?? 0,
      tokensOut: completion.usage?.completion_tokens ?? 0,
      reservationId: null,
    }).catch(() => undefined);
    return parseDetection(parseModelJson(completion.choices[0]?.message?.content ?? ""));
  } catch (error) {
    console.warn("solve_detect_failed", { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
    return null;
  }
}
