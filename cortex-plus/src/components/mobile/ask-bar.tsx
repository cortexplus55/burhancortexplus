"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Mic } from "lucide-react";
import { ASK_BAR_COLLAPSED_LABEL, ASK_BAR_VOICE_LABEL, askBarParts } from "@/lib/mobile/home";
import { triggerHaptic } from "@/lib/platform/native";
import { HOME_START_EVENT, HOME_VOICE_EVENT } from "@/lib/ui/home-events";
import { useScrollCollapse } from "@/lib/ui/use-scroll-collapse";
import "@/styles/mobile.css";

/** Kökte (`<html>`) yazılan durum: alt çubuk yuvarlağa yer açar (`mobile.css`). Bileşen yokken öznitelik yok. */
export const ASK_BAR_STATE_ATTR = "data-askbar-state";

/**
 * Soru çubuğu (T-1; 11 Aralık 2026'dan beri kaydırmaya duyarlı, paylaşılan parça). Açıkken alt çubuğun 12 px üstünde
 * cam tepsi: öğretmen halkası, "{Karakter}'{ek} sor ya da konuş", mikrofon. Aşağı kaydırınca 54 px'lik yuvarlağa iner
 * ve alt çubuğun soluna oturur (içinde yalnız halka); yukarı kaydırma, sayfanın başına dönme ya da yuvarlağa dokunma
 * açar. Çubuğa dokunmak yazılı sohbeti, mikrofon sesli görüşmeyi açar (öğretmen sohbeti bu sayfada dinler; kimse
 * dinlemiyorsa ana ekrana gidilir ve ilk söz orada açılır). Kayan kap pencere değilse `scrollTarget` verilir.
 *
 * Çubuk kabuğun köküne (`.cp-sor-root`) taşınır: içerik alanı kendi yığın bağlamında (z 1) ve alt çubuk (z 40) onun
 * üstünde; çubuk içerikte kalsaydı morph sırasında alt çubuk onun üstüne çizilir, yuvarlağa dokunuşu da yutardı.
 * Sunucu çizimi ve ilk kare çubuğu yerinde çizer (sabit konum: yer değiştirmesi görünmez); kök yoksa yerinde kalır.
 */
export function AskBar({
  characterName,
  scrollTarget,
}: {
  /** Öğrencinin seçtiği öğretmen karakterinin adı. */
  characterName: string;
  /** Kayan iç kap; verilmezse pencere. */
  scrollTarget?: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const barRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const [host, setHost] = useState<Element | null>(null);
  const { collapsed, expand } = useScrollCollapse({ target: scrollTarget, holdRef: barRef });
  const parts = askBarParts(characterName);

  useEffect(() => {
    document.documentElement.setAttribute(ASK_BAR_STATE_ATTR, collapsed ? "collapsed" : "open");
  }, [collapsed]);
  useEffect(() => () => document.documentElement.removeAttribute(ASK_BAR_STATE_ATTR), []);
  useEffect(() => {
    setHost(anchorRef.current?.closest(".cp-sor-root") ?? null);
  }, []);

  const ask = () => {
    const event = new Event(HOME_START_EVENT, { cancelable: true });
    window.dispatchEvent(event);
    if (!event.defaultPrevented) router.push("/ogretmen?basla=1");
  };
  const main = () => {
    // Küçülürken titreşim yok; yalnız yuvarlağa dokunulunca hafif bir vuruş.
    if (collapsed) {
      void triggerHaptic("light");
      expand();
    }
    ask();
  };
  const talk = () => {
    const event = new Event(HOME_VOICE_EVENT, { cancelable: true });
    window.dispatchEvent(event);
    if (!event.defaultPrevented) ask();
  };

  const bar = (
    <div ref={barRef} className="cxm-askbar" data-ask-bar data-collapsed={collapsed || undefined}>
      <button type="button" className="cxm-askbar-main" aria-label={collapsed ? ASK_BAR_COLLAPSED_LABEL : undefined} onClick={main}>
        <span className="cxm-askbar-ring" aria-hidden />
        <span className="cxm-askbar-text">
          <strong>{parts.name}</strong>
          {parts.rest}
        </span>
      </button>
      <button type="button" className="cxm-askbar-mic" aria-label={ASK_BAR_VOICE_LABEL} inert={collapsed} onClick={talk}>
        <Mic aria-hidden />
      </button>
    </div>
  );
  if (host) return createPortal(bar, host);
  return (
    <>
      <span ref={anchorRef} hidden />
      {bar}
    </>
  );
}
