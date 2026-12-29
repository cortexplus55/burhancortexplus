"use client";

import { PlanFit, planDisplayName } from "@/components/credits/plan-fit";
import { activityEstimates, recommendPlan, type CreditForecast } from "@/lib/credits/forecast";
import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Coins, Gift, Sigma, Timer, Plus, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { ReadGate, type ReadGateChange } from "@/components/legal/read-gate";
import { PERFORMANCE_CONSENT_TEXT } from "@/lib/legal/texts";
import { SALES_DOCS, consentKey } from "@/lib/legal/versions";
import { cn } from "@/lib/utils";
import { AskParentPaymentButton } from "@/components/paywall/ask-parent-payment";
import { billingPeriodOf } from "@/lib/payments/subscription";
import { formatTryWhole } from "@/lib/format";
import { FREE_RESTUDY_BAND } from "@/lib/credits/price-table";
import {
  PLAN_CREDIT_GRANTS,
  TOPUP_PACKS,
  WELCOME_CREDITS,
  WELCOME_CTA,
  creditLabel,
  planCredits,
  type PlanCreditGrant,
  type TopupPack,
} from "@/lib/credits/config";
import { CreditCostTable } from "@/components/credits/credit-usage-body";
import "@/styles/parity-app.css";
import "@/styles/cortex-premium.css";
import "@/styles/credits.css";
import { TrustStrip } from "@/components/parity/trust-strip";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { ParentWhatsAppLink, type ParentLinkChoice } from "@/components/billing/parent-whatsapp-link";
import { GUEST_PREVIEW_CTA, GUEST_PREVIEW_HREF, WEEKLY_PLUS_PLAN_NAME } from "@/lib/billing/tier-presentation";

type Plan = {
  id: string;
  /** Veritabanı satırının kodu (`plus-aylik`, `ek-kredi-200` …); eski çağıranlarda olmayabilir. */
  slug?: string | null;
  name: string;
  description: string | null;
  /** Kuruş. 59900 = ₺599,00. */
  price_try: number;
  credit_amount: number;
  is_premium: boolean;
  billing_period?: string | null;
  tier?: string | null;
  period_days?: number | null;
};

/*
  Paketler ve Ek Kredi (3 Aralık 2026, Merkezi Kredi; Burhan'ın kararı). Kartlar:
    Ücretsiz Başlangıç (25 Kredi Hediye) · Sınav Haftası (₺349 / 7 gün · 350 Kredi) · Plus (₺599 / ay · 600 Kredi) ·
    Sigma (₺1.999 / ay · 2.200 Kredi)
  ve hemen altında süresiz Ek Kredi paketleri (200 Kredi · ₺199 / 600 Kredi · ₺599), sonra şeffaf "Hangi özellik kaç
  kredi?" tablosu. Fiyatlar veritabanındaki plan satırından, krediler `config.ts`'ten (tek kaynak). Paket bazlı özellik
  kilidi yok; bu yüzden kartlarda "şu pakete özel" ya da adet vaadi yazılmaz, yalnız kredi ve süre.
*/

type PackageKey = "week" | "plus" | "sigma";

const PACKAGE_SLUG: Record<PackageKey, string> = { week: "plus-haftalik", plus: "plus-aylik", sigma: "sigma-aylik" };

function tierOf(plan: Plan): "plus" | "sigma" | "other" {
  const explicit = (plan.tier ?? "").toLowerCase();
  if (explicit === "plus" || explicit === "sigma") return explicit;
  const name = plan.name.toLowerCase();
  if (name.includes("sigma")) return "sigma";
  if (name.includes("plus") || name.includes("premium") || name.includes("sınav haftası")) return "plus";
  return "other";
}

function grantOf(key: PackageKey): PlanCreditGrant {
  return PLAN_CREDIT_GRANTS.find((plan) => plan.slug === PACKAGE_SLUG[key])!;
}

