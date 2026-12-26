"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";

/**
 * "📩 Hesabını güvenceye almak için e-postanı doğrula" şeridi (31 Ekim 2026, Paket J1 #1).
 *
 * Kayıt artık doğrulama ekranında beklemiyor; doğrulanmamış hesap (`app_metadata.email_unverified`) içeride bu
 * şeridi görür. Bayrak oturum belirtecinde de durur: belirteç bayrak taşımıyorsa ağ isteği yok (öğrencilerin
 * çoğu). Taşıyorsa doğrulama sonrası bayat kalmış olabilir: bir kez taze kullanıcıya bakılır.
 * Doğrulama bağlantısından dönüşte (`?eposta=dogrulandi`) oturum tazelenir ve şerit kalkar. Adres `window`dan okunur:
 * `useSearchParams` kabukta Suspense sınırı isterdi (AGENTS.md: bu projede sayfayı boşaltıyor).
 */
export function EmailVerifyBanner({
  preview = false,
  initialUnverified = false,
}: { preview?: boolean; initialUnverified?: boolean } = {}) {
  // `preview`: yalnız uçtan uca fikstür (`/e2e/paket-j`); oturum okunmadan şerit çizilir.
  const [unverified, setUnverified] = useState(preview || initialUnverified);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    const supabase = createClient();
    const result = new URLSearchParams(window.location.search).get("eposta");
    (async () => {
      if (result === "dogrulandi") {
        await supabase.auth.refreshSession().catch(() => null);
        toast.success("E-postan doğrulandı. Teşekkürler!");
      } else if (result === "gecersiz") {
        toast.error("Doğrulama bağlantısının süresi geçmiş ya da bozuk. Şeritten yenisini isteyebilirsin.");
      }
      const { data } = await supabase.auth.getSession();
      if (data.session?.user.app_metadata?.email_unverified !== true && !initialUnverified) {
        if (!cancelled) setUnverified(false);
        return;
      }
      const { data: fresh } = await supabase.auth.getUser();
      const still = fresh.user?.app_metadata?.email_unverified === true;
      if (!cancelled) setUnverified(still);
      // Belirteç bayat (doğrulama başka sekmede ya da cihazda yapıldı): bir kez tazele ki sonraki sayfalar da temiz gelsin.
      if (fresh.user && !still && data.session?.user.app_metadata?.email_unverified === true && result !== "dogrulandi") {
        await supabase.auth.refreshSession().catch(() => null);
      }
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [preview, initialUnverified]);

  if (!unverified) return null;

  async function resend() {
    if (sending) return;
    setSending(true);
    try {
      const response = await fetch("/api/auth/eposta-dogrula/gonder", { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { error?: string; verified?: boolean };
      if (body.verified) {
        setUnverified(false);
        return;
      }
      if (!response.ok) {
        toast.error(response.status === 429 ? "Az önce gönderdik; birkaç dakika sonra tekrar dene." : body.error ?? "Gönderilemedi.");
        return;
      }
      toast.success("Doğrulama bağlantısını e-postana gönderdik. Gereksiz klasörüne de bak.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div {...studioScreen(114)} className="cp-verify-bar" role="status">
      <span>📩 Hesabını güvenceye almak için e-postanı doğrula.</span>
      <button type="button" className="cp-verify-bar-action" onClick={() => void resend()} disabled={sending}>
        {sending ? "Gönderiliyor…" : "Tekrar gönder"}
      </button>
    </div>
  );
}
