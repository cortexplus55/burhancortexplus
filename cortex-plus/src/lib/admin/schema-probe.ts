import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/server";
import { ACTION_CODES, CODE_SEEDED_RULE_NOTE, CREDIT_PRICE_TABLE } from "@/lib/credits/price-table";
import { STORE_TRIAL_DAYS, WELCOME_CREDITS, storeTrialCredits } from "@/lib/credits/config";
import { storeBillingSwitchOn } from "@/lib/billing/store-billing-config";

/**
 * Canlı şema koddaki beklentiyle uyuşuyor mu.
 *
 * Neden var: 18 Eylül 2026'da bu dal yayına çıktı ve "göç dosyaları
 * uygulandı mı" sorusu DIŞARIDAN cevaplanamadı. Sayfa açılıyor, sitemap 200,
 * `/api/health` "ok" diyor — ama `credit_reserve` eski imzada kalmışsa her
 * kredi ayırma isteği düşüyor. Yani en pahalı arıza, en sessiz görünen arıza.
 *
 * Bu projede göç dosyaları elle uygulanıyor (`docs/delivery/deploy-checklist.md`:
 * repo geçmişi ile uzak veritabanının geçmişi ayrışmış). Elle uygulamanın
 * riski bir dosyanın atlandığının fark edilmemesi; burası o farkı görünür
 * kılıyor.
 */

export type SchemaCheck = {
  name: string;
  ok: boolean;
  detail: string;
  /** Eksikse ürünün bir parçası hiç çalışmıyor. */
  critical: boolean;
};

/**
 * Merkezi Kredi (3 Aralık 2026, göç 20261203120000): iki havuzlu cüzdan ve atomik fonksiyonlar yerinde mi.
 *
 * Fonksiyonlar BOŞ kullanıcıyla sorulur: ilk satırda `invalid_credit_request` ile çıkarlar, hiçbir satıra
 * dokunmazlar. Yalnız PostgREST işlevi bulamazsa (`PGRST202`) eksik — aradığımız fark bu. Cüzdan sütunları salt
 * okumayla sorulur (sütun yoksa 42703 / PGRST204).
 */
function functionMissing(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === "PGRST202" || /could not find the function|PGRST202/i.test(error.message ?? ""));
}

async function probeCreditReserve(service: SupabaseClient): Promise<SchemaCheck> {
  const [reserve, refund] = await Promise.all([
    service.rpc("credit_reserve_amount", {
      p_user_id: null,
      p_action_code: "__schema_probe__",
      p_amount: 0,
      p_idempotency_key: "__schema_probe__",
      p_metadata: {},
    }),
    service.rpc("refund_user_credits", {
      p_user_id: null,
      p_original_idempotency_key: "__schema_probe__",
      p_reason: "schema_probe",
    }),
  ]);
  const missing = [
    functionMissing(reserve.error as { code?: string; message?: string } | null) ? "credit_reserve_amount" : null,
    functionMissing(refund.error as { code?: string; message?: string } | null) ? "refund_user_credits" : null,
  ].filter(Boolean);
  return {
    name: "Merkezi kredi: ayırma ve iade",
    ok: missing.length === 0,
    critical: true,
    detail: missing.length
      ? `${missing.join(", ")} yok — 20261203120000 uygulanmamış. HER kredi ayırma isteği düşüyor.`
      : "credit_reserve_amount ve refund_user_credits yerinde.",
  };
}

async function probeCreditWallet(service: SupabaseClient): Promise<SchemaCheck> {
  const [wallet, welcome] = await Promise.all([
    service.from("credit_wallets").select("period_credits, period_expires_at, bonus_topup_credits").limit(1),
    service.rpc("welcome_credit_amount"),
  ]);
  const code = (wallet.error as { code?: string } | null)?.code;
  const columnsMissing = Boolean(wallet.error) && (code === "42703" || code === "PGRST204" || !code);
  const welcomeValue = welcome.error ? null : Number(welcome.data);
  const welcomeOk = welcomeValue === WELCOME_CREDITS;
  return {
    name: "Merkezi kredi: cüzdan havuzları",
    ok: !columnsMissing && welcomeOk,
    critical: columnsMissing,
    detail: columnsMissing
      ? `credit_wallets havuz sütunları okunamadı (${wallet.error?.message ?? "hata"}) — 20261203120000 uygulanmamış.`
      : welcomeOk
        ? `Paket Kredisi ve Ek Kredi havuzları yerinde; hoş geldin hediyesi ${WELCOME_CREDITS} Kredi.`
        : `Hoş geldin hediyesi SQL'de ${welcomeValue ?? "okunamadı"}, kodda ${WELCOME_CREDITS} (welcome_credit_amount).`,
  };
}

