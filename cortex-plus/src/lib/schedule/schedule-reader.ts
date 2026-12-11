import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type OpenAI from "openai";
import { openaiClient } from "@/lib/ai/openai-client";
import { reasoningEffortFor } from "@/lib/ai/model-params";
import { contentModel } from "@/lib/ai/model-router";
import { visionImage } from "@/lib/ai/vision";
import { env } from "@/lib/env";
import { recordUsage } from "@/lib/credits/service";
import { parseModelJson } from "@/lib/learning/teaching-standards";
import { parseScheduleReading, type ScheduleEntry } from "@/lib/schedule/weekly-schedule";

/*
  Ders programı fotoğrafını okuma (11 Aralık 2026, L-5). TEK görsel çağrı, düşük düşünme. Model yalnız okur: gün,
  saat aralığı ve ders adı. Öğretmen adı, sınıf/şube, derslik yazdırılmaz; yazarsa kod da temizler
  (`cleanSubjectName`). Fotoğraf saklanmaz: yalnız bu çağrının belleğinde. Okunamazsa ya da hiç giriş çıkmazsa
  `ScheduleUnreadableError` fırlar; çağıran (`withCreditCharge`) krediyi iade eder.
*/

export const SCHEDULE_READ_SYSTEM =
  "Bu bir okuma isteğidir: fotoğraftaki haftalık okul ya da dershane ders programını tabloya çevir. Yalnız fotoğrafta " +
  "YAZAN bilgiyi oku; tahmin etme, eksik saati uydurma. Her ders için gün (1 Pazartesi, 2 Salı, 3 Çarşamba, 4 Perşembe, " +
  "5 Cuma, 6 Cumartesi, 7 Pazar), başlangıç ve bitiş saati (HH:MM) ve YALNIZ dersin adı. Öğretmen adı, unvanı, sınıf ya " +
  "da şube kodu (9-A gibi), derslik ve salon YAZMA. Saat yalnız satır başında yazıyorsa o satırın bütün günlerine aynı " +
  "saati uygula. Boş hücre, teneffüs ve öğle arası ders değildir. Okunamayan hücreyi atla. Görsel bir ders programı " +
  "değilse ya da okunamıyorsa readable=false. " +
  'Yalnız JSON: {"readable":true,"entries":[{"day":1,"start":"08:30","end":"09:10","subject":"Matematik"}]}';

export class ScheduleUnreadableError extends Error {
  constructor() {
    super("schedule_unreadable");
    this.name = "ScheduleUnreadableError";
  }
}

export type ScheduleReadInput = {
  service: SupabaseClient;
  userId: string;
  imageDataUrl: string;
  reservationId: string | null;
  /** Testler sahte istemci verir. */
  client?: Pick<OpenAI, "chat">;
};

export async function readScheduleImage(input: ScheduleReadInput): Promise<ScheduleEntry[]> {
  const openai = input.client ?? openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 0 });
  const model = contentModel();
  const response = await openai.chat.completions.create({
    model,
    response_format: { type: "json_object" },
    ...reasoningEffortFor(model, "low"),
    messages: [
      { role: "system", content: SCHEDULE_READ_SYSTEM },
      {
        role: "user",
        content: [
          { type: "text", text: "Bu ders programını oku." },
          { type: "image_url", image_url: visionImage(input.imageDataUrl) },
        ],
      },
    ],
  } as Parameters<OpenAI["chat"]["completions"]["create"]>[0]);
  const completion = response as OpenAI.Chat.Completions.ChatCompletion;
  void recordUsage(input.service, {
    userId: input.userId,
    actionCode: "SCHEDULE_PHOTO_READ",
    model,
    tokensIn: completion.usage?.prompt_tokens ?? 0,
    tokensOut: completion.usage?.completion_tokens ?? 0,
    reservationId: input.reservationId,
  }).catch(() => undefined);
  const raw = parseModelJson(completion.choices[0]?.message?.content ?? "");
  if (raw && typeof raw === "object" && (raw as { readable?: unknown }).readable === false) throw new ScheduleUnreadableError();
  const entries = parseScheduleReading(raw);
  if (!entries.length) throw new ScheduleUnreadableError();
  return entries;
}
