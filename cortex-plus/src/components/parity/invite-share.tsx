"use client";

import { useEffect, useState } from "react";
import { studioScreen } from "@/lib/studio-screen";
import { toast } from "sonner";

export function InviteShare({
  url,
  code,
  qr,
}: {
  url: string;
  code: string;
  /** Sunucuda uretilen data URI -- token dis servise gitmez. */
  qr: string;
}) {
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
  }, []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Davet bağlantısı kopyalandı.");
    } catch {
      toast.error("Kopyalanamadı. Davet bilgilerini açıp bağlantıyı elle kopyalayabilirsin.");
    }
  }

  async function shareLink() {
    try {
      await navigator.share({ title: "CortexPlus daveti", url });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      toast.error("Paylaşım açılamadı. Davet bilgilerinden bağlantıyı kopyalayabilirsin.");
    }
  }

  return (
    <div {...studioScreen(148)} className="cp-invite-card">
      <span className="v2-gem v2-gem-12" aria-hidden />
      <h1 className="cx-page-title">Birlikte <em>çalışın.</em></h1>
      <p>Davetini göndereceğin arkadaşını sen seç.</p>
      <span className="v2-invite-ready">Bağlantın hazır</span>
      <button type="button" className="cp-upload-pick" onClick={canShare ? shareLink : copyLink}>
        {canShare ? "Daveti paylaş" : "Bağlantıyı kopyala"}
      </button>
      <details>
        <summary className="min-h-11 cursor-pointer py-3">Davet bilgileri ve QR kodu</summary>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="Davet QR kodu" width={200} height={200} />
        <p className="cp-invite-code">{code}</p>
        <p className="cp-upload-hint break-all">{url}</p>
        {canShare ? (
          <button type="button" className="cp-upload-pick" onClick={copyLink}>Bağlantıyı kopyala</button>
        ) : null}
      </details>
    </div>
  );
}