/**
 * İade fonksiyonu yerinde mi. Boş argümanla sorulur: fonksiyon ilk satırda
 * `missing_args` döner, hiçbir satıra dokunmaz. Yoksa PostgREST bulamaz.
 */
async function probeRefundFunction(service: SupabaseClient): Promise<boolean> {
  const { error } = await service.rpc("apply_payment_refund", {
    p_payment_id: null,
    p_refund_kurus: null,
    p_provider_ref: null,
    p_source: "schema_probe",
  });
  return !(error && /could not find the function|PGRST202/i.test(error.message));
}

/**
 * Sonuca göre yol fonksiyonu yerinde mi (20 Ekim 2026). Boş argümanla sorulur: güncelleme hiçbir
 * satırı tutmaz, ekleme zorunlu alanda düşer ve işlem geri alınır. Yoksa PostgREST bulamaz.
 */
async function probePathInsert(service: SupabaseClient): Promise<boolean> {
  const { error } = await service.rpc("exam_path_insert_after", {
    p_prep_id: null,
    p_after_sort: null,
    p_kind: null,
    p_title: null,
    p_day_index: null,
    p_session_meta: null,
  });
  return !(error && /could not find the function|PGRST202/i.test(error.message));
}

/**
 * Podcast önbelleğinin dinleme kontrolü sütunu (20 Ekim 2026). Yalnız sütun yoksa kırmızı: kod
 * göçsüz de çalışır, önbellekteki podcast o zaman kontrolsüz (puansız) açılır.
 */
async function probeListeningCheckColumn(service: SupabaseClient): Promise<boolean> {
  const { error } = await service.from("exam_prep_podcasts").select("listening_check").limit(1);
  const code = (error as { code?: string } | null)?.code;
  return !(code === "42703" || code === "PGRST204");
}

async function hasTable(
  service: SupabaseClient,
  table: string,
): Promise<boolean> {
  const { error } = await service.from(table).select("user_id").limit(1);
  return !error;
}

type CreditRuleRow = {
  action_code?: unknown;
  credit_cost?: unknown;
  active?: unknown;
  description?: unknown;
};

/**
 * Kredi kuralı satırları. Merkezi Kredi (3 Aralık 2026): tutar koddan gelir (`config.ts`, tek kaynak) ve
 * `credit_reserve_amount`'a verilir; `credit_rules` yalnız yönetim görünümünün aynasıdır. Eksik ya da ayrışan satır
 * işleri düşürmez — uyarı. Okuma hatası da uyarı (kritik değil).
 */
