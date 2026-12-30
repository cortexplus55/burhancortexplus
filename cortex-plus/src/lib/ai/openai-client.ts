import OpenAI, { type ClientOptions } from "openai";
import { isReasoningModel } from "@/lib/ai/model-params";
import { LIVE_MODELS, liveModel, retiredModel } from "@/lib/ai/model-retirement";

/**
 * Bütün OpenAI istemcileri buradan açılır (31 Ekim 2026, lansman zırhı).
 *
 * İki iş (aşağıda yedek model): sağlayıcı 429 ile "insufficient_quota" derse (hesabın kredisi bitti) kurucuya hemen haber gider. Kota
 * bitince her ders, test, sohbet ve okuma düşer; tek iz öğrencinin gördüğü hata olurdu (LAUNCH_READINESS: "429 no
 * credits remaining"). Cevabın gövdesi kopyadan okunur: SDK'nın gördüğü cevap değişmez, uyarı isteği beklemez.
 * Uyarı modülü yalnız o anda yüklenir (sunucuya özel bağımlılıkları sıradan çağrıya girmesin).
 */
// SDK'ya iletilmeyen istek ile dönen isteği ayır. İki HTTP hatasında SDK ilkini görür.
type RetryObserver = (discarded: string, returned: string, request?: string) => void;
export function openaiClient(options: ClientOptions = {}, onBackup?: (model: string) => void, retry?: RetryObserver): OpenAI {
  alertRetiredEnvSettingsOnce();
  return new OpenAI({ ...options, fetch: guardedFetch(options.fetch, undefined, onBackup, retry) });
}

/*
  G6 (17 Aralık 2026): emekli model eşlemesi devreye girince Sentry uyarısı. Ortamdaki emekli ayarlar ilk istemci açılışında
  bir kez taranır; koda gömülü eski ad ilk yeniden yazımda bildirilir. Uyarı modülü yalnız o anda yüklenir.
*/
let envAlertQueued = false;
function alertRetiredEnvSettingsOnce(): void {
  if (envAlertQueued) return;
  envAlertQueued = true;
  void import("@/lib/ai/retired-model-alert")
    .then((module) => module.reportRetiredEnvSettings())
    .catch(() => undefined);
}

function alertRetiredCodeModel(model: string): void {
  void import("@/lib/ai/retired-model-alert")
    .then((module) => module.reportRetiredModelMapping(model, "code"))
    .catch(() => undefined);
}

/** Sağlayıcının "kredin bitti" cevabı: hız sınırı (geçici 429) değil. */
export function isQuotaExhaustedText(body: string): boolean {
  return /insufficient_quota|exceeded your current quota|no credits remaining/i.test(body);
}

/** SDK hata nesnesinde aynı ayrım (`code` alanı ya da ileti). */
export function isQuotaExhaustedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = (error as { status?: unknown }).status;
  if (status !== 429) return false;
  const code = (error as { code?: unknown }).code;
  if (code === "insufficient_quota") return true;
  if (code === "rate_limit_exceeded") return false;
  const message = error instanceof Error ? error.message : "";
  return isQuotaExhaustedText(message);
}

/*
  Kota bitti ANI (4 Aralık 2026, ürün sahibinin kararı: "açık mesaj, boşa deneme yok"). Hesabın kredisi bitince her üretim
  düşüyordu ve öğrenci "hazırlık sürüyor, yeniden dene" görüyordu; ekran aynı işi bir kez daha deniyordu (boşuna: kota
  bitince yeniden denemek bir şey değiştirmez). Hata kodu motorlardan geçerken `generation_failed`a dönüştüğü için kaynağı
  kaybolur; bu işaret kota cevabının görüldüğü anı SENKRON olarak bu sunucu örneğinde tutar. Hata cevabını kuran yer
  (`errorResponse`) iki dakika içinde düşen üretimi "sistem geçici olarak yanıt veremiyor" diye söyler. Redis'e gitmez:
  kota biten hesapta her örnek kendi düşen isteğinde cevabı zaten görür.
*/
export const PROVIDER_QUOTA_LIVE_MS = 120_000;
let quotaSeenAtMs = 0;

export function markProviderQuotaSeen(now: number = Date.now()): void {
  quotaSeenAtMs = now;
}

/** Son iki dakikada bu örnekte kota bitti cevabı görüldü mü? */
export function providerQuotaLive(now: number = Date.now(), windowMs: number = PROVIDER_QUOTA_LIVE_MS): boolean {
  return quotaSeenAtMs > 0 && now - quotaSeenAtMs < windowMs;
}

