import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { probeSchema } from "@/lib/admin/schema-probe";
import { ACTION_CODES, CREDIT_PRICE_TABLE } from "@/lib/credits/price-table";
import { WELCOME_CREDITS } from "@/lib/credits/config";

/*
  18 Eylül 2026'da bu dal yayına çıktı ve "göç dosyaları uygulandı mı" sorusu
  DIŞARIDAN cevaplanamadı: sayfa açılıyor, sitemap 200, `/api/health` "ok"
  diyordu — ama `credit_reserve` eski imzada kalmışsa her kredi ayırma isteği
  düşüyor. En pahalı arıza, en sessiz görünen arızaydı.

  Bu projede göç dosyaları elle uygulanıyor, yani bir dosyanın atlanması
  gerçek bir olasılık. Yoklama onu sesli yapıyor.
*/

type Rows = Record<string, unknown>;

function service(options: { rpcError?: { message: string; code?: string }; rows?: Rows; welcome?: unknown } = {}) {
  const rows = options.rows ?? {};
  // Merkezi Kredi (3 Aralık 2026): welcome_credit_amount() argümansız, salt okunur; sağlıklı canlıda kodla aynı.
  const welcome = "welcome" in options ? options.welcome : WELCOME_CREDITS;
  return {
    rpc: vi.fn(async (name: string) =>
      name === "welcome_credit_amount" ? { data: welcome, error: null } : { error: options.rpcError ?? null },
    ),
    from: (table: string) => ({
      select: () => ({
        // credit_rules eylem koduna göre de verilebilir: { credit_rules: { AI_CHAT_STANDARD: {...} } }
        eq: (_column: string, value: string) => ({
          maybeSingle: () => {
            const row = rows[table] as Rows | undefined;
            const byCode = row && value in row ? (row[value] as Rows) : undefined;
            return Promise.resolve({ data: byCode ?? row ?? null });
          },
        }),
        // 29 Ekim 2026: credit_rules tek sorguyla bütün satırlar (probeCreditRules); öteki tablolarda
        // yalnız "var mı" sorusu.
        limit: () =>
          Promise.resolve(
            table === "credit_rules" && table in rows
              ? {
                  data: Object.entries(rows.credit_rules as Rows).map(([action_code, rule]) => ({
                    action_code,
                    active: true,
                    ...(rule as Rows),
                  })),
                  error: null,
                }
              : table in rows
                ? { data: [], error: null }
                : { error: { message: "missing" } },
          ),
      }),
    }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

// Kredi sistemi v2 (8 Ekim 2026) ve v3 (24 Ekim 2026): fiyatlar price-table'dan. 29 Ekim 2026: bütün eylem
// kodları tek tek sorulduğu için sağlıklı canlı tablo fiyat tablosundan türetilir.
const liveRules: Rows = Object.fromEntries(
  ACTION_CODES.map((code) => [code, { credit_cost: CREDIT_PRICE_TABLE[code].credits }]),
);

const healthyRows: Rows = {
  credit_rules: liveRules,
  // Merkezi Kredi (3 Aralık 2026): iki havuzlu cüzdan sütunları.
  credit_wallets: {},
  model_upgrade_grants: {},
  document_page_grants: {},
  referral_tiers: { multiplier: 10 },
  document_teacher_analyses: {},
  lesson_generation_failures: {},
  admin_free_preview: {},
  exam_prep_prefetch: {},
  exam_prep_podcasts: {},
  exam_prep_review_items: {},
  exam_prep_misconceptions: {},
  free_usage: {},
  explain_attempts: {},
  prep_videos: {},
  generation_jobs: {},
  // 7 Kasım 2026 (uyum paketi): onay kanıtı sütunu ve çerez tercihi kaydı.
  consent_records: {},
  cookie_consent_events: {},
  // 7 Kasım 2026 (e-posta ağı).
  email_preferences: {},
  email_campaigns: {},
  referral_gift_days: {},
  // 19 Kasım 2026 (Faz 4): kavrama politikası sütunu ve "Farklı anlat" önbelleği.
  exam_prep_topic_mastery: {},
  exam_prep_step_reexplains: {},
  // 21 Kasım 2026 (Faz 11): öğretmen notları ve konuşma-hazırlık bağı.
  tutor_memory_notes: {},
  tutor_conversation_preps: {},
  // 11 Aralık 2026 (L-2): mağaza denemesi kaydı.
  store_trials: {},
};

const healthy = () => service({ rows: healthyRows });

const find = (checks: Awaited<ReturnType<typeof probeSchema>>, part: string) =>
  checks.find((check) => check.name.includes(part))!;

/*
  Merkezi Kredi (3 Aralık 2026, göç 20261203120000): kod yalnız yeni fonksiyonları çağırır. Fonksiyonlar BOŞ
  kullanıcıyla sorulur: ilk satırda `invalid_credit_request` ile çıkarlar, hiçbir satıra dokunmazlar.
*/
describe("merkezi kredi yoklaması", () => {
  it("ayırma ve iade fonksiyonlarını boş kullanıcıyla soruyor", async () => {
    const sb = healthy();
    await probeSchema(sb);
    expect(sb.rpc).toHaveBeenCalledWith("credit_reserve_amount", {
      p_user_id: null,
      p_action_code: "__schema_probe__",
      p_amount: 0,
      p_idempotency_key: "__schema_probe__",
      p_metadata: {},
    });
    expect(sb.rpc).toHaveBeenCalledWith("refund_user_credits", {
      p_user_id: null,
      p_original_idempotency_key: "__schema_probe__",
      p_reason: "schema_probe",
    });
  });

  it("PGRST202 eksik fonksiyon demek ve kritik", async () => {
    const checks = await probeSchema(
      service({ rpcError: { message: "Could not find the function public.credit_reserve_amount" }, rows: healthyRows }),
    );
    const reserve = find(checks, "ayırma ve iade");
    expect(reserve).toMatchObject({ ok: false, critical: true });
    expect(reserve.detail).toMatch(/HER kredi ayırma isteği düşüyor/);
  });

  it("iş hatası (invalid_credit_request) fonksiyonun varlığını kanıtlıyor", async () => {
    const checks = await probeSchema(service({ rpcError: { message: "invalid_credit_request" }, rows: healthyRows }));
    expect(find(checks, "ayırma ve iade").ok).toBe(true);
  });

  it("cüzdan havuz sütunları yoksa kritik; hoş geldin tutarı farklıysa uyarı", async () => {
    const sb = healthy();
    const from = sb.from;
    sb.from = (table: string) =>
      table === "credit_wallets"
        ? { select: () => ({ limit: () => Promise.resolve({ error: { code: "42703", message: "column does not exist" } }) }) }
        : from(table);
    expect(find(await probeSchema(sb), "cüzdan havuzları")).toMatchObject({ ok: false, critical: true });
    const welcome = find(await probeSchema(service({ rows: healthyRows, welcome: 50 })), "cüzdan havuzları");
    expect(welcome).toMatchObject({ ok: false, critical: false });
    expect(welcome.detail).toContain(`kodda ${WELCOME_CREDITS}`);
  });
});

describe("diğer göç dosyaları", () => {
  it("hepsi yerindeyse hiçbir satır kırmızı değil", async () => {
    const checks = await probeSchema(healthy());
    expect(checks.every((check) => check.ok)).toBe(true);
    // Merkezi Kredi (3 Aralık 2026): eski kredi satırları (credit_reserve, sayaçlı ayırma, kredi v2/v3, ses ve deneme
    // kuralı, tek ders, plus_only_action) kalktı; ayırma/iade, cüzdan havuzları ve kural aynası (2 satır) geldi.
    // L-2 (11 Aralık 2026): "Mağaza denemesi" satırı (satış anahtarı kapalıyken kritik değil).
    expect(checks).toHaveLength(26);
    expect(find(checks, "Mağaza denemesi")).toMatchObject({ ok: true, critical: false });
    expect(find(checks, "Faz 4 kavrama politikası")).toMatchObject({ ok: true, critical: false });
    expect(find(checks, "sohbet geçmişi bağı")).toMatchObject({ ok: true, critical: false });
    expect(find(checks, "Kurucu rolü")).toMatchObject({ ok: true, critical: false });
    expect(find(checks, "ayırma ve iade")).toMatchObject({ ok: true, critical: true });
    expect(find(checks, "cüzdan havuzları")).toMatchObject({ ok: true, critical: false });
    expect(find(checks, "Kredi kuralı aynası")).toMatchObject({ ok: true, critical: false });
    expect(find(checks, "Koddan eklenmiş kural")).toMatchObject({ ok: true, critical: false });
    expect(checks.some((check) => /plus_only_action|Kredi v3|Kredi sistemi v2|sayaçlı ayırma|tek ders/.test(check.name))).toBe(false);
    expect(find(checks, "Anlatım geçmişi")).toMatchObject({ ok: true, critical: false });
    expect(find(checks, "Video görsel stilleri").detail).toContain("salt okumayla doğrulanamaz");
    // 20 Ekim 2026: sonuca göre yol fonksiyonu da soruluyor.
    expect(find(checks, "Sonuca göre yol").ok).toBe(true);
    // 20 Ekim 2026: podcast önbelleğinin dinleme kontrolü sütunu; eksikse kritik değil.
    expect(find(checks, "Dinleme kontrolü önbelleği").ok).toBe(true);
    expect(find(checks, "Aralıklı tekrar").ok).toBe(true);
    expect(find(checks, "Yanılgı çözümü").ok).toBe(true);
    expect(find(checks, "Öğretmen analizi").ok).toBe(true);
    expect(find(checks, "Üretim işleri")).toMatchObject({ ok: true, critical: false });
    expect(find(checks, "Üretim işleri").detail).toContain("20261026120000");
  });

  it("Faz 11 tabloları yoksa uyarı satırı kırmızı ama kritik değil; eksik tablo adıyla yazılır", async () => {
    const rows = { ...healthyRows };
    delete rows.tutor_conversation_preps;
    const checks = await probeSchema(service({ rows }));
    const row = find(checks, "sohbet geçmişi bağı");
    expect(row).toMatchObject({ ok: false, critical: false });
    expect(row.detail).toContain("tutor_conversation_preps");
    expect(row.detail).not.toContain("tutor_memory_notes,");
    expect(checks.filter((check) => check.critical).every((check) => check.ok)).toBe(true);
  });

  it("üretim işi tablosu yoksa kırmızı ama kritik değil", async () => {
    const rows = { ...healthyRows };
    delete rows.generation_jobs;
    const checks = await probeSchema(service({ rows }));
    expect(find(checks, "Üretim işleri")).toMatchObject({ ok: false, critical: false });
    expect(checks.filter((check) => check.critical && !check.ok)).toEqual([]);
  });

  /* 8 Ekim 2026 denetimi: 102 göçten ikisi canlıda hiç uygulanmamıştı ve sistem sayfası ikisini de sormuyordu. */
  it("ders hatası tablosu ve iade fonksiyonu soruluyor", async () => {
    const checks = await probeSchema(
      service({ rpcError: { message: "Could not find the function public.apply_payment_refund" }, rows: { credit_rules: liveRules } }),
    );
    expect(find(checks, "Ders hatası kaydı").ok).toBe(false);
    expect(find(checks, "İade fonksiyonu").ok).toBe(false);
  });

  /* 20 Ekim 2026: resolved_at yoksa kod hepsini açık sayar (yanlışlıkla "Hazırsın" yok);
     eksik göç sistem sayfasında görünür ama kritik değil. */
  it("yanılgı çözümü sütunu yoksa kritik olmayan uyarı", async () => {
    const checks = await probeSchema(service({ rows: { credit_rules: liveRules } }));
    const resolution = find(checks, "Yanılgı çözümü");
    expect(resolution).toMatchObject({ ok: false, critical: false });
    expect(resolution.detail).toContain("20261020170000");
    expect(resolution.detail).toContain("hepsi açık");
  });

  it("eksik tabloyu ve eski çarpanı yakalıyor", async () => {
    const checks = await probeSchema(
      service({ rows: { credit_rules: { credit_cost: 4 }, referral_tiers: { multiplier: 400 } } }),
    );
    expect(find(checks, "Fotoğraf sayfası sayacı").ok).toBe(false);
    expect(find(checks, "Zor soru tavanı").ok).toBe(false);
    // Günü gelen tekrar tablosu yoksa kırmızı ama kritik değil (göç koddan önce uygulanır).
    expect(find(checks, "Aralıklı tekrar")).toMatchObject({ ok: false, critical: false });
    expect(find(checks, "Davet çarpanı").ok).toBe(false);
  });

  /* 20 Ekim 2026: dinleme kontrolü sütunu yoksa yalnız o satır kırmızı ve kritik değil — kod göçsüz
     çalışıyor, önbellekteki podcast kontrolsüz açılıyor. */
  it("dinleme kontrolü sütunu yoksa kritik olmayan kırmızı satır", async () => {
    const sb = healthy();
    const from = sb.from;
    sb.from = (table: string) =>
      table === "exam_prep_podcasts"
        ? { select: () => ({ limit: () => Promise.resolve({ error: { code: "42703", message: "column does not exist" } }) }) }
        : from(table);
    const check = find(await probeSchema(sb), "Dinleme kontrolü önbelleği");
    expect(check).toMatchObject({ ok: false, critical: false });
    expect(check.detail).toContain("20261020150000");
  });

  /* Merkezi Kredi (3 Aralık 2026): credit_rules yalnız yönetim aynası; okunamazsa ya da ayrışırsa uyarı, işler düşmez. */
  it("kural aynası okunamazsa ya da ayrışırsa uyarı; kritik değil", async () => {
    const unreadable = find(await probeSchema(service({ rows: {} })), "Kredi kuralı aynası");
    expect(unreadable).toMatchObject({ ok: false, critical: false });
    expect(unreadable.detail).toContain("okunamadı");
    const drift = find(
      await probeSchema(service({ rows: { ...healthyRows, credit_rules: { ...liveRules, STUDY_PLAN_GENERATE: { credit_cost: 99 } } } })),
      "Kredi kuralı aynası",
    );
    expect(drift).toMatchObject({ ok: false, critical: false });
    expect(drift.detail).toContain(`STUDY_PLAN_GENERATE: aynada 99, kod ${CREDIT_PRICE_TABLE.STUDY_PLAN_GENERATE.credits}`);
  });
});

describe("sağlık ucu", () => {
  const route = readFileSync("src/app/api/health/route.ts", "utf8");

  it("şema durumunu bildiriyor", () => {
    expect(route).toContain("schemaMatchesCode()");
    expect(route).toContain("schemaOk,");
  });

  /* Kritik bir eksik varsa uç "ok" dememeli — dün tam olarak bu yüzden
     yanlış güven verdi. */
  it("kritik eksikte ok demiyor", () => {
    expect(route).toContain("ok: !issue && schemaOk !== false");
  });

  /* Herkese açık bir uçta hangi tablonun eksik olduğunu söylemek gereksiz
     bilgi; "uyuşuyor / uyuşmuyor" sorunun tamamını cevaplıyor. */
  it("ayrıntı sızdırmıyor", () => {
    expect(route).not.toContain("probeSchema");
    expect(route).not.toContain("detail");
  });

  /* Herkese açık uçta her istekte altı sorgu atmak, ölçmek istediğimiz şeyi
     kendimiz bozmak olurdu. */
  it("sonucu kısa süre tutuyor", () => {
    const probe = readFileSync("src/lib/admin/schema-probe.ts", "utf8");
    expect(probe).toContain("CACHE_MS");
    expect(probe).toMatch(/Date\.now\(\) - cached\.at < CACHE_MS/);
  });

  /* Bir durum ekranının en kötü hâli yanlış bilgi vermesidir: service
     anahtarı yoksa "bozuk" değil "bilmiyorum" diyoruz. */
  it("ulaşamadığında yanlış alarm vermiyor", () => {
    const probe = readFileSync("src/lib/admin/schema-probe.ts", "utf8");
    expect(probe).toMatch(/return null;/);
  });
});

describe("yönetim paneli", () => {
  const page = readFileSync("src/app/admin/sistem/page.tsx", "utf8");

  it("şema tablosunu gösteriyor", () => {
    expect(page).toContain("probeSchema(service)");
    expect(page).toContain("Canlı şema");
  });

  it("kritik eksikte uyarı çıkarıyor", () => {
    expect(page).toContain("schemaCritical");
    expect(page).toMatch(/Şema koddan geride/);
  });
});

describe("kapı betiği aynı yoklamayı kullanıyor", () => {
  /* İki yerde iki farklı yoklama olsaydı biri er geç diğerinden ayrışır ve
     hangisine güvenileceği belirsizleşirdi. */
  it("betik de var olmayan eylem kodunu soruyor", () => {
    const script = readFileSync("scripts/acilis-kapisi.mjs", "utf8");
    expect(script).toContain('p_action_code: "__schema_probe__"');
  });
});
