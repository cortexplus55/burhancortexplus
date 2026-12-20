import "server-only";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import {
  clientKey,
  dailyKey,
  rateLimit,
  retryAfterSeconds,
  trackDistinct,
  userKey,
  type RateLimitResult,
} from "@/lib/rate-limit";
import { hashIp, recordAbuse, requestIp } from "@/lib/abuse/record";
import { sharedCounterAvailable } from "@/lib/abuse/fail-closed";
import { reportRateLimitDegraded } from "@/lib/abuse/rate-limit-alert";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { isAdminUser, primeNotAdmin } from "@/lib/auth/roles";
import { sharedCacheGetMany, sharedCacheSet } from "@/lib/cache/shared-ttl-cache";
import {
  isLiveSessionGate,
  SESSION_CONTEXT_TTL_SECONDS,
  sessionGateKey,
  sessionNotAdminKey,
} from "@/lib/auth/session-keys";
import { gateFromRefusal } from "@/lib/entitlements/gate";
import { DOCUMENT_MAX_PAGES, creditLabel } from "@/lib/credits/config";
import { INSUFFICIENT_CREDITS_LINE } from "@/lib/credits/credit-events";
import { providerQuotaLive } from "@/lib/ai/openai-client";
import { PROVIDER_UNAVAILABLE_LINE } from "@/lib/learning/provider-unavailable";

export type ApiContext = {
  userId: string;
  email: string | null;
  /** Sunucuda `user_roles`'tan okunur; istek gövdesi ya da çerez bunu değiştiremez. */
  isAdmin: boolean;
  service: ReturnType<typeof createServiceClient>;
  /**
   * Kullanıcının kendi istemcisi — satır güvenliği kuralları geçerli.
   * Kapı bunu zaten kurmuş oluyor; uçlar ikinci kez kurup ikinci bir
   * doğrulama turu ödemesin diye burada duruyor.
   */
  supabase: Awaited<ReturnType<typeof createClient>>;
  /**
   * Oturum kaydının kullanıcı bilgisi (`user_metadata`; kapının zaten okuduğu kullanıcıdan, ek istek yok). Güvenlik
   * kararı için kullanılmaz (öğrenci değiştirebilir); yalnız tercihler (öğretmen karakteri, 10 Aralık 2026).
   */
  userMetadata?: Record<string, unknown>;
};

export type GuardOptions = {
  scope: string;
  /** Kullanıcı başına pencere içi sınır. */
  limit?: number;
  windowSeconds?: number;
  /**
   * Kullanıcı başına günlük tavan. Verilmezse dakikalık sınırdan türetilir.
   *
   * Neden ayrıca gerekiyor: dakikalık sınır ani seli durduruyor ama yavaş
   * öğütmeyi görmüyor. Dakikada 40 isteğe izin veren bir uç, sınıra hiç
   * takılmadan günde elli binden fazla istek geçirebilir.
   */
  dailyLimit?: number;
  /**
   * Hesabın gün içinde kaç farklı yerden kullanıldığını izler.
   *
   * Yalnızca pahalı uçlarda açılıyor: ek bir Redis turu maliyeti var ve
   * yanında zaten bir yapay zekâ çağrısı duruyorsa bu maliyet yok sayılır.
   * Ucuz bir listeleme ucunda aynı şeyi yapmak, ölçtüğü şeyden pahalıya
   * mal olurdu.
   */
  trackSharing?: boolean;
  /**
   * Pahalı üretim ucu (G9, 17 Aralık 2026; 5 Kredi ve üstü işler: tahta, video, podcast, deneme). Paylaşımlı sayaç
   * (Redis) yokken ve bayrak `rate_limit_strict` bu kullanıcıda açıkken istek 503 ile reddedilir (bellek yedeği her
   * sunucu örneğinde ayrı sayar, sınır gevşer); ucuz uçlar bellek yedeğiyle sürer. Ders adımları yol ucundan geçtiği
   * ve ilerleme yoklaması aynı uca gittiği için burada değil, kredi ayırmasında durur (K0, `failClosedBlocks`).
   */
  expensive?: boolean;
};