export function resetProviderQuotaLiveForTests(): void {
  quotaSeenAtMs = 0;
}

type FetchLike = NonNullable<ClientOptions["fetch"]>;

/*
  Otomatik yedek model (31 Ekim 2026, Paket J2 #8, sınav gecesi koruması).

  Asıl model (luna) 429 (hız sınırı; kota bitti değil), 500, 502, 503, 504 ya da ağ kopmasıyla düşerse aynı istek bir kez
  yedek modelle (`OPENAI_FAILOVER_MODEL`, varsayılan gpt-6.1-terra; 10 Aralık 2026'ya kadar gpt-4.1) yinelenir; öğrenci hata görmez. Yalnız metin üretimi
  uçlarında (chat/completions, responses): ses, gömme, resim ve denetim uçlarının kendi modelleri var. Yedek modelin
  bilmediği akıl yürütme alanları (reasoning_effort, reasoning, service_tier, verbosity) çıkarılır. Kota bitti 429'unda
  yedek de aynı hesaptan yer: geçilmez, kurucuya uyarı gider. SDK'nın kendi zaman aşımı isteği kestiyse (sinyal iptal)
  yedeğe geçilmez: çağıranın yeniden denemesi (`withTransientRetry`) işler. Kapatmak için `OPENAI_FAILOVER=off`.
  Kullanım kaydı çağıranın modeliyle yazılır; geçiş `openai_failover` günlüğünde görünür.
*/
const FAILOVER_STATUS = new Set([429, 500, 502, 503, 504]);
const FAILOVER_PATH = /\/(chat\/completions|responses)$/;
const PRIMARY_ONLY_FIELDS = ["reasoning_effort", "reasoning", "service_tier", "verbosity"];

export function failoverModel(env: Record<string, string | undefined> = process.env): string | null {
  if (/^(off|0|false|kapali|kapalı)$/i.test(env.OPENAI_FAILOVER?.trim() ?? "")) return null;
  // 10 Aralık 2026 (L-0): gpt-4.1 14 Ocak 2027'de kapanıyor; yedek asıl modelden (luna) farklı olsun diye terra.
  return liveModel(env.OPENAI_FAILOVER_MODEL?.trim() || LIVE_MODELS.strong);
}

/** Aynı isteğin yedek modelle gövdesi; geçilemiyorsa null. */
export function failoverInit(
  input: Parameters<FetchLike>[0],
  init: Parameters<FetchLike>[1],
  model: string | null = failoverModel(),
): RequestInit | null {
  if (!model) return null;
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : null;
  if (!url) return null;
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return null;
  }
  if (!FAILOVER_PATH.test(path) || typeof init?.body !== "string") return null;
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(init.body) as Record<string, unknown>;
  } catch {
    return null;
  }
  const current = typeof body.model === "string" ? body.model : "";
  if (!current || current === model || current.startsWith(`${model}-`)) return null;
  // Terra Chat Completions'ta araç çağrısını desteklemiyor ("Tool calling requires the Responses API"): araçlı sohbet
  // isteği yedeğe geçmez, çağıranın kendi yeniden denemesi işler.
  if (path.endsWith("/chat/completions") && Array.isArray(body.tools) && body.tools.length && /terra/i.test(model)) return null;
  const next: Record<string, unknown> = { ...body, model };
  for (const field of PRIMARY_ONLY_FIELDS) {
    // Yedek de akıl yürüten modelse düşünme düzeyi korunur (yoksa varsayılan "orta" yedeği yavaşlatır).
    if (field === "reasoning_effort" && isReasoningModel(model)) continue;
    delete next[field];
  }
  if (isReasoningModel(model) && next.reasoning_effort === "minimal") next.reasoning_effort = "low";
  const headers = new Headers(init.headers);
  headers.delete("content-length");
  return { ...init, headers, body: JSON.stringify(next) };
}

function modelOf(init: Parameters<FetchLike>[1]): string {
  try {
    return typeof init?.body === "string" ? String((JSON.parse(init.body) as { model?: unknown }).model ?? "") : "";
  } catch {
    return "";
  }
}

