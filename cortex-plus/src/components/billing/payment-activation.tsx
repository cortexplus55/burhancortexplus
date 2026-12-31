"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CircleHelp, ArrowRight, Check, Clock3, LogIn, RefreshCw } from "lucide-react";
import { celebrate } from "@/lib/ui/confetti";
import {
  ACTIVATION_POLL_INTERVAL_MS,
  ACTIVATION_POLL_WINDOW_MS,
  ACTIVATION_REDIRECT_MS,
  ACTIVATION_REQUEST_TIMEOUT_MS,
  APP_HOME_PATH,
  activationLoginHref,
  parseOrderId,
  type ActivationStatus,
  type PurchaseInfo,
} from "@/lib/payments/activation";
import { notifyCreditsChanged } from "@/lib/credits/credit-events";
import "@/styles/payment-activation.css";

export const PAYMENT_STATUS_URL = "/api/payments/status";

type Phase = "waiting" | "active" | "slow" | "signed-out" | "unverified" | "failed" | "refunded";

/** Kutlamanın renkleri: altın Plus'ın kendisi, mavi uygulamanın eylem rengi. */
const CELEBRATION_COLORS = ["#fdb300", "#ffd66b", "#4353f3", "#8e98ff", "#f5f5f5"];

export type PaymentActivationProps = {
  /** Sunucu oturumu gördü mü; görmediyse yoklama hiç başlamaz. */
  signedIn: boolean;
  orderId: string | null;
  homeHref?: string;
  /** Oturumu düşen öğrencinin girişten sonra döneceği adres. */
  returnPath?: string;
};

/** "200 Ek Kredi" ya da miktar bilinmiyorsa "Ek Kredin". */
function topupName(purchase: PurchaseInfo): string {
  return purchase.credits ? `${purchase.credits.toLocaleString("tr-TR")} Ek Kredi` : "Ek Kredin";
}

/** Her siparişin yoklaması ve yönlendirme sayacı ayrı tutulur. */
export function PaymentActivation(props: PaymentActivationProps) {
  const orderId = parseOrderId(props.orderId);
  return <OrderStatus key={`${orderId}-${props.signedIn}`} {...props} orderId={orderId} />;
}

