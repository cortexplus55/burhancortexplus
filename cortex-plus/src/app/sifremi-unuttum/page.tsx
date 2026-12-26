"use client";

import Link from "next/link";
import { useState } from "react";
import { PremiumAuthShell } from "@/components/layout/premium-auth-shell";
import { toast } from "sonner";

export default function SifremiUnuttumPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  // Hesap Google ya da Apple ile açılmışsa (şifresi yok) bunu da söyleriz (10 Aralık 2026; giriş ipucuyla aynı uç).
  const [providerHint, setProviderHint] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      // Bağlantı bizim posta hattımızdan (Resend) gider (8 Kasım 2026): Supabase'in kendi e-postası gelmiyordu ve
      // yedek olarak ona düşmek öğrenciyi "gönderdik" cümlesiyle bekletiyordu. Uç düşerse nedeni söylenir.
      const response = await fetch("/api/auth/sifre-sifirla", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      }).catch(() => null);
      if (response?.ok) {
        setSent(true);
        void fetch("/api/auth/giris-ipucu", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        })
          .then((hint) => (hint.ok ? (hint.json() as Promise<{ hint?: string | null }>) : null))
          .then((body) => setProviderHint(body?.hint ?? null))
          .catch(() => undefined);
      } else if (response?.status === 429) {
        toast.error("Çok sık denendi. Biraz bekleyip yeniden dene.");
      } else if (response?.status === 400) {
        toast.error("Geçerli bir e-posta adresi yaz.");
      } else {
        toast.error("Şu an gönderilemedi. Birkaç dakika sonra yeniden dene.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <PremiumAuthShell studioId={112}
      title="Şifremi unuttum"
      subtitle="E-posta adresini gir; hesabın varsa sıfırlama bağlantısı gönderilir."
    >
      {sent ? (
        <p className="text-sm leading-relaxed text-[var(--cpx-muted)]">
          Girdiğin adrese ait bir hesap varsa şifre sıfırlama bağlantısını
          gönderdik. Gelen kutunu ve spam klasörünü kontrol et.
        </p>
      ) : null}
      {sent && providerHint ? (
        <p role="status" className="mt-3 rounded-xl border border-[var(--cpx-border)] px-4 py-3 text-sm text-[var(--cpx-muted)]">
          {providerHint}
        </p>
      ) : null}
      {sent ? null : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium text-[var(--cpx-muted)]">
              E-posta
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              className="cortex-premium-input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <button type="submit" disabled={loading} aria-busy={loading} className="cortex-premium-btn-primary">
            {loading ? "Gönderiliyor…" : "Sıfırlama bağlantısı gönder"}
          </button>
        </form>
      )}
      <p className="mt-4 text-center text-sm text-[var(--cpx-muted)]">
        <Link href="/giris" className="text-[var(--cpx-gold-hover)] underline">
          Girişe dön
        </Link>
      </p>
    </PremiumAuthShell>
  );
}
