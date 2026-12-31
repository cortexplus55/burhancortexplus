"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { parseOrderId } from "@/lib/payments/activation";

const PAYTR = "https://www.paytr.com";
const PREFIX = PAYTR + "/odeme/guvenli/";
const FRAME = "paytriframe";
// PayTR iFrame API v1, iframe-resizer 3.x. Yalnız boyut protokolü.
// Dış betik, içerik okuma, yönlendirme, ödeme sonucu veya keyfi mesaj yok.
const INIT = `[iFrameSizer]${FRAME}:8:false:false:32:true:true:null:bodyOffset:null:null:0:false:child:scroll`;
const MARK = "#odeme-";

function readOrder() {
  const hash = window.location.hash;
  return hash.startsWith(MARK) ? parseOrderId(hash.slice(MARK.length)) : null;
}
function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

/** Yenilemede yalnız sipariş kontrol edilir. PayTR URL'si ve belirteci bellekte kalır. */
export function usePaytrCheckout() {
  const [active, setActive] = useState<{ orderId: string; url: string } | null>(null);
  const restored = useSyncExternalStore(subscribe, readOrder, () => null);
  const busy = useRef(false);

  function open(merchantOid: unknown, iframeUrl: unknown) {
    const orderId = parseOrderId(merchantOid);
    if (!orderId || typeof iframeUrl !== "string" || !iframeUrl.startsWith(PREFIX)) return false;
    const target = new URL(iframeUrl);
    if (target.href !== iframeUrl || !target.href.startsWith(PREFIX) || target.href === PREFIX || target.search || target.hash) return false;
    window.history.replaceState(null, "", MARK + orderId);
    setActive({ orderId, url: iframeUrl });
    return true;
  }

  return { busy, open, orderId: active?.orderId ?? restored, url: active?.url };
}

export function PaytrFrame({ url, parent = false }: { url: string; parent?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [slow, setSlow] = useState(false);

  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    const timeout = window.setTimeout(() => setSlow(true), 8000);
    const receive = (event: MessageEvent) => {
      if (event.origin !== PAYTR || !node.contentWindow || event.source !== node.contentWindow) return;
      const message = event.data;
      if (typeof message !== "string" || message.length > 160) return;
      if (message === "[iFrameResizerChild]Ready") {
        node.contentWindow.postMessage(INIT, PAYTR);
        return;
      }
      const size = /^\[iFrameSizer\]paytriframe:(\d{1,4}(?:\.\d+)?):\d+(?:\.\d+)?:[a-zA-Z][\w -]*$/.exec(message);
      if (!size) return;
      const px = Math.ceil(Number(size[1]));
      if (px < 1 || px > 6000) return;
      clearTimeout(timeout);
      setHeight(px);
    };
    window.addEventListener("message", receive);
    node.parentElement?.scrollIntoView?.({ block: "start" });
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("message", receive);
    };
  }, [url]);

  return (
    <div className="scroll-mt-16">
      <div className="px-3 py-2 text-sm">
        <p role="status">
          {slow && !height
            ? "Formun boyutu doğrulanamadı. Ödeme yaptıysanız tekrar denemeden önce işlem durumunu kontrol edin."
            : "Banka ekranı görünmüyorsa alanı genişletip aşağı kaydırın."}
        </p>
        <button
          type="button"
          className="min-h-11 underline"
          aria-controls={FRAME}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Normal boyuta dön" : "Doğrulama alanını genişlet"}
        </button>
      </div>
      <iframe
        id={FRAME}
        ref={frame}
        title={parent ? "PayTR güvenli ödeme" : "PayTR ödeme formu"}
        src={url}
        allow={parent ? "payment" : undefined}
        className="block w-full rounded-xl border-0 bg-white"
        style={{ height: Math.max(expanded ? 1600 : 440, height ?? 1100) }}
        onLoad={(event) => event.currentTarget.contentWindow?.postMessage(INIT, PAYTR)}
        onError={() => setSlow(true)}
      />
    </div>
  );
}