/** G9: pahalı uçları Redis yokken reddetme bayrağı. */
export const RATE_LIMIT_STRICT_FLAG = "rate_limit_strict";

/**
 * Kaç farklı yerden sonra "paylaşılıyor olabilir" denecek.
 *
 * Yüksek tutuldu: bir öğrenci gün içinde evde wifi, yolda mobil veri, okulda
 * başka bir ağ kullanır — üç dört yer tek başına normal. Buna takılan bir
 * hesap zaten engellenmiyor, yalnızca panelde görünüyor.
 */
const SHARING_THRESHOLD = 8;

/**
 * Giriş yapmamış istek için adres başına sınır.
 *
 * Bu sayı düşük tutulabiliyor çünkü giriş yapmamış bir istekten beklenen tek
 * şey 401 almak. Okul ağındaki otuz öğrenci bu kuyruğu paylaşmıyor: onlar
 * giriş yaptığı anda sayaç kendi kimliklerine geçiyor.
 */
const ANON_LIMIT = 20;
const ANON_WINDOW = 60;

/**
 * Yöneticinin istek sınırı çarpanı.
 *
 * Sınır kaldırılmıyor: hesap ele geçirilirse maliyet yine bir tavana çarpsın.
 * On kat, kurucunun gün boyu uçtan uca test yaparken takılmayacağı bir pay.
 */
export const ADMIN_RATE_MULTIPLIER = 10;

/** Yönetici sınıra takılınca kredi ya da satın alma dili kullanılmıyor. */
export const ADMIN_RATE_MESSAGE =
  "Çok hızlı istek gönderildi. Birkaç saniye sonra yeniden dene.";

function hasAuthCookie(request: Request): boolean {
  return (request.headers.get("cookie") ?? "").includes("sb-");
}

function tooManyResponse(result: RateLimitResult, message?: string) {
  return NextResponse.json(
    {
      error:
        message ?? "Çok fazla istek gönderildi. Lütfen biraz bekleyin.",
    },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSeconds(result)) },
    },
  );
}

function unauthorizedResponse() {
  return errorResponse(401, "AUTH_REQUIRED");
}

/** Giriş yapmamış isteğin adres kuyruğu — doğrulama sunucusuna gitmeden önce. */
async function anonGate(request: Request, scope: string) {
  const result = await rateLimit(
    clientKey(request, `anon:${scope}`),
    ANON_LIMIT,
    ANON_WINDOW,
  );
  if (!result.allowed) {
    void recordAbuse({
      signal: "rate_limit",
      scope,
      request,
      metadata: { stage: "anon", limit: ANON_LIMIT },
    });
  }
  return result;
}

