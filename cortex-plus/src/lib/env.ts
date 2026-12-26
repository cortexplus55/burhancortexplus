import "server-only";
// Sunucu sırları (OpenAI, Supabase servis anahtarı, PayTR, APP_SECRET …) bu modülden okunur: istemci paketine
// girerse derleme düşer (güvenlik denetimi, 4 Aralık 2026). Türler (`import type`) istemcide serbest.
import { z } from "zod";
import { liveModel, LIVE_MODELS } from "@/lib/ai/model-retirement";

export type DecisionProviderMode = "auto" | "jev" | "openai";
export type JevAccessMode = "auto" | "typesafe" | "gateway";

export function parseJevAccess(value: string | undefined): JevAccessMode {
  const v = (value ?? "auto").trim().toLowerCase();
  if (v === "typesafe" || v === "gateway" || v === "auto") return v;
  return "auto";
}

const TRUTHY_ENV = new Set(["true", "1", "yes", "on"]);

/** Jev is explicit opt-in: absent, empty, or unrecognized values all stay off. */
export function jevEnabledFromEnv(value: string | undefined): boolean {
  return value !== undefined && TRUTHY_ENV.has(value.trim().toLowerCase());
}

/** Same explicit opt-in as JEV_ENABLED — used for shadow rollout. */
export function jevShadowModeFromEnv(value: string | undefined): boolean {
  return jevEnabledFromEnv(value);
}

/** Missing or unknown values stay on auto so startup never requires a Jev key. */
export function decisionProviderFromEnv(
  value: string | undefined,
): DecisionProviderMode {
  if (value === "jev" || value === "openai") return value;
  return "auto";
}

function jevMinConfidenceFromEnv(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 0.45;
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.45;
  return Math.max(0, Math.min(1, n));
}

function jevTimeoutFromEnv(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 2000;
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return 2000;
  return n;
}

/**
 * Model ayarı (10 Aralık 2026, L-0): ortamdaki değer emekli bir modelse yerine geçen modele çevrilir
 * (`model-retirement.ts`). Vercel'de eski bir ad yazılı kalsa da istek kapanmış modele gitmez; yönetim paneli ayarın
 * kendisini uyarı olarak gösterir.
 */
function modelSetting(fallback: string) {
  return z
    .string()
    .default(fallback)
    .transform((value) => liveModel(value.trim() || fallback));
}