export async function probeCreditRules(service: SupabaseClient): Promise<SchemaCheck[]> {
  const name = "Kredi kuralı aynası (credit_rules)";
  const { data, error } = await service
    .from("credit_rules")
    .select("action_code, credit_cost, active, description")
    .limit(ACTION_CODES.length * 4);
  if (error || !Array.isArray(data)) {
    return [
      {
        name,
        ok: false,
        critical: false,
        detail: `credit_rules okunamadı: ${error?.message ?? "boş cevap"}. İşler etkilenmez (tutar koddan); yönetim tablosu boş kalır.`,
      },
    ];
  }

  const rows = new Map<string, CreditRuleRow>();
  for (const row of data as CreditRuleRow[]) {
    if (typeof row?.action_code === "string") rows.set(row.action_code, row);
  }
  const live = (code: string) => {
    const row = rows.get(code);
    return row && row.active !== false ? row : undefined;
  };
  const drift = ACTION_CODES.filter((code) => {
    const row = live(code);
    return row !== undefined && Number(row.credit_cost) !== CREDIT_PRICE_TABLE[code].credits;
  });
  const seeded = ACTION_CODES.filter((code) => {
    const description = rows.get(code)?.description;
    return typeof description === "string" && description.startsWith(CODE_SEEDED_RULE_NOTE);
  });

  return [
    {
      name,
      ok: drift.length === 0,
      critical: false,
      detail:
        drift.length === 0
          ? "Ayrışma yok: aynadaki bedeller config.ts ile aynı."
          : `${drift
              .map((code) => `${code}: aynada ${String(live(code)?.credit_cost)}, kod ${CREDIT_PRICE_TABLE[code].credits}`)
              .join("; ")} — işler kodun tutarıyla çalışır; ayna yalnız yönetim görünümü için.`,
    },
    {
      name: "Koddan eklenmiş kural",
      ok: seeded.length === 0,
      critical: false,
      detail: seeded.length === 0 ? "Koddan eklenmiş satır yok." : `${seeded.join(", ")} — eski sürümün koddan eklediği satır.`,
    },
  ];
}