export async function withUser(
  request: Request,
  options: GuardOptions,
): Promise<{ ok: true; ctx: ApiContext } | { ok: false; response: NextResponse }> {
  const { scope } = options;
  const baseLimit = options.limit ?? 30;
  const windowSeconds = options.windowSeconds ?? 60;
  const baseDailyLimit = options.dailyLimit ?? Math.max(100, baseLimit * 20);

  // 1) Oturum çerezi yoksa sonuç zaten 401. Doğrulama sunucusuna gitmeden
  //    kesiyoruz; yoksa giriş yapmamış bir sel, her istekte bize bir ağ turu
  //    ödetirdi.
  if (!hasAuthCookie(request)) {
    const anon = await anonGate(request, scope);
    return {
      ok: false,
      response: anon.allowed ? unauthorizedResponse() : tooManyResponse(anon),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    // Çerez var ama geçersiz. Süresi dolmuş oturum da olabilir, elde
    // tutulmuş bir çerezle deneme de — ikisi de adres kuyruğuna yazılır.
    const anon = await anonGate(request, scope);
    return {
      ok: false,
      response: anon.allowed ? unauthorizedResponse() : tooManyResponse(anon),
    };
  }

  const service = createServiceClient();
  // Yük testi (4 Aralık 2026): her API isteği hesap satırını ve `is_admin` RPC'sini ayrı ayrı soruyordu; 50 öğrencide
  // bağlantı havuzunda sıra bekleyen sorguların bir kısmı bunlardı. Middleware'in 45 sn'lik oturum kaydı (etkin,
  // silinmemiş, kurulumu bitmiş hesap; askı, silinme ve profil değişikliği siler) hesabı doğrular; "yönetici değil"
  // cevabı da 45 sn tutulur. İkisi tek Redis turunda okunur; önbellek yoksa ya da okunamazsa eski iki sorgu.
  const [cachedGate, cachedNotAdmin] = await sharedCacheGetMany<unknown>([
    sessionGateKey(user.id),
    sessionNotAdminKey(user.id),
  ]);
  const accountKnown = isLiveSessionGate(cachedGate);
  const notAdminKnown = cachedNotAdmin === true;
  if (notAdminKnown) primeNotAdmin(service, user.id);
  const [{ data: account, error: accountError }, isAdmin] = await Promise.all([
    accountKnown
      ? Promise.resolve({ data: { id: user.id, deleted_at: null }, error: null })
      : service.from("profiles").select("id, deleted_at").eq("id", user.id).maybeSingle(),
    notAdminKnown ? Promise.resolve(false) : isAdminUser(service, user.id),
  ]);
  if (accountError) return { ok: false, response: NextResponse.json({ error: "Hesabın şu an doğrulanamıyor. Yeniden dene." }, { status: 503 }) };
  if (!account || account.deleted_at) return { ok: false, response: unauthorizedResponse() };
  // Olumsuz cevap tutulur (RPC iki kez düştüyse de: "kimse yanlışlıkla sınırsız olmaz" yönü). Olumlu cevap tutulmaz.
  if (!isAdmin && !notAdminKnown) void sharedCacheSet(sessionNotAdminKey(user.id), true, SESSION_CONTEXT_TTL_SECONDS).catch(() => undefined);

  // G9: paylaşımlı sayaç yokken pahalı uç (K0'ın yardımcısı `sharedCounterAvailable`). Kurucu muaf.
  if (options.expensive && !isAdmin && !sharedCounterAvailable()) {
    if (await isFeatureEnabled(service, RATE_LIMIT_STRICT_FLAG, user.id).catch(() => false)) {
      reportRateLimitDegraded("expensive_rejected", scope);
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Sistem şu an yoğun. Birkaç dakika sonra yeniden dene; kredin düşmedi.", code: "rate_limit_unavailable" },
          { status: 503, headers: { "Retry-After": "60" } },
        ),
      };
    }
  }

  const multiplier = isAdmin ? ADMIN_RATE_MULTIPLIER : 1;
  const limit = baseLimit * multiplier;
  const dailyLimit = baseDailyLimit * multiplier;

  // 2) Asıl sınır kişiye bağlı.
  const perMinute = await rateLimit(userKey(user.id, scope), limit, windowSeconds);
  if (!perMinute.allowed) {
    void recordAbuse({
      signal: "rate_limit",
      scope,
      userId: user.id,
      request,
      metadata: { limit, windowSeconds, admin: isAdmin },
    });
    return {
      ok: false,
      response: tooManyResponse(perMinute, isAdmin ? ADMIN_RATE_MESSAGE : undefined),
    };
  }

  // 3) Günlük tavan. Dakikalık sınıra takılan istek buraya hiç gelmiyor:
  //    engellenmiş bir seri, günlük bütçeyi yemesin.
  const perDay = await rateLimit(dailyKey(user.id, scope), dailyLimit, 86400);
  if (!perDay.allowed) {
    void recordAbuse({
      signal: "daily_cap",
      severity: "medium",
      scope,
      userId: user.id,
      request,
      metadata: { dailyLimit },
    });
    return {
      ok: false,
      response: tooManyResponse(
        perDay,
        "Bugünlük kullanım sınırına ulaştın. Yarın kaldığın yerden devam edebilirsin.",
      ),
    };
  }

  // 4) Hesap paylaşımı izi. Engellemiyor, yalnızca kaydediyor.
  if (options.trackSharing) {
    const ipHash = hashIp(requestIp(request));
    if (ipHash) {
      const places = await trackDistinct(
        `cortex:places:${user.id}:${new Date().toISOString().slice(0, 10)}`,
        ipHash,
        86400,
      );
      if (places >= SHARING_THRESHOLD) {
        void recordAbuse({
          signal: "session_spread",
          severity: "medium",
          scope,
          userId: user.id,
          request,
          metadata: { distinctPlaces: places, threshold: SHARING_THRESHOLD },
          // Günde bir kayıt yeter; asıl bilgi "bugün oldu", kaç kez değil.
          dedupeSeconds: 86400,
        });
      }
    }
  }

  return {
    ok: true,
    ctx: {
      userId: user.id,
      email: user.email ?? null,
      isAdmin,
      service,
      supabase,
      userMetadata: (user.user_metadata ?? {}) as Record<string, unknown>,
    },
  };
}