function OrderStatus({ signedIn, orderId, homeHref = APP_HOME_PATH, returnPath }: PaymentActivationProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(!signedIn ? "signed-out" : orderId ? "waiting" : "unverified");
  const [round, setRound] = useState(0);
  const [confirmed, setConfirmed] = useState<ActivationStatus | null>(null);
  const purchase = confirmed?.purchase;
  const forChild = confirmed?.payment?.forChild;
  const topup = purchase?.kind === "topup";

  useEffect(() => {
    if (phase !== "waiting" || !orderId) return;
    let stopped = false;
    let nextTick: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | null = null;

    const finish = (to: Phase) => {
      if (stopped) return;
      stopped = true;
      clearTimeout(nextTick);
      clearTimeout(deadline);
      controller?.abort();
      setPhase(to);
    };

    // Süre yoklama sayısından değil saatten: takılan bir istek 20 sn'yi uzatmasın.
    const deadline = setTimeout(() => finish("slow"), ACTIVATION_POLL_WINDOW_MS);

    const tick = async () => {
      if (stopped) return;
      controller = new AbortController();
      const abortTimer = setTimeout(() => controller?.abort(), ACTIVATION_REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(`${PAYMENT_STATUS_URL}?siparis=${orderId}`, {
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (stopped) return;
        if (res.status === 401) {
          finish("signed-out");
          return;
        }
        if (res.ok) {
          const body = (await res.json()) as ActivationStatus;
          if (stopped) return;
          if (body.payment?.orderId !== orderId) {
            finish("unverified");
            return;
          }
          setConfirmed(body);
          const status = body.payment.status;
          if (status === "paid" || status === "failed" || status === "refunded") {
            finish(status === "paid" ? "active" : status);
            return;
          }
        }
        // 429, 503 ya da henüz "pending": öğrenciye hata yok, sıradaki yoklama.
      } catch {
        // Ağ kopması ya da zaman aşımı: aynı şekilde sessizce yeniden sorulur.
      } finally {
        clearTimeout(abortTimer);
      }
      if (!stopped) nextTick = setTimeout(() => void tick(), ACTIVATION_POLL_INTERVAL_MS);
    };

    void tick();
    return () => {
      stopped = true;
      clearTimeout(nextTick);
      clearTimeout(deadline);
      controller?.abort();
    };
  }, [phase, round, orderId]);

  useEffect(() => {
    if (phase !== "active") return;
    // Kredi göstergesi (aynı sekmede açıksa) bakiyeyi yeniden okusun.
    notifyCreditsChanged();
    // Hareket azaltma açıksa `celebrate` hiçbir şey çizmez; yönlendirme yine olur.
    celebrate({ colors: CELEBRATION_COLORS, count: 110 });
    if (homeHref !== APP_HOME_PATH) return;
    const go = setTimeout(() => router.replace(homeHref), ACTIVATION_REDIRECT_MS);
    return () => clearTimeout(go);
  }, [phase, homeHref, router]);

  const retry = useCallback(() => {
    setConfirmed(null);
    setRound((n) => n + 1);
    setPhase("waiting");
  }, []);

  const loginHref = activationLoginHref(returnPath);
  const product = topup ? topupName(purchase) : purchase?.label;
  const finalStep = topup ? "Ek Kredi" : purchase?.label || "Hesap";
  const unresolved = phase === "unverified" || phase === "failed" || phase === "refunded";

  return (
    <section {...studioScreen(phase === "active" ? 137 : unresolved ? 138 : 136)} className="cp-payact" data-phase={phase} aria-busy={phase === "waiting"}>
      <div className="cp-payact__glow" aria-hidden />

      {phase === "active" || phase === "waiting" ? (
        <span aria-hidden className={phase === "active" ? "v2-gem v2-gem-16" : "v2-gem v2-gem-8"} />
      ) : null}
      <div className="cp-payact__orb" aria-hidden>
        <span className="cp-payact__ring" />
        <span className="cp-payact__core">
          {phase === "active" ? (
            <Check className="cp-payact__core-icon" strokeWidth={3} />
          ) : unresolved ? (
            <CircleHelp className="cp-payact__core-icon" />
          ) : phase === "slow" ? (
            <Clock3 className="cp-payact__core-icon" />
          ) : phase === "signed-out" ? (
            <LogIn className="cp-payact__core-icon" />
          ) : (
            <span className="cp-payact__plus">+</span>
          )}
        </span>
      </div>

      <div className="cp-payact__copy" role="status" aria-live="polite">
        {phase === "waiting" ? (
          <>
            <h1 className="cp-payact__title">{confirmed ? "Banka onayı bekleniyor" : "Ödemen kontrol ediliyor"}</h1>
            <p className="cp-payact__detail">
              {product ? `${product} için tekrar ödeme yapmana gerek yok. ` : null}
              Bu sayfayı açık bırakman yeterli.
            </p>
          </>
        ) : phase === "active" ? (
          <>
            <h1 className="cp-payact__title">
              {!product
                ? "Ödemen onaylandı"
                : forChild
                  ? `${product} öğrencinin hesabında! 🎉`
                  : topup
                    ? `${product} hesabında! 🎉`
                    : `${product} paketin hazır! 🎉`}
            </h1>
            <p className="cp-payact__detail">
              {homeHref !== APP_HOME_PATH ? "Dersine dönmeye hazır olduğunda devam edebilirsin." : topup ? "Ek Kredi süresizdir. Seni kaldığın yere götürüyoruz…" : "Seni hemen uygulamaya götürüyoruz…"}
            </p>
          </>
        ) : phase === "slow" ? (
          <>
            <h1 className="cp-payact__title">{confirmed ? "Banka onayı biraz uzadı" : "Ödeme durumuna ulaşamadık"}</h1>
            <p className="cp-payact__detail">
              Yeniden ödeme yapmadan önce durumu tekrar kontrol et. Onaylanan ödemelerini makbuzlarında görebilirsin.
            </p>
          </>
        ) : phase === "signed-out" ? (
          <>
            <h1 className="cp-payact__title">Ödeme durumunu görmek için giriş yap</h1>
            <p className="cp-payact__detail">Ödemeyi başlattığın hesabı kullan.</p>
          </>
        ) : (
          <>
            <h1 className="cp-payact__title">
              {phase === "refunded" ? "Ödemen iade edildi" : phase === "failed" ? "Ödeme tamamlanmadı" : "Siparişi doğrulayamadık"}
            </h1>
            <p className="cp-payact__detail">
              Hesabındaki makbuzları kontrol et. İşlemi bulamazsan destek ekibine ulaşabilirsin.
            </p>
          </>
        )}
      </div>

      {phase === "waiting" || phase === "active" ? (
        <ol className="cp-payact__steps" aria-label="Ödeme adımları">
          <li className="cp-payact__step is-done">
            <span className="cp-payact__dot" aria-hidden>
              <Check strokeWidth={3} />
            </span>
            Sipariş
          </li>
          <li className={`cp-payact__step ${phase === "active" ? "is-done" : "is-current"}`}>
            <span className="cp-payact__dot" aria-hidden>
              {phase === "active" ? <Check strokeWidth={3} /> : null}
            </span>
            Banka onayı
          </li>
          <li className={`cp-payact__step ${phase === "active" ? "is-done is-plus" : ""}`}>
            <span className="cp-payact__dot" aria-hidden>
              {phase === "active" ? <Check strokeWidth={3} /> : null}
            </span>
            {finalStep}
          </li>
        </ol>
      ) : null}

      {phase === "waiting" ? (
        // Tur başına yeniden çizilir: "Tekrar kontrol et" çubuğu baştan doldurur.
        <div key={round} className="cp-payact__bar" aria-hidden>
          <span />
        </div>
      ) : null}

      <div className="cp-payact__actions">
        {phase === "active" ? (
          <Link href={homeHref} prefetch={false} replace className="cp-payact__btn cp-payact__btn--primary">
            {homeHref === APP_HOME_PATH ? "Hemen başla" : "Derse devam et"}
            <ArrowRight aria-hidden />
          </Link>
        ) : null}

        {phase === "slow" || unresolved ? (
          <>
            {phase === "slow" ? (
              <button type="button" onClick={retry} className="cp-payact__btn cp-payact__btn--primary">
                <RefreshCw aria-hidden />
                Tekrar kontrol et
              </button>
            ) : null}
            <p className="cp-payact__links">
              <Link href="/odemeler">Makbuzlarım</Link>
              <span aria-hidden>·</span>
              <Link href="/destek">Destek</Link>
            </p>
          </>
        ) : null}

        {phase === "signed-out" ? (
          <>
            <Link href={loginHref} className="cp-payact__btn cp-payact__btn--primary">
              Giriş yap
              <ArrowRight aria-hidden />
            </Link>
            <p className="cp-payact__links">
              <Link href="/iletisim">Destek</Link>
            </p>
          </>
        ) : null}
      </div>
    </section>
  );
}
