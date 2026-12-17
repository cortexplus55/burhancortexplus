"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Mic } from "lucide-react";
import { ASK_BAR_COLLAPSED_LABEL, ASK_BAR_VOICE_LABEL, askBarParts } from "@/lib/mobile/home";
import { triggerHaptic } from "@/lib/platform/native";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { HOME_START_EVENT, HOME_VOICE_EVENT, HOME_VOICE_HREF } from "@/lib/ui/home-events";
import { primeVoiceEngine } from "@/lib/tutor/realtime/voice-playback";
import { useScrollCollapse } from "@/lib/ui/use-scroll-collapse";
import "@/styles/mobile.css";

/** Kökte (`<html>`) yazılan durum: alt çubuk yuvarlağa yer açar (`mobile.css`). Bileşen yokken öznitelik yok. */
export const ASK_BAR_STATE_ATTR = "data-askbar-state";
/**
 * Küçülme / açılma hareketinin süresi (CSS `--cxm-ask-morph` ile aynı) ve hareket boyunca çubuğa konan işaret.
 * 17 Aralık 2026 (ölçüldü, 360 ve 430 px): hareketin ortasında ~35-50 ms boyunca çubuk alt sekmelerin ("Ana Sayfa",
 * "Sınavlar") üstünden geçiyor; o anda sekmeye dokunan öğrenci sohbeti açıyordu, her-tuş taraması da o kareyi
 * yakalayınca düşüyordu. Hareket sürerken çubuk dokunma hedefi değildir (`pointer-events: none`); görünüm aynı.
 */
export const ASK_BAR_MORPH_MS = 280;
export const ASK_BAR_MOVING_ATTR = "data-moving";

/**
 * Soru çubuğu (T-1; 11 Aralık 2026'dan beri kaydırmaya duyarlı, paylaşılan parça). Açıkken alt çubuğun 12 px üstünde
 * cam tepsi: öğretmen halkası, "{Karakter}'{ek} sor ya da konuş", mikrofon. Aşağı kaydırınca 54 px'lik yuvarlağa iner
 * ve alt çubuğun soluna oturur (içinde yalnız halka); yukarı kaydırma, sayfanın başına dönme ya da yuvarlağa dokunma
 * açar. Çubuğa dokunmak yazılı sohbeti, mikrofon her sekmede sesli görüşmeyi açar (öğretmen sohbeti bu sayfada
 * dinler; kimse dinlemiyorsa ana ekrana gidilir: çubuk `?basla=1` ile ilk sözü, mikrofon `?konus=1` ile sesli görüşmeyi
 * açar). Kayan kap pencere değilse `scrollTarget` verilir.
 *
 * Çubuk kabuğun köküne (`.cp-sor-root`) taşınır: içerik alanı kendi yığın bağlamında (z 1) ve alt çubuk (z 40) onun
 * üstünde; çubuk içerikte kalsaydı morph sırasında alt çubuk onun üstüne çizilir, yuvarlağa dokunuşu da yutardı.
 * Sunucu çizimi ve ilk kare çubuğu yerinde çizer (sabit konum: yer değiştirmesi görünmez); kök yoksa yerinde kalır.
 *
 * Yerler: `home` ana ekranın içinden (yukarıdaki taşıma), `shell` kabuğun kendisinden (Sınavlar, hazırlık ekranı,
 * Stüdyo, Kütüphane; `ask-bar-routes.ts`). Kabuktaki çubuk sunucuda da çizilir ve web'de CSS ile gizlidir
 * (`html.cx-native` ilk betikte yazılır: uygulamada ilk karede görünür, sonradan belirmez). Kaydırma dinleyicisi ve
 * kökteki durum yalnız uygulamada.
 */
export function AskBar({
  characterName,
  scrollTarget,
  placement = "home",
}: {
  /** Öğrencinin seçtiği öğretmen karakterinin adı. */
  characterName: string;
  /** Kayan iç kap; verilmezse pencere. */
  scrollTarget?: RefObject<HTMLElement | null>;
  placement?: "home" | "shell";
}) {
  const router = useRouter();
  const barRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const [host, setHost] = useState<Element | null>(null);
  const native = useNativeApp();
  const { collapsed, expand } = useScrollCollapse({ target: scrollTarget, holdRef: barRef, enabled: native });
  const parts = askBarParts(characterName);

  useEffect(() => {
    if (native) document.documentElement.setAttribute(ASK_BAR_STATE_ATTR, collapsed ? "collapsed" : "open");
  }, [native, collapsed]);
  useEffect(() => () => document.documentElement.removeAttribute(ASK_BAR_STATE_ATTR), []);
  // Hareket sürerken çubuk dokunuş almaz (ilk çizimde hareket yok: işaret konmaz). React durumu değil, DOM işareti.
  const settledRef = useRef(false);
  useEffect(() => {
    if (!settledRef.current) {
      settledRef.current = true;
      return;
    }
    const bar = barRef.current;
    if (!bar) return;
    bar.setAttribute(ASK_BAR_MOVING_ATTR, "");
    const timer = window.setTimeout(() => bar.removeAttribute(ASK_BAR_MOVING_ATTR), ASK_BAR_MORPH_MS + 40);
    return () => {
      window.clearTimeout(timer);
      bar.removeAttribute(ASK_BAR_MOVING_ATTR);
    };
  }, [collapsed]);
  useEffect(() => {
    if (placement === "home") setHost(anchorRef.current?.closest(".cp-sor-root") ?? null);
  }, [placement]);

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
  // Mikrofon her sekmede sesli görüşmeyi açar. Ses motoru bu dokunuşta uyanır (iOS sesi ancak dokunuşla başlatır).
  // Sohbet bu sayfadaysa sesli görüşme burada açılır (sesli görüşme yoksa, öğretmen v3 kapalı: yazılı sohbet); sohbet
  // bu sayfada değilse (Sınavlar, hazırlık, Stüdyo, Kütüphane) öğretmen ekranı sesli görüşmeyle açılır.
  const talk = () => {
    primeVoiceEngine();
    const voice = new Event(HOME_VOICE_EVENT, { cancelable: true });
    window.dispatchEvent(voice);
    if (voice.defaultPrevented) return;
    const start = new Event(HOME_START_EVENT, { cancelable: true });
    window.dispatchEvent(start);
    if (!start.defaultPrevented) router.push(HOME_VOICE_HREF);
  };

  const bar = (
    <div ref={barRef} className="cxm-askbar" data-ask-bar data-placement={placement} data-collapsed={collapsed || undefined}>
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
  if (placement === "shell") return bar;
  return (
    <>
      <span ref={anchorRef} hidden />
      {bar}
    </>
  );
}
