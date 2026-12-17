/*
  Model envanteri ve emeklilik haritası (10 Aralık 2026, L-0).

  OpenAI'nin kullanımdan kaldırma sayfası (developers.openai.com/api/docs/deprecations, 10 Aralık 2026'da okundu) bizim
  kullandığımız modellerden altısının 90 gün içinde kapandığını söylüyor; görsel modelinin ikisi 1 Aralık'ta zaten
  kapanmıştı. Bu dosya TEK kaynaktır: ortamdaki model adları (`env.ts`), istek gövdeleri (`openai-client.ts`) ve
  yönetimdeki "Ses modeli" satırı buradan okur. Yeni bir model eklenince ya da OpenAI yeni bir kapanış ilan edince
  önce bu tablo, sonra `docs/ops/model-envanteri.md` güncellenir.

  Eşleme rol korur (ürün sahibinin kararı, 10 Aralık 2026: "hepsini L-0'da geçir"): ucuz/standart rol (gpt-4o-mini,
  gpt-4.1-mini) → gpt-6-luna; güçlü rol (gpt-4.1, gpt-4o) → gpt-6.1-terra (OpenAI gpt-4.1 için luna diyor; terra
  gelişmiş rolde luna'dan farklı bir yedek ve gpt-4.1'den ucuz: 1M jeton $1/$5, gpt-4.1 $2/$8). Ses: gpt-4o-mini-tts →
  gpt-realtime-2.1-mini (yalnız Realtime; `realtime-speech.ts`). Yazıya döküm: gpt-transcribe (dosya ucunda çalışan tek
  yerine geçen; gpt-live-transcribe dosya ucunu desteklemiyor). Görsel: gpt-image-2.6-flare ("hızlı görsel üretim").
*/

export type ModelKind = "text" | "speech" | "transcribe" | "image" | "embedding" | "realtime";

export type RetiredModel = {
  /** Tam ad; tarihli anlık görüntüler (`<ad>-2025-…`) aynı satıra düşer. */
  model: string;
  kind: ModelKind;
  /** OpenAI'nin ilan ettiği kapanış günü (YYYY-MM-DD). */
  shutdown: string;
  replacement: string;
};

export const RETIRED_MODELS: readonly RetiredModel[] = [
  { model: "gpt-4o-mini-tts", kind: "speech", shutdown: "2027-01-06", replacement: "gpt-realtime-2.1-mini" },
  { model: "tts-1-hd", kind: "speech", shutdown: "2027-01-06", replacement: "gpt-realtime-2.1-mini" },
  { model: "tts-1", kind: "speech", shutdown: "2027-01-06", replacement: "gpt-realtime-2.1-mini" },
  { model: "gpt-4.1-mini", kind: "text", shutdown: "2027-01-14", replacement: "gpt-6-luna" },
  { model: "gpt-4.1", kind: "text", shutdown: "2027-01-14", replacement: "gpt-6.1-terra" },
  { model: "gpt-4o-mini-transcribe", kind: "transcribe", shutdown: "2027-02-26", replacement: "gpt-transcribe" },
  { model: "gpt-4o-transcribe", kind: "transcribe", shutdown: "2027-02-26", replacement: "gpt-transcribe" },
  { model: "whisper-1", kind: "transcribe", shutdown: "2027-02-26", replacement: "gpt-transcribe" },
  { model: "gpt-4o-mini", kind: "text", shutdown: "2027-01-14", replacement: "gpt-6-luna" },
  { model: "gpt-4o", kind: "text", shutdown: "2027-01-14", replacement: "gpt-6.1-terra" },
  { model: "gpt-image-1-mini", kind: "image", shutdown: "2026-12-01", replacement: "gpt-image-2.6-flare" },
  { model: "gpt-image-1.5", kind: "image", shutdown: "2026-12-01", replacement: "gpt-image-2.6-flare" },
  { model: "gpt-image-1", kind: "image", shutdown: "2026-10-23", replacement: "gpt-image-2.6-flare" },
  { model: "gpt-image-2", kind: "image", shutdown: "2027-02-10", replacement: "gpt-image-2.6-flare" },
  { model: "gpt-realtime-mini", kind: "realtime", shutdown: "2027-01-20", replacement: "gpt-realtime-2.1-mini" },
  { model: "gpt-realtime", kind: "realtime", shutdown: "2027-01-20", replacement: "gpt-realtime-2.1" },
] as const;

