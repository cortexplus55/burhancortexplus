import "server-only";
import { redisPipeline } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email/mailer";
import { digestRecipient } from "@/lib/admin/daily-digest";

/*
  Ses modelinin sağlığı (10 Aralık 2026, L-0).

  İki iz: son başarılı seslendirmenin anı ve modeli (yönetimdeki "Ses modeli" satırı okur) ve asıl modelin "bulunamadı /
  kapatıldı" dediği an. İkincisinde aynı istek yedek modelle yinelenir (`speech.ts`) ve kurucuya saatte en çok bir
  e-posta gider (kota uyarısıyla aynı kalıp; `ADMIN_DIGEST_EMAIL=off` kapatır). Redis yoksa e-posta bu sunucu
  örneğinde saatte bir; son başarı yalnız bu örnekte tutulur.
*/

const LAST_OK_KEY = "ops:tts_last_ok";
const MISSING_SEEN_KEY = "ops:tts_model_missing";
const MISSING_MAIL_KEY = "ops:tts_model_missing_mail";
const LAST_OK_TTL_S = 30 * 86_400;
const MISSING_TTL_S = 6 * 3_600;
const MAIL_TTL_S = 3_600;
/** Başarı izi her seslendirmede yazılmaz (Redis'i yormasın): süreç başına en çok dakikada bir. */
const LAST_OK_WRITE_GAP_MS = 60_000;

let memoryMailedAt = 0;
let memoryLastOk: { at: string; model: string } | null = null;
let lastOkWrittenAt = 0;

export function noteSpeechSuccess(model: string, now: Date = new Date()): void {
  memoryLastOk = { at: now.toISOString(), model };
  if (now.getTime() - lastOkWrittenAt < LAST_OK_WRITE_GAP_MS) return;
  lastOkWrittenAt = now.getTime();
  void redisPipeline([["SET", LAST_OK_KEY, JSON.stringify(memoryLastOk), "EX", String(LAST_OK_TTL_S)]]).catch(() => undefined);
}

export async function noteSpeechModelMissing(
  input: { model: string; fallback: string | null; message?: string },
  options: { now?: Date; send?: typeof sendEmail; env?: Record<string, string | undefined> } = {},
): Promise<"mailed" | "noted" | "disabled"> {
  const now = options.now ?? new Date();
  console.error("tts_model_unavailable", { model: input.model, fallback: input.fallback, message: input.message?.slice(0, 200) });
  const result = await redisPipeline([
    ["SET", MISSING_SEEN_KEY, JSON.stringify({ at: now.toISOString(), model: input.model }), "EX", String(MISSING_TTL_S)],
    ["SET", MISSING_MAIL_KEY, now.toISOString(), "NX", "EX", String(MAIL_TTL_S)],
  ]);
  let first: boolean;
  if (result) first = result[1] === "OK";
  else {
    first = now.getTime() - memoryMailedAt >= MAIL_TTL_S * 1_000;
    if (first) memoryMailedAt = now.getTime();
  }
  if (!first) return "noted";
  const to = digestRecipient(options.env);
  if (!to) return "disabled";
  const app = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://cortexplus.app";
  const fallbackLine = input.fallback
    ? `Aynı istekler yedek modelle (${input.fallback}) yineleniyor.`
    : "Yedek model tanımlı değil: sesli oku, podcast sesi ve sesli öğretmen düşüyor.";
  const text = [
    `Ses modeli (${input.model}) "bulunamadı / kapatıldı" cevabı veriyor.`,
    fallbackLine,
    "",
    "Yapılacak: Vercel'de OPENAI_TTS_MODEL ayarını ve OpenAI'nin kullanımdan kaldırma sayfasını kontrol et.",
    `Durum: ${app}/admin/sistem`,
  ].join("\n");
  const html = `<p><strong>Ses modeli (${input.model})</strong> "bulunamadı / kapatıldı" cevabı veriyor.</p>
<p>${fallbackLine}</p>
<p>Yapılacak: Vercel'de OPENAI_TTS_MODEL ayarını ve OpenAI'nin kullanımdan kaldırma sayfasını kontrol et.</p>
<p><a href="${app}/admin/sistem">Sistem durumu</a></p>`;
  const sent = await (options.send ?? sendEmail)({ to, subject: "Dikkat · Ses modeli yanıt vermiyor", text, html });
  return sent.ok ? "mailed" : "noted";
}

export type SpeechHealth = {
  lastOk: { at: string; model: string } | null;
  missing: { at: string; model: string } | null;
};

function parse(value: unknown): { at: string; model: string } | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const row = JSON.parse(value) as { at?: unknown; model?: unknown };
    return typeof row.at === "string" && typeof row.model === "string" ? { at: row.at, model: row.model } : null;
  } catch {
    return null;
  }
}

export async function readSpeechHealth(): Promise<SpeechHealth> {
  const result = await redisPipeline([["GET", LAST_OK_KEY], ["GET", MISSING_SEEN_KEY]]).catch(() => null);
  return {
    lastOk: parse(result?.[0]) ?? memoryLastOk,
    missing: parse(result?.[1]),
  };
}

export function resetSpeechHealthForTests() {
  memoryMailedAt = 0;
  memoryLastOk = null;
  lastOkWrittenAt = 0;
}