/**
 * Girişi olmayan uçlar için sınır (telefondan yükleme bağlantısı gibi).
 * Sınır aşılmadıysa `null` döner; aşıldıysa doğrudan döndürülecek yanıt.
 *
 * `subject` verilirse sayaç IP'ye değil ona bağlanır (oturumdaki kullanıcı, telefon bağlantısının kodu). 31 Ekim 2026:
 * okulda ya da yurtta bütün öğrenciler aynı IP'den çıkıyor; IP'ye bağlı sayaç bir sınıfın düellosunda 50 öğrenciden
 * 40'ını "çok fazla istek" ile düşürüyordu.
 */
export async function guestLimit(
  request: Request,
  options: {
    scope: string;
    limit?: number;
    windowSeconds?: number;
    signal?: "rate_limit" | "token_bruteforce";
    severity?: "low" | "medium" | "high";
    subject?: string | null;
  },
): Promise<NextResponse | null> {
  const key = options.subject
    ? `cortex:${options.scope}:s:${createHash("sha256").update(options.subject).digest("hex").slice(0, 32)}`
    : clientKey(request, options.scope);
  const result = await rateLimit(
    key,
    options.limit ?? 20,
    options.windowSeconds ?? 60,
  );
  if (result.allowed) return null;

  void recordAbuse({
    signal: options.signal ?? "rate_limit",
    severity: options.severity ?? "low",
    scope: options.scope,
    request,
    metadata: { limit: options.limit ?? 20 },
  });
  return tooManyResponse(result);
}

/** Düelloda oturumlu oyuncunun dakikalık sınırı (kişi başına). */
export const DUEL_USER_LIMIT = 10;
/** Misafirin sınırı IP başına: bir sınıf aynı ağdan, çoğu misafir bağlantıyla gelir. */
export const DUEL_GUEST_IP_LIMIT = 60;

/**
 * Düello uçlarının sınırı (31 Ekim 2026): oturum varsa sayaç öğrencinin, yoksa IP'nin (daha geniş). Eskiden herkes
 * IP'den sayılıyordu: okul ya da yurt ağında 50 kişilik bir sınıf düellosunda 10'dan sonraki herkes 429 alıyordu.
 */
export function duelLimit(request: Request, scope: string, userId: string | null): Promise<NextResponse | null> {
  return userId
    ? guestLimit(request, { scope, limit: DUEL_USER_LIMIT, subject: `u:${userId}` })
    : guestLimit(request, { scope: `${scope}-guest`, limit: DUEL_GUEST_IP_LIMIT });
}

