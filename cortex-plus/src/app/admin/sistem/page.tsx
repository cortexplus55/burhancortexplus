import { appleConfigProblems } from "@/lib/auth/apple-server";
import { appleSecretExpiry, appleSignInHealth } from "@/lib/auth/apple-secret-expiry";
import { istanbulDay } from "@/lib/istanbul-day";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminBadge, AdminCard, AdminNote, AdminTableFrame } from "@/components/admin/admin-ui";
import { SmtpTestButton } from "@/components/admin/smtp-test-button";
import { DigestSendButton } from "@/components/admin/digest-send-button";
import { requireAdminPage } from "@/lib/auth/admin-guard";
import { createServiceClient } from "@/lib/supabase/server";
import { countPendingApplications } from "@/lib/admin/pending";
import { SERVICE_NOTES, serviceDisplay } from "@/lib/admin/labels";
import { MaintenanceButton } from "@/components/admin/maintenance-button";
import { CodeAware } from "@/components/admin/code-aware";
import { loadContentPoolReport } from "@/lib/admin/content-pool-report";
import { lessonCoverage, POOL_STATE_BADGE, poolRowState } from "@/lib/admin/content-families";
import { probeOpenAi, probeRedis, readStorageSize } from "@/lib/admin/system-probes";
import { speechModelStatus } from "@/lib/admin/speech-model-status";
import { retiredEnvSettings } from "@/lib/ai/model-retirement";
import { speechFallbackModel, speechModel } from "@/lib/ai/speech";
import { readSpeechHealth } from "@/lib/ai/speech-health";
import {
  databaseHealth,
  HEALTH_BADGE,
  megabytes,
  openAiHealth,
  redisHealth,
  storageHealth,
  worstHealth,
  type HealthRow,
} from "@/lib/admin/system-health";
import { formatNumber } from "@/lib/format";
import { bucketLabel, tableLabel } from "@/lib/admin/status-labels";
import { paytrMode } from "@/lib/payments/paytr";
import {
  AUTO_RENEW_SUPPORTED,
  RECURRING_BLOCKERS,
  probePaytrRecurring,
} from "@/lib/payments/paytr-capability";
import { ACCEPTED_OMISSIONS, missingSellerFields } from "@/lib/legal/seller";
import { probeSchema } from "@/lib/admin/schema-probe";
import { generationSlotsInUse } from "@/lib/ai/generation-slots";
import { providerQuotaSeenAt } from "@/lib/ai/provider-quota";
import { DB_CRITICAL_SHARE, DB_WARN_SHARE, formatMegabytes, readDatabaseSize } from "@/lib/admin/ops-gauges";

export const metadata = { title: "Yönetim · Sistem Sağlığı" };

/** Elle bakım (sunucu eylemi bu sayfanın süresiyle çalışır): soğuk vektör adımı en çok 60 sn. */
export const maxDuration = 120;

/**
 * `critical` olanlar eksikse ürünün bir parçası hiç çalışmaz; diğerleri
 * eksikse ürün çalışır ama körsün (ölçüm, hata takibi).
 *
 * `env` bir liste, çünkü aynı ayar farklı adlarla gelebiliyor. 5 Eylül
 * 2026'da bu satırın tek isme bakması yüzünden bir sorun günlerce görünmedi:
 * Upstash 1 Eylül'den beri bağlıydı, panel "kurulu değil" diyordu, kimse de
 * hız sınırının çalışmadığını fark etmedi. Bir durum ekranının en kötü hâli
 * yanlış bilgi vermesidir.
 */
const SERVICES: { name: string; env: string[]; critical: boolean; all?: boolean }[] = [
  { name: "Supabase", env: ["NEXT_PUBLIC_SUPABASE_URL"], critical: true },
  { name: "Supabase hizmet anahtarı", env: ["SUPABASE_SECRET_KEY"], critical: true },
  { name: "OpenAI", env: ["OPENAI_API_KEY"], critical: true },
  { name: "Workspace SMTP", env: ["SMTP_PASS"], critical: true },
  // 5 Kasım 2026: işlem e-postası sağlayıcısı; anahtar tanımlıysa asıl yol Resend, SMTP yedek (mailer.ts).
  { name: "Resend", env: ["RESEND_API_KEY"], critical: false },
  {
    name: "PayTR",
    env: ["PAYTR_MERCHANT_ID", "PAYTR_MERCHANT_KEY", "PAYTR_MERCHANT_SALT"],
    critical: true,
    all: true,
  },
  {
    name: "Upstash Redis",
    // Vercel'in Upstash entegrasyonu KV_* adlarını enjekte ediyor.
    env: ["UPSTASH_REDIS_REST_URL", "KV_REST_API_URL"],
    critical: false,
  },
  { name: "PostHog", env: ["NEXT_PUBLIC_POSTHOG_KEY"], critical: false },
  {
    name: "Sentry",
    env: ["NEXT_PUBLIC_SENTRY_DSN", "SENTRY_DSN"],
    critical: false,
  },
];