export const envSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().default("Cortex Plus"),
  NEXT_PUBLIC_APP_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  SUPABASE_SECRET_KEY: z.string().optional(),
  APP_SECRET: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_STANDARD_MODEL: modelSetting(LIVE_MODELS.content),
  /**
   * Asıl model (2 Ekim 2026, ürün sahibinin kararı): ders, podcast, test,
   * deneme, notlama ve AI öğretmen sohbeti — abone de ücretsiz de. Arka
   * plandaki kontrol ve onarım çağrıları OPENAI_STANDARD_MODEL'de kalır,
   * görsel çözüm OPENAI_ADVANCED_MODEL'de.
   */
  OPENAI_CONTENT_MODEL: modelSetting(LIVE_MODELS.content),
  /*
    Ders, test, podcast, kart, doğru/yanlış, sözlü içerik, hazırlık sohbeti ve
    kavram birimleri yalnız öğretmen motorlarından gelir. Eski yolları seçen
    LESSON/QUIZ/PODCAST/CARDS/PRACTICE_ENGINE, TUTOR_ENGINE ve
    TOPIC_UNITS_ENGINE anahtarları 3 Ekim 2026'da silindi (ürün sahibinin kararı).
  */
  /**
   * Ders taslağı — abone. Doğrulama ve parça onarımı standart modelde kalır.
   * Kredi eylem kodu değişmez; yalnızca bu çağrının modeli değişir.
   */
  OPENAI_LESSON_MODEL: modelSetting(LIVE_MODELS.content),
  /**
   * Ders taslağı — ücretsiz hesap. kıyas ürünü da ücretsizde küçük model kullanıyor
   * (Plus'a "1,4 kat daha akıllı model" vaat ediyor). 29 Eylül 2026 hesabı:
   * günde 6 krediyi tam kullanan ücretsiz hesap gpt-4.1 ile ayda ~88 TL,
   * bu modelle ~52 TL.
   */
  OPENAI_LESSON_FREE_MODEL: modelSetting(LIVE_MODELS.content),
  /** Yalnız aboneye açık işler (model-router). 10 Aralık 2026: gpt-4.1 kapanıyor → gpt-6.1-terra ($1/$5, gpt-4.1 $2/$8). */
  OPENAI_ADVANCED_MODEL: modelSetting(LIVE_MODELS.strong),
  /**
   * Eski kısa-not harita modeli. 27 Ekim 2026: konu haritası sayfa sayısından
   * bağımsız güçlü modeli kullanır; bu anahtar artık yönlendirmede okunmaz.
   */
  OPENAI_OUTLINE_STANDARD_MODEL: modelSetting(LIVE_MODELS.content),
  /**
   * One-shot konu haritası (>12 sayfa veya doğrulama yükseltmesi); bütün
   * materyal tek çağrıda. 8 Ekim 2026: gpt-4.1'den luna'ya (kredi sistemi v2).
   * 211 ve 99 sayfalık belgede ilk turda doğrulamadan geçti, harita aynı ya da
   * daha kapsamlı; 100 sayfada $0,30 → ~$0,01. Adı bilerek değişti: Vercel'de
   * eski `OPENAI_OUTLINE_STRONG_MODEL=gpt-4.1` tanımlıysa artık okunmuyor.
   */
  OPENAI_OUTLINE_LARGE_MODEL: modelSetting(LIVE_MODELS.content),
  /**
   * Asıl harita modeli art arda düşerse sessiz yedek model (öğrenci görmez).
   * 10 Aralık 2026: gpt-4.1-mini kapanıyor; yedek asıl modelden farklı olsun diye gpt-6.1-terra.
   */
  OPENAI_OUTLINE_FALLBACK_MODEL: modelSetting(LIVE_MODELS.strong),
  /**
   * Seslendirme (10 Aralık 2026, L-0): gpt-4o-mini-tts 6 Ocak 2027'de kapanıyor; yerine geçen model yalnız Realtime
   * ucunda çalışır (`realtime-speech.ts`). Yedek yalnız "model yok / kapatıldı" hatasında bir kez denenir.
   */
  OPENAI_TTS_MODEL: modelSetting(LIVE_MODELS.speech),
  OPENAI_TTS_FALLBACK_MODEL: modelSetting(LIVE_MODELS.speechFallback),
  /**
   * Video dersin sahne resimleri (17 Ekim 2026). dall-e-3 de çalışır; boyut ona göre seçilir. 24 Ekim 2026: canlı
   * anahtarın projesi gpt-image-1'i görmüyordu. 10 Aralık 2026: gpt-image-1.5 1 Aralık'ta kapandı, varsayılan
   * gpt-image-2.6-flare (yoksa `imageModelLadder`).
   */
  OPENAI_IMAGE_MODEL: modelSetting(LIVE_MODELS.image),
  OPENAI_STT_MODEL: modelSetting(LIVE_MODELS.transcribe),
  /** TypeSafe Jev decision engine (server-only; never expose to client). */
  TYPESAFE_API_KEY: z.string().optional(),
  /** Vercel AI Gateway key (server-only). Alternative to TYPESAFE_API_KEY. */
  AI_GATEWAY_API_KEY: z.string().optional(),
  /** auto | typesafe | gateway — unknown → auto. */
  JEV_ACCESS: z
    .string()
    .optional()
    .transform((v) => parseJevAccess(v)),
  /** Optional base URL override (test/proxy). */
  JEV_BASE_URL: z.string().optional(),
  JEV_MODEL: z.string().optional(),
  /** Explicit opt-in only — see jevEnabledFromEnv. A present API key does not imply this. */
  JEV_ENABLED: z
    .string()
    .optional()
    .transform((v) => jevEnabledFromEnv(v)),
  /** Shadow mode: Jev runs after OpenAI decision; student sees OpenAI. */
  JEV_SHADOW_MODE: z
    .string()
    .optional()
    .transform((v) => jevShadowModeFromEnv(v)),
  JEV_TIMEOUT_MS: z
    .string()
    .optional()
    .transform((v) => jevTimeoutFromEnv(v)),
  /** Min next_action.confidence to accept a Jev decision (else escalate to OpenAI). */
  JEV_MIN_CONFIDENCE: z
    .string()
    .optional()
    .transform((v) => jevMinConfidenceFromEnv(v)),
  JEV_FALLBACK_ENABLED: z
    .string()
    .optional()
    .transform((v) => v !== "false" && v !== "0"),
  /**
   * auto: Jev when enabled and a credential exists, otherwise OpenAI primary.
   * openai: never call Jev. jev: prefer Jev; missing key still starts the app.
   */
  DECISION_PROVIDER: z
    .string()
    .optional()
    .transform((v) => decisionProviderFromEnv(v)),
});