/** Telefon yükleme uçlarında bir IP'nin tavanı (kod 16 rastgele bayt: tahminle bulunamaz; tavan bedava çalıştırmaya). */
export const PHONE_UPLOAD_IP_CEILING = 1_200;

/**
 * Telefon yükleme uçları (31 Ekim 2026): sayaç bağlantının kodunda, IP'de yalnız geniş bir tavan. Bilgisayar
 * laboratuvarında 30 masaüstü aynı IP'den "telefon yükledi mi" diye yokluyor, aynı ağdaki telefonlar fotoğraf
 * gönderiyordu; IP başına 60/120 sınırı hepsini birden düşürüyordu.
 */
export async function phoneUploadLimit(
  request: Request,
  token: string,
  options: { scope: "phone-upload" | "phone-upload-poll"; limit: number },
): Promise<NextResponse | null> {
  const ceiling = await guestLimit(request, {
    scope: `${options.scope}-ip`,
    limit: PHONE_UPLOAD_IP_CEILING,
    signal: "token_bruteforce",
    severity: "medium",
  });
  if (ceiling) return ceiling;
  return guestLimit(request, { scope: options.scope, limit: options.limit, subject: `t:${token}` });
}

/** "Bu işlem için 5 Kredi gerekiyor; bakiyen 2 Kredi." — sayılar yoksa genel cümle. */
export function insufficientCreditsMessage(extras: Record<string, unknown> = {}): string {
  const required = Number(extras.required);
  if (!Number.isFinite(required)) return INSUFFICIENT_CREDITS_LINE;
  const available = Number.isFinite(Number(extras.available)) ? Number(extras.available) : 0;
  return `Bu işlem için ${creditLabel(required)} gerekiyor; bakiyen ${creditLabel(available)}.`;
}

/**
 * Kredi reddinin standart yanıtı (Merkezi Kredi, 3 Aralık 2026): yetersiz kredide 402 `INSUFFICIENT_CREDITS` ve
 * gövdede `required`, `available`, `deficit` (istemcinin "Yetersiz Kredi" penceresi bunu okur). Harcama sigortası ve
 * okunamayan fotoğraf da 402 (kendi kodlarıyla); süren ya da bitmiş aynı işlem 409; 150 sayfayı aşan belge 422.
 * `refusal` alanı `ReservationResult`'ın aynısı (`credits/service.ts`'i içe aktarmadan; testler o modülü taklit eder).
 */
export function creditRefusalResponse(
  result: {
    reason: string;
    refusal?: { kind: string };
    required?: number;
    available?: number;
    deficit?: number;
  },
  extras: Record<string, unknown> = {},
) {
  // K1: saatlik 300 kredi sınırı (yalnız credit_tariff_v2 açıkken); kısa bekleme, kredi düşmedi.
  // K4: ücretsiz planda Pro'ya özel iş (kredi düşmedi).
  if (result.reason === "insufficient_credits" && result.refusal?.kind === "plus_required") {
    return errorResponse(402, "plus_required", extras);
  }
  if (result.reason === "insufficient_credits" && result.refusal?.kind === "rate") {
    return errorResponse(429, "credit_rate_limit", { retryAfterSeconds: 600, ...extras });
  }
  if (result.reason === "insufficient_credits") {
    const code =
      result.refusal?.kind === "spend_cap"
        ? "spend_cap_free"
        : result.refusal?.kind === "photo_abuse"
          ? "free_photo_abuse_limit"
          : "INSUFFICIENT_CREDITS";
    const shortfall =
      typeof result.required === "number"
        ? { required: result.required, available: result.available ?? 0, deficit: result.deficit ?? 0 }
        : {};
    return errorResponse(402, code, { ...shortfall, ...extras });
  }
  if (result.reason === "operation_in_progress" || result.reason === "operation_completed") {
    return errorResponse(409, result.reason, extras);
  }
  if (result.reason === "document_too_large") return errorResponse(422, "document_too_large", extras);
  return errorResponse(500, "generation_failed", extras);
}