/** Plan satırından paket (yalnız haftalık ve aylık; yıllık satıştan kalktı). */
function packagesFrom(plans: readonly Plan[]): Partial<Record<PackageKey, Plan>> {
  const out: Partial<Record<PackageKey, Plan>> = {};
  for (const plan of plans) {
    const slug = plan.slug ?? "";
    const known = (Object.keys(PACKAGE_SLUG) as PackageKey[]).find((key) => PACKAGE_SLUG[key] === slug);
    if (known) {
      out[known] ??= plan;
      continue;
    }
    const period = billingPeriodOf(plan);
    const tier = tierOf(plan);
    if (tier === "other" || period === "one_time" || period === "yearly") continue;
    const key: PackageKey = tier === "sigma" ? "sigma" : period === "weekly" ? "week" : "plus";
    out[key] ??= plan;
  }
  return out;
}

/** Ek Kredi paketinin plan satırı: önce kod, yoksa (eski çağıran) tek seferlik satırın kredi miktarı. */
function topupPlanFor(pack: TopupPack, plans: readonly Plan[]): Plan | null {
  return (
    plans.find((plan) => plan.slug === pack.slug) ??
    plans.find((plan) => !plan.slug && billingPeriodOf(plan) === "one_time" && Number(plan.credit_amount) === pack.credits) ??
    null
  );
}

/** "₺349 / 7 gün · 350 Kredi" */
export function packageDetailLine(key: PackageKey, priceKurus: number | null): string {
  const grant = grantOf(key);
  const price = formatTryWhole(priceKurus ?? grant.priceTry * 100);
  const unit = key === "week" ? `${grant.days} gün` : "ay";
  return `${price} / ${unit} · ${creditLabel(grant.credits)}`;
}

/** "200 Kredi · ₺199" */
export function topupDetailLine(pack: TopupPack, priceKurus: number | null): string {
  return `${creditLabel(pack.credits)} · ${formatTryWhole(priceKurus ?? pack.priceTry * 100)}`;
}

/** `?kredi=` değerinin bilinen biçimi. */
export function pickedTopupFrom(value: string | null | undefined): string | null {
  return TOPUP_PACKS.some((pack) => pack.slug === value) ? value! : null;
}

const PACKAGE_LOOK: Record<PackageKey, { icon: typeof Plus; tagline: string }> = {
  week: { icon: Timer, tagline: "Sınava kısa süre kala yoğun hafta için" },
  plus: { icon: Plus, tagline: "Düzenli çalışma için" },
  sigma: { icon: Sigma, tagline: "Ciddi ve yoğun çalışma için" },
};