export default async function AdminSistemPage() {
  const { role } = await requireAdminPage();
  const service = createServiceClient();
  const pending = await countPendingApplications(service);

  const rows = SERVICES.map((item) => ({
    ...item,
    configured: item.all
      ? item.env.every((name) => Boolean(process.env[name]))
      : item.env.some((name) => Boolean(process.env[name])),
  }));

  const missingCritical = rows.filter((row) => row.critical && !row.configured);
  const mode = paytrMode();
  // Panel açılışını bekletmemek için yoklamanın kendi zaman aşımı var.
  const capability = await probePaytrRecurring();
  const missingSeller = missingSellerFields();
  const schema = await probeSchema(service);
  const slots = await generationSlotsInUse();
  const [database, quotaSeenAt, storage, redis, openAiReach, pool, speechHealth] = await Promise.all([
    readDatabaseSize(service).catch(() => null),
    providerQuotaSeenAt().catch(() => null),
    readStorageSize(service),
    probeRedis(),
    probeOpenAi(),
    loadContentPoolReport(service).catch(() => null),
    readSpeechHealth().catch(() => ({ lastOk: null, missing: null })),
  ]);
  const speech = speechModelStatus({
    model: speechModel(),
    fallback: speechFallbackModel(),
    lastOk: speechHealth.lastOk,
    missing: speechHealth.missing,
    retiredSettings: retiredEnvSettings(),
  });
  const schemaBroken = schema.filter((check) => !check.ok);
  const schemaCritical = schemaBroken.filter((check) => check.critical);

  const infra: { name: string; note: string; health: HealthRow }[] = [
    { name: "Veritabanı", note: "Supabase'in kayıt sınırına ne kadar yakınız.", health: databaseHealth(database) },
    { name: "Dosya deposu", note: "Yüklenen belgeler, fotoğraflar ve ders sesleri.", health: storageHealth(storage) },
    { name: "Redis bağlantısı", note: "Hız Sınırı sayacı ve aynı anda süren üretim yuvaları.", health: redisHealth(redis) },
    {
      name: "OpenAI bağlantısı",
      note: "Bütün dersler, testler, sohbet ve belge okuma buradan.",
      health: openAiHealth({ configured: Boolean(process.env.OPENAI_API_KEY), reach: openAiReach, quotaSeenAt }),
    },
    {
      name: "Ses modeli",
      note: `Sesli oku, podcast, Sınav Radyosu'nun yeni sesi ve sesli öğretmen. Etkin: ${speech.model} · yedek: ${speech.fallback ?? "yok"} · ${speech.shutdownLabel}.`,
      health: speech.health,
    },
    {
      // G-3 (10 Aralık 2026): sırlar yoksa kırmızı; App Store'a göndermeden önce kurulmalı (5.1.1(v)).
      name: "Apple ile giriş",
      note: "Hesap silinirken Apple'daki yetkilendirmenin iptali ve web / Android gizli anahtarının süresi.",
      health: appleSignInHealth({ problems: appleConfigProblems(), expiry: appleSecretExpiry(), todayIso: istanbulDay() }),
    },
  ];
  const infraWorst = worstHealth(infra.map((row) => row.health.state));
  const poolRows = pool?.rows ?? [];
  const poolTotals = poolRows.reduce(
    (sum, row) => ({
      units: sum.units + row.units,
      lessonUnits: sum.lessonUnits + Math.min(row.lessonUnits ?? 0, row.units),
      verifiedItems: sum.verifiedItems + (row.verifiedItems ?? 0),
      quarantinedItems: sum.quarantinedItems + (row.quarantinedItems ?? 0),
      staleItems: sum.staleItems + (row.staleItems ?? 0),
    }),
    { units: 0, lessonUnits: 0, verifiedItems: 0, quarantinedItems: 0, staleItems: 0 },
  );
  const count = (value: number | null) => (value === null ? "ölçülemedi" : formatNumber(value));

  return (
    <AdminShell href="/admin/sistem" pendingApplications={pending}>
      <AdminNote tone="info">
        Burada yalnızca bir ayarın <strong>tanımlı olup olmadığı</strong>{" "}
        görünür; şifrelerin ve anahtarların kendisi asla gösterilmez. Bir satır
        eksik görünüyorsa ayar sunucuda (Vercel) tanımlanmalı.
      </AdminNote>

      {/*
        Ödeme kipi kendi uyarısını hak ediyor.

        Üç anahtar girildiği an tablo "PayTR: Tanımlı" diyor ve fiyat
        sayfasındaki buton "Satın al"a dönüyor. Ama PAYTR_TEST_MODE varsayılanı
        "1": akış baştan sona çalışıyor, kredi bile yükleniyor, yalnızca PARA
        GELMİYOR. Kurulumu yapan kişi ödeme almaya başladığını sanıyor ve hata
        sessiz kalıyor.
      */}
      {mode === "test" ? (
        <AdminNote tone="warn">
          PayTR <strong>TEST kipinde</strong>. Ödeme akışı baştan sona
          çalışıyor ve krediler yükleniyor, ama{" "}
          <strong>gerçek para çekilmiyor</strong>. Canlıya geçmek için Vercel&apos;de{" "}
          <code>PAYTR_TEST_MODE=0</code> tanımlayıp yeniden dağıtın.
        </AdminNote>
      ) : null}

      {mode === "live" ? (
        <AdminNote tone="info">
          PayTR <strong>canlı kipte</strong> — ödemeler gerçek karttan çekilir.
        </AdminNote>
      ) : null}

      {/* Üretim yuvaları (19 Ekim 2026, Faz 3.2): aynı anda süren içerik üretimi ve sınırı. */}
      <AdminNote tone={slots.active >= slots.limit ? "warn" : "info"}>
        <strong>Üretim yuvaları:</strong> şu an {slots.active} / {slots.limit} üretim sürüyor
        {slots.shared ? "" : " (Redis yok: yalnız bu sunucunun sayısı)"}. Sınır Vercel&apos;de{" "}
        <code>GENERATION_SLOTS</code> ile değişir; dolunca öğrenci &quot;sıradasın&quot; görür, önceden yazım
        yuvaların %70&apos;i dolunca bekler.
      </AdminNote>

      {/*
        Veritabanı boyutu ve OpenAI kotası (31 Ekim 2026, lansman zırhı). Ücretsiz planda veritabanı 500 MB'ı aşınca
        salt okunur olur; OpenAI kredisi bitince her üretim düşer. İkisi de sessiz arızaydı.
      */}
      {quotaSeenAt ? (
        <AdminNote tone="warn">
          <strong>OpenAI kredisi bitti:</strong> son görülme {new Date(quotaSeenAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}.
          Dersler, testler, sohbet ve belge okuma düşüyor (öğrenciden kredi kesilmiyor). OpenAI panelinde kredi yükleyin.
        </AdminNote>
      ) : null}

      {/*
        Altyapı (6 Kasım 2026): dört gösterge tek tabloda, Türkçe rozetle. Yoklamalar ücretsiz: veritabanı ve depo
        boyutu birer SQL fonksiyonu, Redis tek PING, OpenAI model listesi (üretim çağrısı yok).
      */}
      <AdminCard
        title="Altyapı"
        desc="Veritabanı ve dosya deposunun doluluğu, Redis ve OpenAI bağlantısı. Sayfa her açıldığında yeniden ölçülür."
        actions={<AdminBadge tone={HEALTH_BADGE[infraWorst].tone}>{HEALTH_BADGE[infraWorst].label}</AdminBadge>}
        bodyless
      >
        <AdminTableFrame columns={["Gösterge", "Ne işe yarar", "Durum", "Ayrıntı"]}>
          {infra.map((row) => (
            <tr key={row.name}>
              <td className="font-medium">{row.name}</td>
              <td className="max-w-xs whitespace-normal text-xs text-[var(--adm-muted)]">{row.note}</td>
              <td>
                <AdminBadge tone={HEALTH_BADGE[row.health.state].tone}>{HEALTH_BADGE[row.health.state].label}</AdminBadge>
              </td>
              <td className="max-w-md whitespace-normal text-xs text-[var(--adm-muted)]">{row.health.detail}</td>
            </tr>
          ))}
        </AdminTableFrame>
        <p className="px-4 py-3 text-xs text-[var(--adm-muted)]">
          {database?.tables.length ? (
            <>
              En büyük tablolar:{" "}
              {database.tables.slice(0, 4).map((table) => `${tableLabel(table.name)} ${formatMegabytes(table.bytes)}`).join(", ")}.{" "}
            </>
          ) : null}
          {storage?.buckets.length ? (
            <>Depo: {storage.buckets.map((bucket) => `${bucketLabel(bucket.name)} ${megabytes(bucket.bytes)}`).join(", ")}. </>
          ) : null}
          Sınırlar Pro&apos;ya geçince Vercel&apos;de <code>SUPABASE_DB_LIMIT_MB</code> ve{" "}
          <code>SUPABASE_STORAGE_LIMIT_MB</code> ile değişir; uyarı %{Math.round(DB_WARN_SHARE * 100)}, kritik %
          {Math.round(DB_CRITICAL_SHARE * 100)}.
        </p>
      </AdminCard>

      {/*
        İçerik havuzu (6 Kasım 2026): dokuz sınav ailesi. Ünite toplamı kayıt defterinden, havuz sayıları sayım
        sorgularından (satır okunmaz). Aile eşlemesi kodda tek yerde tutulur.
      */}
      <AdminCard
        title="İçerik havuzu"
        desc="Ortak havuzda hazır duran ünite dersleri ve sorular. Doğrulanmış içerik öğrenciye model çağrısı olmadan sunulur."
        bodyless
      >
        {pool ? (
          <>
            <AdminTableFrame
              columns={["Sınav ailesi", "Ünite", "Doğrulanmış dersi olan ünite", "Doğrulanmış soru", "Karantinada", "Yenilenecek", "Durum"]}
            >
              {poolRows.map((row) => {
                const badge = POOL_STATE_BADGE[poolRowState(row)];
                const coverage = lessonCoverage(row);
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="font-medium">{row.label}</div>
                      <div className="text-xs text-[var(--adm-muted)]">{formatNumber(row.programIds.length)} program</div>
                    </td>
                    <td className="adm-num">{formatNumber(row.units)}</td>
                    <td className="adm-num">
                      {count(row.lessonUnits === null ? null : Math.min(row.lessonUnits, row.units))}
                      {coverage === null ? "" : ` (%${coverage})`}
                    </td>
                    <td className="adm-num">{count(row.verifiedItems)}</td>
                    <td className="adm-num">{count(row.quarantinedItems)}</td>
                    <td className="adm-num">{count(row.staleItems)}</td>
                    <td>
                      <AdminBadge tone={badge.tone}>{badge.label}</AdminBadge>
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td className="font-medium">Toplam</td>
                <td className="adm-num font-medium">{formatNumber(poolTotals.units)}</td>
                <td className="adm-num font-medium">{formatNumber(poolTotals.lessonUnits)}</td>
                <td className="adm-num font-medium">{formatNumber(poolTotals.verifiedItems)}</td>
                <td className="adm-num font-medium">{formatNumber(poolTotals.quarantinedItems)}</td>
                <td className="adm-num font-medium">{formatNumber(poolTotals.staleItems)}</td>
                <td />
              </tr>
            </AdminTableFrame>
            <p className="px-4 py-3 text-xs text-[var(--adm-muted)]">
              <strong>Karantinada</strong>: saatlik denetimin ya da elle incelemenin kenara aldığı sorular (kokpitte
              onayla / reddet). <strong>Yenilenecek</strong>: ünitesi yeniden yazılınca emekliye ayrılan eski sürüm
              sorular (kokpitte &quot;Eski sürümleri arşivle&quot;).
              {pool.unmapped.length
                ? ` Hiçbir aileye bağlanmamış ${pool.unmapped.length} program var: sınav ailesi eşlemesine eklenmeli.`
                : ""}
            </p>
          </>
        ) : (
          <div className="adm-card-body text-sm text-[var(--adm-muted)]">Havuz sayıları okunamadı.</div>
        )}
      </AdminCard>

      <AdminCard
        title="Elle bakım"
        desc="Günlük bakım turunun yaptığı iki temizliği beklemeden çalıştırır: 3 saatten eski yarım kalmış yüklemeler ve soğuk hazırlıkların arama vektörleri."
      >
        <MaintenanceButton founder={role === "founder"} />
      </AdminCard>

      {/*
        Tekrarlayan tahsilat yetkisi. "Yetki alındı sanıyorum" ile "yetki var"
        arasındaki farkı kapatıyor: burada PayTR'ye sorulup cevabı yazılıyor.

        Gözle panelden bakılan şey zamanla bayatlıyor ve yanlış hatırlanıyor.
        Yetkinin olduğu sanılıp otomatik yenileme açılırsa abonelik sessizce
        biter ve sözleşmede vaat edilen tahsilat hiç olmaz.
      */}
      {mode === "unconfigured" ? null : (
        <AdminNote
          tone={
            capability.recurring === "available"
              ? "info"
              : capability.recurring === "unavailable"
                ? "warn"
                : "info"
          }
        >
          <strong>PayTR kart saklama yetkisi:</strong>{" "}
          {capability.recurring === "available"
            ? "açık"
            : capability.recurring === "unavailable"
              ? "kapalı"
              : "belirlenemedi"}
          . {capability.detail}
        </AdminNote>
      )}

      {/*
        Şema durumu.

        Bu projede göç dosyaları elle uygulanıyor (repo geçmişi ile uzak
        veritabanının geçmişi ayrışmış) ve elle uygulamanın riski bir dosyanın
        atlandığının fark edilmemesi. 18 Eylül 2026'da tam olarak bu oldu:
        dal yayına çıktı, sayfa açıldı, `/api/health` "ok" dedi — ama
        `credit_reserve` eski imzada kalmışsa her kredi ayırma isteği düşüyor.

        En pahalı arıza, en sessiz görünen arızaydı. Burası onu sesli yapıyor.
      */}
      {schemaCritical.length ? (
        <AdminNote tone="warn">
          <strong>Şema koddan geride:</strong>{" "}
          {schemaCritical.map((check) => check.name).join(", ")}. Ürünün bir
          parçası şu anda hiç çalışmıyor — göç dosyalarını uygulayın.
        </AdminNote>
      ) : schemaBroken.length ? (
        <AdminNote tone="info">
          <strong>Şema büyük ölçüde güncel.</strong> Eksik olanlar ürünü
          durdurmuyor ama yeni özellikler kapalı:{" "}
          {schemaBroken.map((check) => check.name).join(", ")}.
        </AdminNote>
      ) : (
        <AdminNote tone="info">
          <strong>Şema kodla uyumlu.</strong> Beklenen göç dosyalarının hepsi
          canlı veritabanında.
        </AdminNote>
      )}

      <AdminCard
        title="Canlı şema"
        desc="Her satır bir göç dosyasının kanıt nesnesini arıyor. Kırmızı bir satır, o dosyanın uygulanmadığı anlamına gelir."
        bodyless
      >
        <AdminTableFrame columns={["Kontrol", "Durum", "Ayrıntı"]}>
          {schema.map((check) => (
            <tr key={check.name}>
              <td className="font-medium"><CodeAware text={check.name} /></td>
              <td>
                {check.ok ? (
                  <AdminBadge tone="ok">uyumlu</AdminBadge>
                ) : check.critical ? (
                  <AdminBadge tone="bad">eksik</AdminBadge>
                ) : (
                  <AdminBadge tone="warn">eksik</AdminBadge>
                )}
              </td>
              {/* Kredi kuralı satırları virgüllü uzun kod listesi yazabilir; hücre taşmasın. */}
              <td className="max-w-md whitespace-normal break-words text-xs text-[var(--adm-muted)]">
                <CodeAware text={check.detail} />
              </td>
            </tr>
          ))}
        </AdminTableFrame>
      </AdminCard>

      {/*
        Yetki tek başına yetmiyor. Yukarıdaki satır "PayTR izin verdi mi"
        sorusunu cevaplıyor; burada ise entegrasyonun bunu taşıyıp taşımadığı
        yazıyor. İkisi karıştığında ortaya "yetki geldi, açalım" kararı çıkıyor
        ve abonelik sessizce bitiyor.
      */}
      {AUTO_RENEW_SUPPORTED ? null : (
        <AdminCard
          title="Otomatik yenileme neden kapalı"
          desc="Yetki gelse bile bugün açılamaz; önce bu üç madde aşılmalı. Sözleşme metni de bu yüzden “otomatik yenilenmez” diyor."
          bodyless
        >
          <AdminTableFrame columns={["Engel", "Neden"]}>
            {RECURRING_BLOCKERS.map((blocker) => (
              <tr key={blocker.title}>
                <td className="font-medium">{blocker.title}</td>
                <td className="max-w-md whitespace-normal text-xs text-[var(--adm-muted)]">
                  {blocker.detail}
                </td>
              </tr>
            ))}
          </AdminTableFrame>
        </AdminCard>
      )}

      {/*
        Satıcı bilgileri. Hukuki sayfalarda okuyucuya görünen uyarının
        yönetim tarafındaki karşılığı; ayrıca BİLEREK yayınlanmayan alanlar
        burada gerekçesiyle duruyor.

        Neden: bir kararın "biz böyle karar verdik" ile "kimse fark etmedi"
        arasındaki fark, yazılı olup olmamasıdır. Aylar sonra "telefon neden
        yok" diye sorulduğunda cevabın bir yerde durması gerekiyor.
      */}
      {missingSeller.length ? (
        <AdminNote tone="warn">
          <strong>Satıcı bilgisi eksik:</strong> {missingSeller.join(", ")}.
          Hukuki sayfalarda bu alanlar “[doldurulacak]” görünüyor ve ödeme
          akışı yasal olarak eksik sayılır.
        </AdminNote>
      ) : (
        <AdminNote tone="info">
          <strong>Satıcı bilgileri tam.</strong> Bilerek yayınlanmayanlar:{" "}
          {ACCEPTED_OMISSIONS.map((item) => item.label).join(", ")} — bunlar
          eksiklik değil, ürün kararı. Gerekçeler{" "}
          <code>src/lib/legal/seller.ts</code> içinde.
        </AdminNote>
      )}

      {missingCritical.length ? (
        <AdminNote tone="warn">
          {missingCritical.length} zorunlu ayar eksik:{" "}
          <strong>{missingCritical.map((row) => serviceDisplay(row.name)).join(", ")}</strong>.
          Bunlar olmadan ürünün bir kısmı çalışmaz.
        </AdminNote>
      ) : null}

      <AdminCard
        title="Bağlantılar"
        desc="Her satırın açıklaması, o ayar eksik olursa neyin bozulacağını söylüyor."
        bodyless
      >
        <AdminTableFrame columns={["Servis", "Ne işe yarar", "Durum"]}>
          {rows.map((row) => (
            <tr key={row.name}>
              <td>
                <div className="font-medium">{serviceDisplay(row.name)}</div>
                <div className="text-xs text-[var(--adm-muted)]">
                  {row.env.join(" / ")}
                </div>
              </td>
              <td className="max-w-md whitespace-normal text-xs text-[var(--adm-muted)]">
                {SERVICE_NOTES[row.name] ?? "—"}
              </td>
              <td>
                {row.configured ? (
                  <AdminBadge tone="ok">Tanımlı</AdminBadge>
                ) : row.critical ? (
                  <AdminBadge tone="bad">Eksik</AdminBadge>
                ) : (
                  <AdminBadge tone="warn">Tanımsız</AdminBadge>
                )}
              </td>
            </tr>
          ))}
        </AdminTableFrame>
      </AdminCard>

      <AdminCard
        title="E-posta bağlantısını sına"
        desc="Kayıt ve doğrulama e-postalarının gidip gitmediğini kontrol eder. Kimseye e-posta göndermez, yalnızca bağlantıyı dener."
      >
        <SmtpTestButton />
      </AdminCard>

      <AdminCard
        title="Günlük özet e-postası"
        desc="Her sabah 09:00'da (günlük iş turuyla) cortexplus@cortexplus.app adresine gider: yeni kayıt, ödeme, üretim hatası, takılı üretim. Yalnız sayılar; öğrenci adı ya da e-postası yok."
      >
        <p className="mb-3 text-sm text-[var(--adm-muted)]">
          Sabahı beklemeden görmek için buradan gönder. Aynı gün sabah özeti zaten gittiyse ikinci kez
          gitmez; bu düğme yine de gönderir. Kapatmak için Vercel&apos;de{" "}
          <code>ADMIN_DIGEST_EMAIL=off</code>.
        </p>
        <DigestSendButton />
      </AdminCard>
    </AdminShell>
  );
}