export async function probeSchema(
  service: SupabaseClient,
): Promise<SchemaCheck[]> {
  const teacherAnalysis = service
    .from("document_teacher_analyses")
    .select("document_id")
    .limit(1);
  const [reserve, upgrade, pages, referral, analysisTable, failures, refundFn, preview, prefetch, pathInsert, listeningCheck, reviewItems, wallet] = await Promise.all([
    probeCreditReserve(service),
    hasTable(service, "model_upgrade_grants"),
    hasTable(service, "document_page_grants"),
    service
      .from("referral_tiers")
      .select("multiplier")
      .eq("status", "subscribed")
      .maybeSingle(),
    teacherAnalysis,
    hasTable(service, "lesson_generation_failures"),
    probeRefundFunction(service),
    hasTable(service, "admin_free_preview"),
    hasTable(service, "exam_prep_prefetch"),
    probePathInsert(service),
    probeListeningCheckColumn(service),
    hasTable(service, "exam_prep_review_items"),
    probeCreditWallet(service),
  ]);
  // Yanılgı çözümü (20 Ekim 2026): sütun yoksa sayımlar eski davranışta, hepsi açık sayılır.
  const misconceptionResolution = await service
    .from("exam_prep_misconceptions")
    .select("resolved_at")
    .limit(1);
  const [explainAttempts, prepVideos, generationJobs, creditRules, founderRole, consentEvidence, cookieConsents, emailNetwork, referralDays] = await Promise.all([
    hasTable(service, "explain_attempts"),
    hasTable(service, "prep_videos"),
    hasTable(service, "generation_jobs"),
    probeCreditRules(service),
    // 6 Kasım 2026: iki kademeli yönetim. Var olmayan kullanıcıyla sorulur; hiçbir satıra dokunmaz.
    service.rpc("is_founder", { uid: "00000000-0000-0000-0000-000000000000" }),
    // 7 Kasım 2026: uyum paketi (onay kanıtı ve çerez tercihi kaydı). Salt okuma.
    service.from("consent_records").select("evidence").limit(1),
    hasTable(service, "cookie_consent_events"),
    // 7 Kasım 2026: e-posta ağı (tercihler, gönderimler) ve davet hediyesinin günlük sayacı. Salt okuma.
    Promise.all([
      service.from("email_preferences").select("user_id").limit(1),
      service.from("email_campaigns").select("id").limit(1),
      service.rpc("email_audience_count", { p_kind: "service", p_plan: "all", p_signup_days: null, p_exam_days: null }),
    ]),
    service.from("referral_gift_days").select("day").limit(1),
  ]);
  // Faz 4 (19 Kasım 2026): kavrama politikası sütunu ve "Farklı anlat" önbelleği. Salt okuma.
  // Faz 11 (21 Kasım 2026, teacher.v2): öğretmen notları ve konuşma-hazırlık bağı. Salt okuma. Kod tablosuz da çalışır
  // (not yazılmaz, geçmiş gruplanmaz), bu yüzden kritik değil.
  // Mağaza denemesi (L-2, 11 Aralık 2026): tablo ve işlev. İşlev boş girdiyle sorulur ("invalid_request"; hiçbir şey
  // yazmaz). Mağaza satışı anahtarı açıkken eksikse kritik: deneme bildirimi işlenemez.
  const [masteryPolicy, reexplainCache, tutorNotes, conversationPreps, storeTrialTable, storeTrialFn] = await Promise.all([
    service.from("exam_prep_topic_mastery").select("policy").limit(1),
    hasTable(service, "exam_prep_step_reexplains"),
    hasTable(service, "tutor_memory_notes"),
    hasTable(service, "tutor_conversation_preps"),
    hasTable(service, "store_trials"),
    service.rpc("start_store_trial", {
      p_user_id: null,
      p_order_id: "",
      p_original_transaction_id: null,
      p_plan_slug: "",
      p_ends_at: null,
      p_credits: 0,
      p_days: 0,
    }),
  ]);
  const storeTrialReady = storeTrialTable && !storeTrialFn.error;
  const faz4Schema = !masteryPolicy.error && reexplainCache;
  const missingFaz11 = [
    tutorNotes ? null : "tutor_memory_notes",
    conversationPreps ? null : "tutor_conversation_preps",
  ].filter(Boolean);
  const emailNetworkOk = emailNetwork.every((result) => !result.error);

  const referralMultiplier = referral.data?.multiplier as number | undefined;

  return [
    reserve,
    wallet,
    // Kredi kuralı aynası (yalnız yönetim görünümü; ayrışma uyarı).
    ...creditRules,
    {
      name: "Ders hatası kaydı",
      ok: failures,
      critical: false,
      detail: failures
        ? "lesson_generation_failures yerinde"
        : "Tablo yok — Ders hataları sayfası boş kalır (20260928010000).",
    },
    {
      name: "İade fonksiyonu",
      ok: refundFn,
      critical: false,
      detail: refundFn
        ? "apply_payment_refund yerinde (kilitli, tek işlemde iade)"
        : "Yok — iade kod yolundan yürür, eşzamanlılık koruması zayıf (20260928030000).",
    },
    {
      name: "Ücretsiz önizleme ve önceden hazırlama",
      ok: preview && prefetch,
      critical: false,
      detail: preview && prefetch
        ? "admin_free_preview ve exam_prep_prefetch yerinde"
        : "Tablo eksik (20261008100000 / 20261003100000).",
    },
    {
      name: "Sonuca göre yol",
      ok: pathInsert,
      critical: false,
      detail: pathInsert
        ? "exam_path_insert_after yerinde: düşük sonuçta konunun odaklı pratiği araya girer"
        : "Fonksiyon yok — düşük sonuçta odaklı pratik eklenmez (20261020120000).",
    },
    {
      name: "Dinleme kontrolü önbelleği",
      ok: listeningCheck,
      critical: false,
      detail: listeningCheck
        ? "exam_prep_podcasts.listening_check yerinde: önbellekten gelen podcast de kontrollü açılır"
        : "Sütun yok — önbellekteki podcast dinleme kontrolsüz (puansız) açılır (20261020150000).",
    },
    {
      name: "Aralıklı tekrar kaydı",
      ok: reviewItems,
      critical: false,
      detail: reviewItems
        ? "exam_prep_review_items yerinde: kaçırılan soru 1-3-7-14 gün sonra yeniden sorulur"
        : "Tablo yok — tekrar yazılmıyor, \"Bugün N tekrar\" görünmüyor, hesap silme bu adımda düşer (20261020160000).",
    },
    {
      name: "Yanılgı çözümü",
      ok: !misconceptionResolution.error,
      critical: false,
      detail: misconceptionResolution.error
        ? "20261020170000 uygulanmamış: açık yanılgılar sayımı eski davranışta (hepsi açık)."
        : "resolved_at yerinde: iki ayrı günde doğru cevaplanan konunun yanılgısı kapanır",
    },
    {
      name: "Zor soru tavanı sayacı",
      ok: upgrade,
      critical: false,
      detail: upgrade
        ? "model_upgrade_grants yerinde"
        : "Tablo yok — yükseltme tavanı kapalıya düşüyor (20260918110000).",
    },
    {
      name: "Fotoğraf sayfası sayacı",
      ok: pages,
      critical: false,
      detail: pages
        ? "document_page_grants yerinde"
        : "Tablo yok — fotoğraf ve taranmış PDF reddediliyor (20260918120000).",
    },
    {
      name: "Davet çarpanı",
      ok: typeof referralMultiplier === "number" && referralMultiplier < 400,
      critical: false,
      detail:
        typeof referralMultiplier === "number"
          ? `${referralMultiplier} kat`
          : "Okunamadı (20260918130000).",
    },
    {
      name: "Öğretmen analizi kaydı",
      ok: !analysisTable.error,
      critical: false,
      detail: analysisTable.error
        ? "document_teacher_analyses yok — yeni yükleme analiz satırı yazamıyor (20260924200000)."
        : "document_teacher_analyses yerinde. Hazır satır yüklemede bir kez yazılır.",
    },
    {
      name: "Anlatım geçmişi",
      ok: explainAttempts,
      critical: false,
      detail: explainAttempts
        ? "explain_attempts yerinde (20261025120000)."
        : "Tablo yok — anlatım geçmişi sessizce boş kalır (20261025120000).",
    },
    {
      name: "Video görsel stilleri",
      ok: prepVideos,
      critical: false,
      detail: prepVideos
        ? "prep_videos okunuyor. video_visual_styles (20261025121000) kısıtı salt okumayla doğrulanamaz."
        : "Tablo yok — video ders kaydı yazılamaz (20261017150000 / 20261025121000).",
    },
    {
      name: "Üretim işleri",
      ok: generationJobs,
      critical: false,
      detail: generationJobs
        ? "generation_jobs yerinde (20261026120000). Kısa sonuç yazılmaz; kira düşünce iş sürer."
        : "Tablo yok — deneme eşzamanlı dolar, kısa kâğıt yine yazılmaz (20261026120000).",
    },
    {
      name: "Kurucu rolü (is_founder)",
      ok: !founderRole.error,
      critical: false,
      detail: founderRole.error
        ? "is_founder yok — kimse kurucu sayılmıyor; fiyat, kredi kuralı, harcama tavanı, kur, özellik anahtarı ve yönetici ekleme kapalı (20261106150000)."
        : "is_founder yerinde (20261106150000); yöneticiler «Yöneticiler ve Yetkiler» sayfasında.",
    },
    {
      name: "Onay kanıtı (consent_records.evidence)",
      ok: !consentEvidence.error,
      critical: false,
      detail: consentEvidence.error
        ? "Sütun yok — onaylar kanıtsız yazılır: metnin açılıp sonuna kadar okunduğu saklanmaz (20261107120000)."
        : "Sütun yerinde (20261107120000): her onay, metnin sürümü ve okuma anlarıyla birlikte saklanır.",
    },
    {
      name: "Çerez tercihi kaydı",
      ok: cookieConsents,
      critical: false,
      detail: cookieConsents
        ? "cookie_consent_events yerinde (20261107120000); giriş yapan öğrencinin tercihi başka cihazda yeniden sorulmaz."
        : "Tablo yok — tercih yalnız tarayıcıda kalır, kanıt kaydı yazılmaz ve her cihazda yeniden sorulur (20261107120000).",
    },
    {
      name: "E-posta ağı (tercihler ve gönderimler)",
      ok: emailNetworkOk,
      critical: false,
      detail: emailNetworkOk
        ? "email_preferences, email_campaigns ve hedef kitle işlevleri yerinde (20261107150000): kampanya izni saklanır, yönetimden gönderim ve davet e-postası çalışır."
        : "Eksik — akşam hatırlatması eski yolda kalır, yönetimden gönderim ve davet e-postası çalışmaz (20261107150000).",
    },
    {
      name: "Davet hediyesi günlük tavanı",
      ok: !referralDays.error,
      critical: false,
      detail: referralDays.error
        ? "referral_gift_days yok — davet hediyesinde günlük tavan ve kapatma anahtarı çalışmaz (20261107150000)."
        : "referral_gift_days yerinde (20261107150000): günlük tavan ve kapatma anahtarı çalışıyor.",
    },
    {
      name: "Faz 4 kavrama politikası ve Farklı anlat önbelleği",
      ok: faz4Schema,
      critical: false,
      detail: faz4Schema
        ? "exam_prep_topic_mastery.policy ve exam_prep_step_reexplains yerinde (20261119120100)."
        : "20261119120100 uygulanmamış — rozetler eski hesapla gösterilir, Farklı anlat önbelleği yazılamaz.",
    },
    {
      name: "Öğretmen notları ve sohbet geçmişi bağı (Faz 11)",
      ok: missingFaz11.length === 0,
      critical: false,
      detail: missingFaz11.length === 0
        ? "tutor_memory_notes ve tutor_conversation_preps yerinde (20261121150000): öğretmen notları yazılır, sohbet geçmişi hazırlığa göre gruplanır."
        : `Eksik: ${missingFaz11.join(", ")} (20261121150000 uygulanmamış) — öğretmen notları yazılmaz, sohbet geçmişi düz liste kalır.`,
    },
    {
      name: "Mağaza denemesi",
      ok: storeTrialReady,
      critical: storeBillingSwitchOn(),
      detail: storeTrialReady
        ? `store_trials ve start_store_trial yerinde (20261211140000): Plus aylık ${STORE_TRIAL_DAYS} gün ücretsiz denemeyle başlar, ödeme satırı açılmaz, hesaba bir kez ${storeTrialCredits()} Paket Kredisi.`
        : "20261211140000 uygulanmamış — mağaza deneme bildirimi işlenemez (uç 500 döner, RevenueCat yeniden gönderir). Mağaza satışı açılmadan önce uygulanmalı.",
    },
  ];
}