export function SubscriptionCards({
  forecast = null,
  tariff,
  plans,
  guestMode = false,
  closeHref,
  studentAskParent = false,
  embedded = false,
  headingLevel = "h2",
  audience = "default",
  beneficiaryStudentId,
  childName,
  currentBadge = null,
  currentPlanSlug = null,
  checkoutEnabled = true,
  twoToneHeading = false,
}: {
  plans: Plan[];
  guestMode?: boolean;
  closeHref?: string;
  studentAskParent?: boolean;
  forecast?: CreditForecast | null;
  /** Tam kullanım geçmişi okunamadığında da hesabın tarifesi geçerlidir. */
  tariff?: CreditForecast["tariff"];
  /** AppShell içinde gösterim */
  embedded?: boolean;
  /** Sayfanın kendi başlığı bu blok ise "h1"; başka bir başlığın altındaysa "h2". */
  headingLevel?: "h1" | "h2";
  audience?: "default" | "parent";
  /** Veli ödemesinde paket bu öğrenciye yazılır. */
  beneficiaryStudentId?: string | null;
  childName?: string | null;
  currentBadge?: "Plus" | "Sigma" | null;
  /** Etkin paketin kodu: daha çok Paket Kredisi veren paket dışında paket satın alınmaz (havuz yenilenir, eklenmez). */
  currentPlanSlug?: string | null;
  /** Eski özellik (dönem hakkına oran); artık kullanılmıyor. */
  currentAllowance?: number | null;
  checkoutEnabled?: boolean;
  /**
   * P13 (`ui.v2.odeme`): başlık iki tonlu çizilir (ilk sözcük vurgulu, kalanı ikincil). Metin aynı; yalnız bayrak
   * açıkken verilir, kapalıyken DOM değişmez.
   */
  twoToneHeading?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Açık yönlendirme (19 Kasım 2026, Faz 3 denetimi): "/pay?returnTo=https://…" + "Kapat" siteden çıkarıyordu.
  // Yalnız güvenli iç yol kabul edilir; değilse yok sayılır.
  const returnTo = safeNextPath(searchParams.get("returnTo"), "") || null;
  // `?plan=plus|week|sigma` paket kartını, `?kredi=ek-kredi-200|ek-kredi-600` Ek Kredi kartını işaretli açar.
  const pickedPlan = pickedPlanFrom(searchParams.get("plan"));
  const pickedTopup = pickedTopupFrom(searchParams.get("kredi"));
  useEffect(() => {
    if (!pickedPlan && !pickedTopup) return;
    document.querySelector("[data-cx-picked]")?.scrollIntoView({ block: "center" });
  }, [pickedPlan, pickedTopup]);
  const [horizon, setHorizon] = useState<7 | 30>((forecast?.activeDays ?? 0) > 7 ? 30 : 7);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [iframeUrl, setIframeUrl] = useState<string | null>(null);
  const [iframeReady, setIframeReady] = useState(false);

  const packages = useMemo(() => packagesFrom(plans), [plans]);
  const topups = useMemo(() => TOPUP_PACKS.map((pack) => ({ pack, plan: topupPlanFor(pack, plans) })), [plans]);

  const isParent = audience === "parent";
  // Etkin paketin Paket Kredisi: aynı ya da daha az kredi veren paket alınmaz (havuz yenilenir, eklenmez; dönem uzar).
  const ownedCredits =
    planCredits(currentPlanSlug) ?? (currentBadge === "Sigma" ? grantOf("sigma").credits : currentBadge === "Plus" ? grantOf("week").credits : null);
  const ownedKey: PackageKey | null =
    (Object.keys(PACKAGE_SLUG) as PackageKey[]).find((key) => PACKAGE_SLUG[key] === currentPlanSlug) ??
    (currentBadge === "Sigma" ? "sigma" : currentBadge === "Plus" ? "plus" : null);

  /** Veli bağlantısı yalnız abonelik içindir (değişmedi): sahip olunmayan paketler. */
  const parentLinkChoices: ParentLinkChoice[] = [
    packages.plus && ownedKey !== "plus" && ownedKey !== "sigma"
      ? { key: "plus" as const, planId: packages.plus.id, name: "Plus (aylık)", priceKurus: packages.plus.price_try }
      : null,
    packages.week && ownedKey !== "plus" && ownedKey !== "sigma"
      ? { key: "week" as const, planId: packages.week.id, name: WEEKLY_PLUS_PLAN_NAME, priceKurus: packages.week.price_try }
      : null,
    packages.sigma && ownedKey !== "sigma"
      ? { key: "sigma" as const, planId: packages.sigma.id, name: "Sigma (aylık)", priceKurus: packages.sigma.price_try }
      : null,
  ].filter((choice): choice is ParentLinkChoice => choice !== null);

  /*
    Mesafeli Sözleşmeler Yönetmeliği m.5: tüketici, siparişten ÖNCE ön bilgilendirmeyi aldığını ve sözleşmeyi kabul
    ettiğini teyit etmeli. 7 Kasım 2026 (uyum paketi): sözleşme kutusu metinler açılıp sonuna kadar okunmadan
    işaretlenmez; cayma hakkının istisnası için ikinci, ayrı kutu (m.15/1-h). Ek Kredi de aynı iki kutuyla satılır.
  */
  const [legalRead, setLegalRead] = useState<ReadGateChange>({ checked: false, evidence: null });
  const legalAccepted = legalRead.checked;
  const [performanceConsent, setPerformanceConsent] = useState(false);
  const [salesRemembered, setSalesRemembered] = useState(false);

  useEffect(() => {
    if (guestMode) return;
    let cancelled = false;
    fetch("/api/consent/status", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { read?: string[] } | null) => {
        if (cancelled) return;
        setSalesRemembered(Boolean(body?.read?.includes(consentKey(SALES_DOCS.type, SALES_DOCS.version))));
      })
      .catch(() => {
        /* bilinmiyorsa metin yine açılır; zararı bir pencere */
      });
    return () => {
      cancelled = true;
    };
  }, [guestMode]);

  async function startCheckout(planId: string) {
    if (!checkoutEnabled) return;
    if (guestMode) {
      router.push(`/kayit?next=${encodeURIComponent("/pay")}`);
      return;
    }
    if (!legalAccepted) {
      toast.error("Önce Ön Bilgilendirme Formu'nu ve Mesafeli Satış Sözleşmesi'ni açıp okumalı ve onaylamalısın.");
      return;
    }
    if (!performanceConsent) {
      toast.error("Ödemeye geçmek için hizmetin hemen başlamasını istediğini onaylaman gerekiyor.");
      return;
    }
    if (isParent && !beneficiaryStudentId) {
      toast.error("Paketi hangi çocuk için alacağını seç.");
      return;
    }
    setLoadingId(planId);
    try {
      const res = await fetch("/api/payments/paytr/create-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId,
          legalAccepted: true,
          performanceConsent: true,
          ...(legalRead.evidence ? { legalEvidence: legalRead.evidence } : { legalRemembered: salesRemembered }),
          ...(beneficiaryStudentId ? { studentId: beneficiaryStudentId } : {}),
          ...(returnTo ? { returnTo } : {}),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(payload.error ?? "Ödeme başlatılamadı.");
        return;
      }
      setIframeReady(false);
      setIframeUrl(payload.iframeUrl);
    } catch {
      toast.error("Bağlantı hatası.");
    } finally {
      setLoadingId(null);
    }
  }

  function closePay() {
    if (guestMode) router.push("/");
    else router.push(returnTo ?? closeHref ?? "/ogretmen");
  }

  if (iframeUrl) {
    return (
      <div className={cn("cs-app py-6", embedded ? "" : "min-h-dvh px-4")}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[var(--cs-text)]">Güvenli ödeme</p>
            <p className="mt-1 text-sm text-[var(--cs-muted)]">
              Form PayTR altyapısında açılır; kart bilgisi bizim sunucuya gelmez.
              {isParent && childName ? ` Paket ${childName} hesabına yazılır.` : null}
            </p>
          </div>
          <button
            type="button"
            className="shrink-0 rounded-full px-3 py-1.5 text-sm text-[var(--cx-text-brand)] hover:bg-[var(--cs-surface)]"
            onClick={() => {
              setIframeUrl(null);
              setIframeReady(false);
            }}
          >
            Paketlere dön
          </button>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] shadow-[0_20px_60px_-40px_rgba(0,0,0,0.45)]">
          {!iframeReady ? (
            <div
              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[color:color-mix(in_srgb,var(--cs-surface)_95%,transparent)]"
              aria-busy="true"
              aria-live="polite"
            >
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--cs-border)] border-t-[var(--cs-primary)]" />
              <p className="text-sm text-[var(--cs-muted)]">Ödeme formu yükleniyor…</p>
            </div>
          ) : null}
          <iframe
            src={iframeUrl}
            title="PayTR ödeme formu"
            className="h-[min(640px,70dvh)] w-full bg-white"
            onLoad={() => setIframeReady(true)}
          />
        </div>
      </div>
    );
  }

  const Heading = headingLevel;
  const SubHeading = headingLevel === "h1" ? "h2" : "h3";
  const title = currentBadge ? `${currentBadge} paketin aktif` : "Paketler ve Ek Kredi";

  function packageButtonLabel(key: PackageKey, plan: Plan | undefined): string {
    const grant = grantOf(key);
    if (!checkoutEnabled) return "Yakında";
    if (ownedKey === key) return "Aktif paketin";
    if (ownedCredits !== null && grant.credits <= ownedCredits) return "Paketin bitince seçebilirsin";
    if (plan && loadingId === plan.id) return "Hazırlanıyor…";
    const name = forecast ? planDisplayName(grant.slug) : grant.name;
    if (isParent) return `Çocuğum için ${name} al`;
    return `${name} paketini al`;
  }

  function packageDisabled(key: PackageKey, plan: Plan | undefined): boolean {
    if (!checkoutEnabled) return true;
    if (guestMode) return false;
    if (!plan) return true;
    if (ownedKey === key) return true;
    if (ownedCredits !== null && grantOf(key).credits <= ownedCredits) return true;
    return loadingId === plan.id;
  }

  const packageOrder: PackageKey[] = ["week", "plus", "sigma"];
  const personal = guestMode || isParent || ownedKey ? null : forecast;
  const fit = recommendPlan(personal, packageOrder.flatMap(key => {
    const plan = packages[key];
    return plan ? [{ slug: PACKAGE_SLUG[key], priceKurus: plan.price_try ?? 0 }] : [];
  }), horizon);

  return (
    <div {...studioScreen(133)} className={cn("cs-app relative pb-8", embedded ? "pt-2" : "min-h-dvh px-4 pt-6")}>
      {/* Kapatma düğmesi yalnız dönülecek BELİRLİ bir yer varken (katman olarak açıldığında). */}
      {!embedded && (returnTo || closeHref) ? (
        <button
          type="button"
          className="absolute right-4 top-4 rounded-full p-2 text-[var(--cs-muted)] hover:bg-[var(--cs-surface)]"
          aria-label="Kapat"
          onClick={closePay}
        >
          <X className="h-5 w-5" />
        </button>
      ) : null}

      <div className={cn("mx-auto max-w-md space-y-6 lg:max-w-4xl", embedded ? "" : "pt-8")}>
        <header className="mx-auto max-w-md space-y-2" data-testid="pay-header">
          <Heading className="cortex-premium-section-title">
            {twoToneHeading ? <TwoToneTitle text={title} /> : title}
          </Heading>
          <p className="text-sm text-[var(--cs-muted)]">
            Her özellik krediyle açılır; paket bazlı kilit yok. Harcama önce Paket Kredisi&apos;nden, yetmezse süresiz Ek
            Kredi&apos;den düşer.
          </p>
        </header>

        {returnTo && !guestMode ? (
          <p className="rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-3 text-sm text-[var(--cs-muted)]">
            Ödeme sonrası kaldığın yere döneceksin.
          </p>
        ) : null}

        {/* Faz 4 güvence bandı: üretilen yolu yeniden çözmek her zaman 0 kredi. */}
        <p className="cs-pay-restudy-band" role="note" data-testid="restudy-band">
          {FREE_RESTUDY_BAND}
        </p>

        <PlanFit forecast={personal} horizon={horizon} onHorizon={setHorizon} fit={fit} />
        <section id="paketler" aria-label="Paketler" className="grid gap-4 lg:grid-cols-2 lg:items-stretch">
          <article className="cs-pay-card p-5" data-testid="plan-free">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--cx-bg-2)] text-[var(--cx-text-brand)]">
                <Gift className="h-6 w-6" aria-hidden />
              </span>
              <div className="flex-1">
                <SubHeading className="text-lg font-semibold">Ücretsiz Başlangıç</SubHeading>
                <p className="cs-pay-work" data-testid="plan-credits-free">
                  {WELCOME_CREDITS} Kredi Hediye
                </p>
                <p className="mt-1 text-sm text-[var(--cs-muted)]">
                  Hesabını doğrulayınca bir kez; Ek Kredi olarak süresiz kalır.
                </p>
                {guestMode ? (
                  <Link href="/kayit" className="cortex-premium-btn-primary mt-4 inline-flex justify-center">
                    {WELCOME_CTA}
                  </Link>
                ) : null}
              </div>
            </div>
          </article>

          {packageOrder.map((key) => {
            const plan = packages[key];
            const grant = grantOf(key);
            const look = PACKAGE_LOOK[key];
            const Icon = look.icon;
            const owned = ownedKey === key;
            const recommended = fit?.slug === grant.slug;
            return (
              <article
                key={key}
                className={cn(
                  "cs-pay-card cs-pay-card--premium p-5",
                  recommended && "cs-pay-card--recommended",
                )}
                data-cx-picked={pickedPlan === key ? key : undefined}
                data-testid={`plan-${key}`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className="cs-pay-pkg-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400"
                    data-pkg={key}
                  >
                    <Icon className="h-6 w-6" aria-hidden />
                  </span>
                  <div className="flex-1">
                    {recommended ? <span className="cs-pay-recommended-badge">Önerilen</span> : null}
                    <SubHeading className="text-lg font-semibold">{forecast ? planDisplayName(grant.slug) : grant.name}</SubHeading>
                    <p className="text-sm text-[var(--cs-muted)]">{look.tagline}</p>
                    <p className="cs-pay-work mt-3" data-testid={`plan-work-${key}`}>
                      {packageDetailLine(key, plan?.price_try ?? null)}
                    </p>
                    <p className="mt-1 text-xs text-[var(--cs-muted)]">
                      {creditLabel(grant.credits)} Paket Kredisi · {grant.days} gün geçerli; süre dolunca sıfırlanır.
                    </p>
                    {forecast ? <p className="mt-1 text-xs">{activityEstimates(grant.credits, forecast.tariff)}</p> : null}
                    {owned ? <p className="mt-1 text-xs text-[var(--cx-success)]">Bu paket hesabında açık.</p> : null}
                    <button
                      type="button"
                      disabled={packageDisabled(key, plan)}
                      data-cx-main={key}
                      className={cn(
                        "mt-4 w-full disabled:opacity-60",
                        recommended ? "cortex-premium-btn-primary" : "cs-btn-primary rounded-full py-3.5 text-sm font-semibold",
                      )}
                      onClick={() =>
                        guestMode ? router.push("/kayit") : plan ? startCheckout(plan.id) : toast.error("Paket şu an yapılandırılmadı.")
                      }
                    >
                      {packageButtonLabel(key, plan)}
                    </button>
                    {checkoutEnabled && studentAskParent && plan && !guestMode && !owned ? (
                      <AskParentPaymentButton planId={plan.id} planName={plan.name} />
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </section>

        {/* Faz 5 §2: "Velime WhatsApp'tan Ödeme Linki Gönder" — yalnız paketler için (değişmedi). */}
        {checkoutEnabled && !isParent && parentLinkChoices.length ? (
          <ParentWhatsAppLink
            choices={parentLinkChoices}
            initialKey={pickedPlan}
            guestMode={guestMode}
            autoOpen={searchParams.get("veli") === "1"}
          />
        ) : null}

        <section id="ek-kredi" aria-labelledby="ek-kredi-title" className="space-y-3" data-testid="topup-section">
          <SubHeading id="ek-kredi-title" className="text-lg font-semibold">
            Ek Kredi Paketleri (Süresiz)
          </SubHeading>
          <p className="text-sm text-[var(--cs-muted)]">
            Tek seferlik ödeme; abonelik açılmaz. Ek Kredi süresizdir ve paketin olsa da olmasa da kullanılır.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {topups.map(({ pack, plan }) => (
              <article
                key={pack.slug}
                className="cs-pay-card flex items-center justify-between gap-3 p-4"
                data-cx-picked={pickedTopup === pack.slug ? pack.slug : undefined}
                data-testid={`topup-${pack.slug}`}
              >
                <div className="flex items-center gap-3">
                  <Coins className="h-5 w-5 shrink-0 text-[var(--cx-text-brand)]" aria-hidden />
                  <div>
                    <p className="font-medium text-[var(--cs-text)]">{pack.name}</p>
                    <p className="text-sm text-[var(--cs-muted)]">{topupDetailLine(pack, plan?.price_try ?? null)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="cp-tap cs-btn-primary min-h-[44px] shrink-0 rounded-full px-4 py-2 text-sm font-medium disabled:opacity-60"
                  data-topup={pack.slug}
                  aria-label={`${pack.name} satın al`}
                  disabled={!checkoutEnabled || (!plan && !guestMode) || (plan ? loadingId === plan.id : false)}
                  onClick={() => (guestMode ? router.push("/kayit") : plan ? startCheckout(plan.id) : undefined)}
                >
                  {!checkoutEnabled || (!plan && !guestMode) ? "Yakında" : plan && loadingId === plan.id ? "Hazırlanıyor…" : "Satın al"}
                </button>
              </article>
            ))}
          </div>
        </section>

        <div className="cs-pay-card p-5" data-testid="pay-credit-table">
          <CreditCostTable headingLevel={headingLevel === "h1" ? "h2" : "h3"} tariff={forecast?.tariff ?? tariff} />
        </div>

        <div className="mx-auto max-w-md space-y-6">
          {guestMode ? (
            <p className="mt-4 text-center">
              <Link
                href={GUEST_PREVIEW_HREF}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--cs-border)] px-4 py-2 text-sm font-medium text-[var(--cs-text)]"
              >
                {GUEST_PREVIEW_CTA}
              </Link>
            </p>
          ) : (
            <div className="flex flex-col gap-3" data-payment-consent>
              <ReadGate
                docId="satis_sozlesmeleri"
                linkText="Ön Bilgilendirme Formu ve Mesafeli Satış Sözleşmesi"
                after="'ni okudum, kabul ediyorum."
                ariaLabel="Ön Bilgilendirme Formu'nu ve Mesafeli Satış Sözleşmesi'ni okudum, kabul ediyorum"
                checked={legalAccepted}
                remembered={salesRemembered}
                onChange={setLegalRead}
              />
              <label className="cp-legal-row">
                <Checkbox
                  aria-label={PERFORMANCE_CONSENT_TEXT}
                  className="mt-0.5 size-5 border-[var(--c-text-subtle)]"
                  checked={performanceConsent}
                  onCheckedChange={(value) => setPerformanceConsent(value === true)}
                />
                <span className="cp-legal-row-text">{PERFORMANCE_CONSENT_TEXT}</span>
              </label>
            </div>
          )}

          <TrustStrip />

          <p className="text-center text-xs text-[var(--cs-muted)]">
            Otomatik ödeme yok: paketler kendiliğinden yenilenmez, Ek Kredi tek seferliktir.
          </p>

          <p className="text-center text-xs text-[var(--cs-muted)]">
            «Yalnızca belgem» modunda notunda olmayanı uydurmaz; öbür modlarda genel bilgiyi ayrı etiketler. Cevaplayamadığı
            soruda hakkından düşmez.
          </p>

          {embedded && !guestMode && !isParent && !currentBadge ? (
            <p className="text-center text-xs text-[var(--cs-muted)]">
              <a href="/ogretmen" className="cp-pay-free-continue underline underline-offset-2">
                Şimdilik kredilerimle devam et
              </a>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** İki tonlu başlık: ilk sözcük `accent`, kalanı `lead`; metin ve boşluklar aynen. */
function TwoToneTitle({ text }: { text: string }) {
  const cut = text.indexOf(" ");
  if (cut < 0) return <span data-tone="accent">{text}</span>;
  return (
    <>
      <span data-tone="accent">{text.slice(0, cut)}</span>{" "}
      <span data-tone="lead">{text.slice(cut + 1)}</span>
    </>
  );
}

/** `?plan=` değerinin bilinen biçimi; başka her şey (boş, enjeksiyon denemesi) yok sayılır. */
export function pickedPlanFrom(value: string | null | undefined): "plus" | "week" | "sigma" | null {
  return value === "plus" || value === "week" || value === "sigma" ? value : null;
}