/*
  Asıl model takılırsa yedeğe geçiş (31 Ekim 2026, Paket J denetimi #8): madde "timeout"u da sayıyor; önceden yalnız
  hata kodu ve ağ kopmasında geçiliyordu, asıl model yanıt başlığı göndermeden askıda kalırsa öğrenci SDK'nın kendi
  süresini (90-270 sn) bekleyip hata görüyordu. Süre isteğin türüne göre (yalnız yanıt BAŞLIĞINA kadar; başlık gelince
  sayaç durur, akan gövde süreye tabi değildir):

  - Akışlı istek (`stream: true`; ders, öğretmen anlatımı, konu haritası): OpenAI akışta başlığı iş başlarken yollar.
    Varsayılan 30 sn: generate.ts'in "30 sn hiç parça gelmeyen akış ölüdür" kuralıyla (STREAM_STALL_MS) aynı eşik.
    Uzun üretim bozulmaz: süre yalnız ilk başlığa kadar, gövde dakikalarca akabilir. `OPENAI_FAILOVER_AFTER_MS`.
  - Akışsız istek: başlık ancak cevabın tamamı bitince gelir, yani başlık süresi = üretim süresi. Sabit kısa süre
    uzun ama sağlıklı üretimi keserdi. Bu yüzden çağrının KENDİ zaman aşımının %60'ı (SDK'nın `X-Stainless-Timeout`
    başlığı; en az 10 sn): 25 sn'lik denetim 15 sn'de, 90 sn'lik çağrı 54 sn'de yedeğe geçer ve yedeğe kalan %40
    süre çağıranın sinyaliyle sınırlıdır. Zaman aşımı bilinmeyen akışsız istekte süre uygulanmaz (eski davranış).

  Çağıranın sinyali (SDK zaman aşımı, kullanıcı iptali) önce keserse eskisi gibi geçilmez. `0` / `off` ikisini de kapatır.
*/
export const DEFAULT_FAILOVER_AFTER_MS = 30_000;
/** Akışsız istekte asıl modele çağrının kendi süresinin bu payı tanınır. */
export const NON_STREAM_DEADLINE_SHARE = 0.6;
export const MIN_NON_STREAM_DEADLINE_MS = 10_000;