const parsed = envSchema.safeParse({
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  APP_SECRET: process.env.APP_SECRET,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_STANDARD_MODEL: process.env.OPENAI_STANDARD_MODEL,
  OPENAI_CONTENT_MODEL: process.env.OPENAI_CONTENT_MODEL,
  OPENAI_LESSON_MODEL: process.env.OPENAI_LESSON_MODEL,
  OPENAI_LESSON_FREE_MODEL: process.env.OPENAI_LESSON_FREE_MODEL,
  OPENAI_ADVANCED_MODEL: process.env.OPENAI_ADVANCED_MODEL,
  OPENAI_OUTLINE_STANDARD_MODEL: process.env.OPENAI_OUTLINE_STANDARD_MODEL,
  OPENAI_OUTLINE_LARGE_MODEL: process.env.OPENAI_OUTLINE_LARGE_MODEL,
  OPENAI_OUTLINE_FALLBACK_MODEL: process.env.OPENAI_OUTLINE_FALLBACK_MODEL,
  OPENAI_TTS_MODEL: process.env.OPENAI_TTS_MODEL,
  OPENAI_TTS_FALLBACK_MODEL: process.env.OPENAI_TTS_FALLBACK_MODEL,
  OPENAI_IMAGE_MODEL: process.env.OPENAI_IMAGE_MODEL,
  OPENAI_STT_MODEL: process.env.OPENAI_STT_MODEL,
  TYPESAFE_API_KEY: process.env.TYPESAFE_API_KEY,
  AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
  JEV_ACCESS: process.env.JEV_ACCESS,
  JEV_BASE_URL: process.env.JEV_BASE_URL,
  JEV_MODEL: process.env.JEV_MODEL,
  JEV_ENABLED: process.env.JEV_ENABLED,
  JEV_SHADOW_MODE: process.env.JEV_SHADOW_MODE,
  JEV_TIMEOUT_MS: process.env.JEV_TIMEOUT_MS,
  JEV_MIN_CONFIDENCE: process.env.JEV_MIN_CONFIDENCE,
  JEV_FALLBACK_ENABLED: process.env.JEV_FALLBACK_ENABLED,
  DECISION_PROVIDER: process.env.DECISION_PROVIDER,
});

export const env = parsed.success
  ? parsed.data
  : envSchema.parse({});

export type ActionCode =
  | "AI_CHAT_STANDARD"
  | "AI_CHAT_ADVANCED"
  | "AI_CHAT_PARENT"
  | "IMAGE_SOLUTION"
  | "DOCUMENT_PAGE_PROCESS"
  | "QUIZ_GENERATE"
  /** Düello kurma (15 Kasım 2026, Burhan onayı): 20 kredi, göç 20261115140000. */
  | "DUEL_GENERATE"
  | "FLASHCARD_GENERATE"
  | "PRACTICE_EXAM_GENERATE"
  | "PRACTICE_EXAM_GRADE"
  | "STUDY_PLAN_GENERATE"
  | "EXPORT_PDF"
  | "AUDIO_SYNTHESIZE"
  /** Kredi sistemi v2 (8 Ekim 2026): kendi maliyetiyle fiyatlanan işler. */
  | "PODCAST_GENERATE"
  | "ORAL_EXAM_GENERATE"
  | "VOICE_TURN"
  | "DOCUMENT_SCAN_PAGE"
  /** Video ders (17 Ekim 2026): senaryo + sahne resimleri + seslendirme. */
  | "VIDEO_GENERATE"
  /** Çizimli 1 dk video: şema + ses. Sahne resmi yok (27 Ekim 2026). */
  | "SKETCH_VIDEO_GENERATE"
  /** Havuz (2 Kasım 2026): hazır içerik 0 kredi, belgeden ek bölüm 15. */
  | "POOL_LESSON_VIEW"
  | "POOL_CARDS"
  | "POOL_QUIZ"
  | "DOCUMENT_SUPPLEMENT_GENERATE"
  /** Faz 4 (19 Kasım 2026, Burhan'ın kararı): doğru/yanlış testten ayrı fiyatlanır (3 kredi). */
  | "TRUE_FALSE_GENERATE"
  /** Faz 4: ders adımını "Farklı anlat" (4 kredi, adım başına önbellek, tek çağrı). */
  | "STEP_REEXPLAIN"
  /** Canlı sesli öğretmen: dakika başına (merkezi kredi, 3 Aralık 2026: 15); ilk ücretli dakika ilk soru gönderilince başlar. */
  | "REALTIME_VOICE_MINUTE"
  /** Merkezi kredi (3 Aralık 2026): belge yükleme kademeli (1–10 sayfa 2, 11–50 sayfa 5, 51–150 sayfa 10). */
  | "DOCUMENT_UPLOAD"
  /** Merkezi kredi: belgesiz ders yolu planı (2). */
  | "ROADMAP_CREATE"
  /** Merkezi kredi: Sınav Sabahı Kağıdı (3, hazırlık başına bir kez; sonra 0). */
  | "CRAM_SHEET_GENERATE"
  /** Merkezi kredi: kartlarla tekrar (3). */
  | "SPACED_REVIEW_GENERATE"
  /** Merkezi kredi: Soru-Cevap, odaklı pratik, son kontrol, zayıf nokta, tanı testi (4). */
  | "PRACTICE_SET_GENERATE"
  /** L-5 (11 Aralık 2026): ders programı fotoğrafını okuma (2; tek çağrı, okunamazsa iade). */
  | "SCHEDULE_PHOTO_READ"
  /** Tahtada anlat (11 Aralık 2026): öğretmen tahtada çizerek anlatır (5; sesi dahil, iki geçiş düşerse iade). */
  | "BOARD_LESSON_GENERATE";