/*
  `/api/health` herkese açık ve kimlik istemiyor. Her istekte veritabanına
  altı sorgu atmak, ölçmek istediğimiz şeyi kendimiz bozmak olurdu; sonuç
  kısa süre tutuluyor.

  Sunucusuz ortamda her örneğin kendi belleği var, yani bu bir paylaşımlı
  önbellek değil — örnek başına yükü sınırlıyor, yeter olan da bu.
*/
const CACHE_MS = 60_000;
let cached: { at: number; ok: boolean } | null = null;

/**
 * Tek satırlık cevap: şema koddaki beklentiyle uyuşuyor mu.
 *
 * Ayrıntı DÖNMÜYOR. Herkese açık uçta hangi tablonun eksik olduğunu söylemek
 * gereksiz bilgi verir; "uyuşuyor / uyuşmuyor" sorunun tamamını cevaplıyor,
 * gerisi `/admin/sistem`'de.
 */
let schemaGapsLogged = false;

/** Örnek başına bir kez: eksik göç adları. Sayfayı bekletmez; anahtar yoksa susar. */
export function logSchemaGaps(): void {
  if (schemaGapsLogged) return;
  schemaGapsLogged = true;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) return;
  const timeout = new Promise<void>((resolve) => {
    setTimeout(resolve, 2500);
  });
  const work = (async () => {
    try {
      const checks = await probeSchema(createServiceClient());
      const missing = checks.filter((check) => !check.ok).map((check) => check.name);
      if (missing.length) console.warn(JSON.stringify({ event: "schema_missing", missing }));
    } catch {
      // Anahtar var ama veritabanı cevap vermedi. Sayfa yine açılır.
    }
  })();
  void Promise.race([work, timeout]);
}

export async function schemaMatchesCode(): Promise<boolean | null> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.ok;

  try {
    const checks = await probeSchema(createServiceClient());
    const ok = checks.filter((c) => c.critical).every((c) => c.ok);
    cached = { at: Date.now(), ok };
    return ok;
  } catch {
    // Service anahtarı yoksa ya da veritabanına ulaşılamıyorsa "bilmiyorum"
    // diyoruz. `false` demek yanlış alarm olurdu; bir durum ekranının en
    // kötü hâli yanlış bilgi vermesidir.
    return null;
  }
}