/** Kullanımda olan (kapanış tarihi ilan edilmemiş) modeller: envanterde "yerine geçen" ve kodun varsayılanları. */
export const LIVE_MODELS = {
  content: "gpt-6-luna",
  strong: "gpt-6.1-terra",
  speech: "gpt-realtime-2.1-mini",
  speechFallback: "gpt-realtime-2.1",
  transcribe: "gpt-transcribe",
  image: "gpt-image-2.6-flare",
  embedding: "text-embedding-3-small",
} as const;

function normalized(model: string): string {
  return model.trim().toLowerCase();
}

/**
 * Bir model adının emeklilik satırı. Tarihli anlık görüntü (`gpt-4o-mini-2024-07-18`) ana ada düşer; daha uzun ve özel
 * adlar önce denenir (`gpt-4o-mini-tts` `gpt-4o-mini` değildir; `gpt-4.1-mini` `gpt-4.1` değildir).
 */
export function retiredModel(model: string | null | undefined): RetiredModel | null {
  if (!model) return null;
  const name = normalized(model);
  for (const row of RETIRED_MODELS) {
    if (name === row.model) return row;
    if (name.startsWith(`${row.model}-`) && /^\d{4}-\d{2}-\d{2}$/.test(name.slice(row.model.length + 1))) return row;
  }
  return null;
}

/** Çalışan model: emekliyse yerine geçen, değilse kendisi. Boş ad boş kalır. */
export function liveModel(model: string): string;
export function liveModel(model: string | null | undefined): string | null | undefined;
export function liveModel(model: string | null | undefined): string | null | undefined {
  if (!model) return model;
  return retiredModel(model)?.replacement ?? model.trim();
}

/**
 * Güçlü (ileri) katmanın modeli mi (G6, 17 Aralık 2026)? Uyarlamalı motorun katman etiketi ("advanced"), ortamdaki güçlü
 * model, kodun güçlü varsayılanı ve emekli güçlü adlar (gpt-4o, gpt-4.1, tarihli anlık görüntüleri) evet; mini adlar
 * hayır. Eski kod `includes("gpt-4o")` ile bakıyordu: gerçek model ortamdan terra geldiği için güçlü çağrılar hiç
 * sayılmıyordu.
 */
export function isStrongModel(model: string | null | undefined, advanced?: string | null): boolean {
  if (!model) return false;
  const m = model.trim().toLowerCase();
  if (!m) return false;
  if (m === "advanced") return true;
  if (advanced && m === advanced.trim().toLowerCase()) return true;
  return liveModel(m).toLowerCase() === LIVE_MODELS.strong;
}

/** Bugünden kapanışa kalan tam gün (geçmişse negatif). */
export function daysUntilShutdown(shutdown: string, now: Date = new Date()): number {
  const end = Date.UTC(Number(shutdown.slice(0, 4)), Number(shutdown.slice(5, 7)) - 1, Number(shutdown.slice(8, 10)));
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((end - today) / 86_400_000);
}

/** Realtime ucuyla (WebSocket) çalışan model mi? Ses katmanı yolu buna göre seçer. */
export function isRealtimeModel(model: string): boolean {
  return /^gpt-realtime/i.test(model.trim());
}

/**
 * Ortamda yazılı olup emekli olan model ayarları: yönetim panelinde uyarı olarak görünür (ayar yine çalışır, çünkü
 * `env.ts` değeri yerine geçen modele çevirir; ama ayarın kendisi düzeltilmeli).
 */
export const MODEL_ENV_KEYS = [
  "OPENAI_STANDARD_MODEL",
  "OPENAI_CONTENT_MODEL",
  "OPENAI_LESSON_MODEL",
  "OPENAI_LESSON_FREE_MODEL",
  "OPENAI_ADVANCED_MODEL",
  "OPENAI_OUTLINE_STANDARD_MODEL",
  "OPENAI_OUTLINE_LARGE_MODEL",
  "OPENAI_OUTLINE_FALLBACK_MODEL",
  "OPENAI_TTS_MODEL",
  "OPENAI_TTS_FALLBACK_MODEL",
  "OPENAI_IMAGE_MODEL",
  "OPENAI_STT_MODEL",
  "OPENAI_FAILOVER_MODEL",
  "OPENAI_VOICE_SEARCH_MODEL",
] as const;

export type RetiredEnvSetting = { key: string; value: string; replacement: string; shutdown: string };

export function retiredEnvSettings(source: Record<string, string | undefined> = process.env): RetiredEnvSetting[] {
  const out: RetiredEnvSetting[] = [];
  for (const key of MODEL_ENV_KEYS) {
    const value = source[key]?.trim();
    const row = retiredModel(value);
    if (value && row) out.push({ key, value, replacement: row.replacement, shutdown: row.shutdown });
  }
  return out;
}