function requestBody(init: Parameters<FetchLike>[1]): Record<string, unknown> | null {
  if (typeof init?.body !== "string") return null;
  try {
    const parsed = JSON.parse(init.body) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Asıl modele başlık için tanınan süre (ms); null = süre yok. */
export function primaryDeadlineMs(init: Parameters<FetchLike>[1], streamDeadlineMs: number | null): number | null {
  if (!streamDeadlineMs) return null;
  if (requestBody(init)?.stream === true) return streamDeadlineMs;
  const seconds = Number(new Headers(init?.headers).get("x-stainless-timeout") ?? "");
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.max(MIN_NON_STREAM_DEADLINE_MS, Math.round(seconds * 1000 * NON_STREAM_DEADLINE_SHARE));
}

export function failoverAfterMs(env: Record<string, string | undefined> = process.env): number | null {
  const raw = env.OPENAI_FAILOVER_AFTER_MS?.trim();
  if (!raw) return DEFAULT_FAILOVER_AFTER_MS;
  if (/^(off|kapali|kapalı|false)$/i.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.max(1_000, Math.round(value));
}

class PrimaryDeadlineError extends Error {
  constructor() {
    super("openai_primary_deadline");
    this.name = "PrimaryDeadlineError";
  }
}

/** Asıl isteği başlık süresiyle çağırır; süre dolarsa `PrimaryDeadlineError` fırlatır. */
async function callWithDeadline(
  call: FetchLike,
  input: Parameters<FetchLike>[0],
  init: Parameters<FetchLike>[1],
  deadlineMs: number | null,
): Promise<Response> {
  if (!deadlineMs) return call(input, init);
  const controller = new AbortController();
  const outer = init?.signal ?? null;
  if (outer?.aborted) return call(input, init);
  const onOuterAbort = () => controller.abort((outer as AbortSignal & { reason?: unknown }).reason);
  outer?.addEventListener("abort", onOuterAbort, { once: true });
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    controller.abort(new PrimaryDeadlineError());
  }, deadlineMs);
  try {
    // Başlıklar geldi: süre biter, ama çağıranın iptali akan gövdeyi kesmeye devam eder (bağ kalır).
    return await call(input, { ...init, signal: controller.signal });
  } catch (error) {
    outer?.removeEventListener("abort", onOuterAbort);
    if (expired && !outer?.aborted) throw new PrimaryDeadlineError();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/*
  Düşünme alanları yalnız akıl yürüten modele (4 Aralık 2026, yük testi). Çağrı yerleri alanı `reasoningEffortFor` ile
  yazar; bu son kapı yeni bir çağrı yeri unutursa diye: metin üretimi isteğinde model akıl yürüten değilse
  `reasoning_effort`, `reasoning` ve `verbosity` gövdeden çıkar. Aksi hâlde sağlayıcı isteği 400 ile reddeder ve 400
  yedek modele geçmez (geçici değil): yazılı denemenin model merdiveni bu yüzden aynı isteği işlev süresi bitene kadar
  yineledi. Çıkarma süreç başına model başına bir kez günlüğe yazılır (çağrı yerini bulmak için).
*/
const REASONING_ONLY_FIELDS = ["reasoning_effort", "reasoning", "verbosity"] as const;
const strippedModelsLogged = new Set<string>();

export function withoutUnsupportedReasoning(
  input: Parameters<FetchLike>[0],
  init: Parameters<FetchLike>[1],
): Parameters<FetchLike>[1] {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : null;
  if (!url || typeof init?.body !== "string") return init;
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return init;
  }
  if (!FAILOVER_PATH.test(path)) return init;
  const body = requestBody(init);
  const model = typeof body?.model === "string" ? body.model : "";
  if (!body || !model || isReasoningModel(model)) return init;
  const present = REASONING_ONLY_FIELDS.filter((field) => field in body);
  if (!present.length) return init;
  const next: Record<string, unknown> = { ...body };
  for (const field of present) delete next[field];
  if (!strippedModelsLogged.has(model)) {
    strippedModelsLogged.add(model);
    console.warn("openai_reasoning_field_dropped", { model, fields: present });
  }
  const headers = new Headers(init.headers);
  headers.delete("content-length");
  return { ...init, headers, body: JSON.stringify(next) };
}

/*
  Emekli model yakalayıcısı (10 Aralık 2026, L-0). Ortamdaki model adları `env.ts`'te zaten yerine geçen modele çevriliyor;
  bu kapı koda gömülü kalmış adlar için (eski etiketler, eski betikler; G6, 17 Aralık 2026 itibarıyla kodda yok): JSON gövdeli
  isteklerde (metin üretimi, görsel, gömme) `model` emekliyse yerine geçen yazılır. Eski model akıl yürütmeyen bir
  modelse ve yenisi akıl yürütüyorsa parametreler uyarlanır (`samplingParams` ile aynı kural): `max_tokens` →
  `max_completion_tokens` (8 katı, en az 2.000), `temperature` / `top_p` / ceza alanları çıkar, düşünme düzeyi eskisinin
  hızına yakın kalsın diye "low" (Sohbet ucunda araçlı istekte luna yalnız "none" kabul ediyor). Model başına bir kez
  `openai_retired_model_rewritten` günlüğü: çağrı yerini bulup düzeltmek için.

  Terra (güçlü rol, gpt-4.1'in yerine) düşünme düzeyi belirtilmeden çağrılırsa "low" alır: eski çağrı yerleri hızlı,
  akıl yürütmeyen bir model için yazıldı; varsayılan "orta" onları yavaşlatırdı.
*/
const JSON_MODEL_PATH = /\/(chat\/completions|responses|images\/generations|images\/edits|embeddings)$/;
const NON_REASONING_FIELDS = ["temperature", "top_p", "presence_penalty", "frequency_penalty", "logprobs", "top_logprobs"];
const rewrittenModelsLogged = new Set<string>();

export function withLiveModel(
  input: Parameters<FetchLike>[0],
  init: Parameters<FetchLike>[1],
): Parameters<FetchLike>[1] {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : null;
  if (!url || typeof init?.body !== "string") return init;
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return init;
  }
  if (!JSON_MODEL_PATH.test(path)) return init;
  const body = requestBody(init);
  const model = typeof body?.model === "string" ? body.model : "";
  if (!body || !model) return init;
  const retired = retiredModel(model);
  const next: Record<string, unknown> = { ...body };
  let changed = false;
  if (retired) {
    next.model = retired.replacement;
    changed = true;
    if (!rewrittenModelsLogged.has(model)) {
      rewrittenModelsLogged.add(model);
      console.warn("openai_retired_model_rewritten", { from: model, to: retired.replacement, shutdown: retired.shutdown });
      alertRetiredCodeModel(model);
    }
    const isText = FAILOVER_PATH.test(path);
    if (isText && !isReasoningModel(model) && isReasoningModel(retired.replacement)) {
      for (const field of NON_REASONING_FIELDS) delete next[field];
      if (typeof next.max_tokens === "number") {
        next.max_completion_tokens = Math.max(2_000, next.max_tokens * 8);
        delete next.max_tokens;
      }
      const toolCall = path.endsWith("/chat/completions") && Array.isArray(next.tools) && (next.tools as unknown[]).length > 0;
      if (path.endsWith("/chat/completions") && !("reasoning_effort" in next)) next.reasoning_effort = toolCall ? "none" : "low";
      if (path.endsWith("/responses") && !("reasoning" in next)) next.reasoning = { effort: "low" };
    }
  }
  const target = String(next.model);
  if (/terra/i.test(target) && FAILOVER_PATH.test(path)) {
    if (path.endsWith("/chat/completions") && !("reasoning_effort" in next)) {
      next.reasoning_effort = "low";
      changed = true;
    }
    if (path.endsWith("/responses") && !("reasoning" in next)) {
      next.reasoning = { effort: "low" };
      changed = true;
    }
  }
  if (!changed) return init;
  const headers = new Headers(init.headers);
  headers.delete("content-length");
  return { ...init, headers, body: JSON.stringify(next) };
}

// Yedek yanıtı SDK'ya dönmese bile açık kota hatasını bildir. Hız sınırı fatura uyarısı değildir.
async function noteQuota(response: Response): Promise<boolean> {
  if (response.status !== 429) return false;
  const text = await response.clone().text().catch(() => "");
  if (!isQuotaExhaustedText(text)) return false;
  if (!/insufficient_quota/i.test(text) && /rate.limit|(?:requests|tokens) per minute|\b(?:rpm|tpm)\b/i.test(text)) return false;
  try {
    const error = JSON.parse(text)?.error;
    if (error?.code && error.code !== "insufficient_quota") return false;
    if (error?.type === "rate_limit_exceeded") return false;
  } catch {
    // Bazı sağlayıcı yanıtları düz metin.
  }
  markProviderQuotaSeen();
  void import("@/lib/ai/provider-quota")
    .then(({ noteProviderQuotaExhausted }) => noteProviderQuotaExhausted())
    .catch(() => undefined);
  return true;
}

/** Testler için dışa açık; üretimde `createOpenAIClient` kullanır. */
export function guardedFetch(
  inner?: ClientOptions["fetch"],
  deadlineMs: number | null = failoverAfterMs(),
  onBackup?: (model: string) => void,
  retryObserver?: RetryObserver,
): FetchLike {
  const switching = (from: RequestInit | undefined, to: RequestInit | undefined, request?: string) => {
    try { retryObserver?.(modelOf(from), modelOf(to), request); } catch { /* Ölçüm ikinci isteği etkilemez. */ }
  };
  const observed = (response: Response, init: RequestInit) => {
    if (response.ok && onBackup) {
      try { onBackup(modelOf(init)); } catch { /* A notification must not trigger another request. */ }
    }
    return response;
  };
  return async (input, rawInit) => {
    const call = inner ?? globalThis.fetch;
    const init = withoutUnsupportedReasoning(input, withLiveModel(input, rawInit));
    let response: Response;
    try {
      // Yedeğe geçilemeyen istekte (ses, gömme …) süre uygulanmaz: davranış eskisi gibi.
      const deadline = failoverInit(input, init) ? primaryDeadlineMs(init, deadlineMs) : null;
      response = await callWithDeadline(call, input, init, deadline);
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      const retry = failoverInit(input, init);
      if (!retry) throw error;
      const reason = error instanceof PrimaryDeadlineError ? "timeout" : "network";
      console.warn("openai_failover", { from: modelOf(init), to: failoverModel(), reason });
      switching(init, retry);
      const second = await call(input, withLiveModel(input, retry));
      await noteQuota(second);
      return observed(second, retry);
    }
    if (!FAILOVER_STATUS.has(response.status)) return response;
    if (await noteQuota(response)) return response;
    const retry = failoverInit(input, init);
    if (!retry || init?.signal?.aborted) return response;
    console.warn("openai_failover", { from: modelOf(init), to: failoverModel(), reason: response.status });
    try {
      const second = await call(input, withLiveModel(input, retry));
      await noteQuota(second);
      if (!second.ok) {
        switching(retry, init, second.headers?.get("x-request-id") ?? undefined);
        return response;
      }
      switching(init, retry, response.headers?.get("x-request-id") ?? undefined);
      return observed(second, retry);
    } catch {
      switching(retry, init);
      return response;
    }
  };
}