export function errorResponse(
  status: number,
  code: string,
  extras: Record<string, unknown> = {},
) {
  // Sağlayıcının kredisi bittiyse (son iki dakikada bu örnekte kota cevabı görüldü) düşen üretim "hazırlık sürüyor"
  // değil, geçici kesinti: ekran boşuna kendiliğinden yeniden denemez ve nedeni açıkça söyler (4 Aralık 2026).
  if (code === "generation_failed" && providerQuotaLive()) {
    code = "ai_provider_unavailable";
    status = 503;
  }
  /*
    Merkezi Kredi (3 Aralık 2026): yetersiz kredide cümle sayılarla ("Bu işlem için 5 Kredi gerekiyor; bakiyen 2
    Kredi."); istemcinin "Yetersiz Kredi" penceresi aynı sayıları `required`, `available`, `deficit` alanlarından okur.
    Eski kod (`insufficient_credits`) ve yeni kod (`INSUFFICIENT_CREDITS`) aynı cümle.
  */
  const insufficient = insufficientCreditsMessage(extras);
  const messages: Record<string, string> = {
    insufficient_credits: insufficient,
    INSUFFICIENT_CREDITS: insufficient,
    document_too_large: `Tek seferde en çok ${DOCUMENT_MAX_PAGES} sayfa yüklenebilir. Belgeyi bölüp parça parça yükle; kredin düşmedi.`,
    parent_coach_exhausted:
      "Ücretsiz Destek hakkın doldu. Plus gerekmez; kota yenilenince tekrar yazabilirsin.",
    invalid_action: "Geçersiz işlem tanımı.",
    operation_in_progress: "Bu işlem hâlâ hazırlanıyor. Biraz sonra yeniden dene; ikinci kez kredi düşmedi.",
    operation_completed: "Bu işlem zaten tamamlandı. Kaydedilmiş sonucu açabilirsin; tekrar kredi düşmedi.",
    ai_not_configured: "AI servisi henüz yapılandırılmadı.",
    invalid_ai_response: "Yanıt bu sefer gelmedi. Birkaç saniye sonra yeniden dene.",
    podcast_script_rejected:
      "Podcast metni doğrulanamadı. Tutmayan sayı yayınlanmadı; yeniden deneyebilirsin.",
    generation_failed: "Hazırlık sürüyor. Yeniden dene.",
    ai_provider_unavailable: PROVIDER_UNAVAILABLE_LINE,
    generation_busy: "Şu an çok yoğun; sıradaydın ama yer açılmadı. Birkaç dakika sonra yeniden dene. Hakkından düşülmedi.",
    delivery_failed: "Kartlar kaydedilemedi. Lütfen tekrar dene.",
    save_failed: "Değişiklik kaydedilemedi. Lütfen tekrar dene.",
    invalid_input: "Gönderilen bilgiler geçersiz.",
    legal_consent_required:
      "Ödemeye geçmeden önce Ön Bilgilendirme Formu'nu ve Mesafeli Satış Sözleşmesi'ni okuyup onaylaman gerekiyor.",
    performance_consent_required:
      "Ödemeye geçmek için hizmetin hemen başlamasını istediğini ayrı kutuyla onaylaman gerekiyor.",
    not_found: "Kayıt bulunamadı.",
    duel_unavailable: "Düellolar henüz açılmadı. Kısa süre sonra yeniden dene; hakkından düşülmedi.",
    forbidden: "Bu içeriğe erişim yetkin yok.",
    no_topics: "Önce en az bir konu ekle.",
    storage_full:
      "Yükleme alanın doldu. Yeni belge eklemek için eskilerinden birini sil.",
    invalid_file:
      "Bu dosya yüklenemedi. PDF en fazla 50 MB, diğer desteklenen dosyalar en fazla 15 MB olabilir.",
    upload_failed:
      "Yükleme sırasında bir sorun oluştu. Lütfen tekrar dene.",
    content_verification_failed:
      "Üretilen sorular eğitim doğrulamasından geçmedi. Tekrar dener misin?",
    source_unavailable:
      "Seçili belge kaynağı okunamadı. Belgeyi yeniden işle veya başka kaynak seç.",
    no_measurable_topics:
      "Ölçülebilir konu bulunamadı. Konu haritasını kontrol et.",
    AUTH_REQUIRED: "Bu işlem için giriş yapmalısın.",
    premium_required: "Bu özellik Plus aboneliğine özel.",
    // Eski ücretsiz sayaç kodları (24 Ekim – 3 Aralık 2026). Merkezi Kredi'de paket kilidi ve sayaç yok; bir eski
    // yol yine de bu kodu dönerse kredi diliyle söylenir ("Plus'ta açık", geri sayım, haftalık hak yok).
    free_image_limit: insufficient,
    free_lesson_limit: insufficient,
    free_chat_limit: insufficient,
    free_photo_limit: insufficient,
    free_included_limit:
      "Bugün çok sayıda çalışma adımı açtın; günlük güvenlik sınırı doldu. Gece yarısı yenilenir; kredin düşmedi.",
    // Lansman zırhı (5 Kasım 2026): küresel günlük harcama sigortası ve okunamayan fotoğraf döngüsü; yalnız ücretsiz hesap.
    // Kurucu Kokpiti koruma modu (Faz 13): günlük OpenAI bütçesi aşıldı; ağır işler (video, canlı ses) geçici kapalı.
    ai_budget_protection:
      "Bu özellik şu an geçici olarak kapalı. Ders, test ve sohbet çalışıyor; biraz sonra yeniden dene. Hakkından düşülmedi.",
    spend_cap_free:
      "⚡ Yoğun sınav trafiği nedeniyle şu an yalnız Hazır Müfredat Havuzu ve Plus üyelerimiz için anlık AI üretimi aktiftir. Hazır müfredattan çalışmaya devam edebilir ya da Plus'a geçebilirsin.",
    plus_required: "Bu özellik Go, Pro ve Elite paketlerinde açık. Ücretsiz planda ders, kartlar, doğru/yanlış ve konu testi çalışır; kredin düşmedi.",
    credit_rate_limit: "Biraz hızlı gidiyorsun, 10 dakika sonra devam edebilirsin. Kredin düşmedi.",
    free_photo_abuse_limit:
      "Bugün 3 fotoğraf okunamadı; fotoğraf denemesi yarın yenilenir. Net ve iyi aydınlatılmış bir fotoğrafla yeniden dene; okunamayan fotoğraf krediden düşmez.",
  };
  /*
    `code` de gönderiliyor. Sebebi somut: podcast oynatıcısı 402'yi tek başına
    "Plus'a geç" diye okuyordu ve seslendirme krediye bağlandıktan sonra bu,
    kredisi biten BİR PLUS ABONESİNE "Plus'a bak" demek olurdu. İki durumu
    ayırmak için istemcinin makine tarafından okunabilir bir ayrıma ihtiyacı
    var; Türkçe metni karşılaştırmak, metni değiştiren ilk kişide kırılırdı.

    `error` alanı olduğu gibi duruyor — mevcut istemciler onu okuyor.

    Faz 3A (14 Kasım 2026): hak retlerinin gövdesine `gate` de eklenir (hak sisteminin kapısı; `gateFromRefusal`
    yalnız ücretsiz sınırı ve Plus retlerinin kodlarını tanır). Karar değişmez: ret yine bugünkü kontrolden gelir,
    `gate` yalnız onu arayüzün diliyle söyler. Tanınmayan kodda yok.
  */
  const gate = gateFromRefusal(code);
  if (gate) extras = { gate, ...extras };
  return NextResponse.json(
    { error: messages[code] ?? "Beklenmeyen bir hata oluştu.", code, ...extras },
    { status },
  );
}
