"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { WELCOME_CTA, WELCOME_CREDITS } from "@/lib/credits/config";
import { isNativeApp, triggerHaptic } from "@/lib/platform/native";

/**
 * Uygulamayı ilk kez açan misafirin karşılaması (4 Aralık 2026, mobil uygulama). Oturumsuz ana sayfa uygulamada kayda
 * gider (`native-payment-policy.ts`); kayıt ve giriş sayfasının üstünde cihaz başına bir kez üç kısa ekran açılır:
 * not yükle → sana özel yol → hediye kredi ile başla. Son ekranda kayıt, giriş ve "Giriş yapmadan örnek dersi incele"
 * (`/ornek`, kredi düşmez). Girişten sonraki seviye ve bildirim akışı ayrı (`native-onboarding.tsx`).
 */

export const GUEST_INTRO_KEY = "cp.native.guest-intro.v1";
const INTRO_PATHS = ["/kayit", "/giris"];

export const GUEST_INTRO_SLIDES = [
  {
    title: "Ders notunu veya fotoğrafını yükle",
    body: "PDF, slayt, Word ya da defter fotoğrafı: konuları senin için çıkaralım.",
  },
  {
    title: "Sana özel ders yolu, test, kart ve sesli tekrarlar kurulsun",
    body: "Sınav tarihine göre her gün sıradaki adım hazır; takıldığın yerde öğretmenine sor.",
  },
  {
    title: `${WELCOME_CREDITS} Kredi Hediye ile hemen başla`,
    body: "Hesabını aç; e-postanı onayladığında hediye kredin bir kez tanımlanır.",
  },
] as const;

export const GUEST_INTRO_COPY = {
  next: "Devam",
  skip: "Geç",
  start: WELCOME_CTA,
  login: "Zaten hesabım var · Giriş yap",
  sample: "Giriş yapmadan örnek dersi incele",
} as const;

function seen(): boolean {
  try {
    return window.localStorage.getItem(GUEST_INTRO_KEY) === "1";
  } catch {
    return true;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(GUEST_INTRO_KEY, "1");
  } catch {
    /* yazılamazsa bir sonraki açılışta yeniden gösterilir */
  }
}

export function NativeGuestIntro() {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!isNativeApp() || !INTRO_PATHS.includes(pathname) || seen()) return;
    setOpen(true);
  }, [pathname]);

  if (!open) return null;
  const slide = GUEST_INTRO_SLIDES[index];
  const last = index === GUEST_INTRO_SLIDES.length - 1;

  const close = (to?: string) => {
    markSeen();
    setOpen(false);
    void triggerHaptic("light");
    if (to && to !== pathname) router.push(to);
  };

  return (
    <div className="cx-guest-intro" role="dialog" aria-modal="true" aria-labelledby="cx-guest-intro-title">
      <div className="cx-guest-intro-top">
        <span className="cx-guest-intro-dots" aria-label={`${index + 1} / ${GUEST_INTRO_SLIDES.length}`}>
          {GUEST_INTRO_SLIDES.map((item, dot) => (
            <span key={item.title} data-active={dot === index || undefined} aria-hidden />
          ))}
        </span>
        {last ? null : (
          <button type="button" className="cx-guest-intro-skip" onClick={() => setIndex(GUEST_INTRO_SLIDES.length - 1)}>
            {GUEST_INTRO_COPY.skip}
          </button>
        )}
      </div>
      <div className="cx-guest-intro-body">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="cx-guest-intro-mark" src="/icon-192.png" alt="" width={72} height={72} />
        <h1 id="cx-guest-intro-title">{slide.title}</h1>
        <p>{slide.body}</p>
      </div>
      <div className="cx-guest-intro-actions">
        {last ? (
          <>
            <button type="button" className="cx-guest-intro-primary" onClick={() => close("/kayit")}>
              {GUEST_INTRO_COPY.start}
            </button>
            <button type="button" className="cx-guest-intro-secondary" onClick={() => close("/giris")}>
              {GUEST_INTRO_COPY.login}
            </button>
            <button type="button" className="cx-guest-intro-link" onClick={() => close("/ornek")}>
              {GUEST_INTRO_COPY.sample}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="cx-guest-intro-primary"
            onClick={() => {
              void triggerHaptic("selection");
              setIndex(index + 1);
            }}
          >
            {GUEST_INTRO_COPY.next}
          </button>
        )}
      </div>
    </div>
  );
}
