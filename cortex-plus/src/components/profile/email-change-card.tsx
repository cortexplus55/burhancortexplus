"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth/messages";
import { displayEmail } from "@/lib/auth/apple-relay";

/**
 * E-posta adresi ve değiştirme.
 *
 * Değişiklik Supabase'in güvenli akışıyla: panelde "Secure email change"
 * açık (29 Eylül 2026'da bakıldı), yani hem eski hem yeni adrese onay
 * bağlantısı gidiyor ve ikisi de açılmadan adres değişmiyor. Metin bunu
 * söylüyor; tek bağlantı yeter demek öğrenciyi yarım bir değişiklikle
 * bırakırdı.
 *
 * Google ile açılmış hesapta form yok: giriş adresi Google hesabından
 * geliyor, burada değiştirmek iki farklı adresli bir hesap bırakırdı.
 *
 * Apple (10 Aralık 2026): aynı kural; "E-postamı Gizle" aktarım adresi ham gösterilmez ("Apple ile gizlenen e-posta").
 */
export function EmailChangeCard({
  email,
  pendingEmail,
  hasPasswordLogin,
  signInProvider = "google",
}: {
  email: string | null;
  pendingEmail: string | null;
  hasPasswordLogin: boolean;
  /** Şifresiz hesabın sağlayıcısı (Google ya da Apple). */
  signInProvider?: "google" | "apple" | null;
}) {
  const providerName = signInProvider === "apple" ? "Apple" : "Google";
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(pendingEmail);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const next = value.trim().toLowerCase();
    if (!next || next === email?.toLowerCase()) {
      toast.error("Şu anki adresinden farklı bir e-posta yaz.");
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser(
        { email: next },
        { emailRedirectTo: `${window.location.origin}/auth/confirm?next=/ayarlar` },
      );
      if (error) {
        toast.error(authErrorMessage(error));
        return;
      }
      setSentTo(next);
      setEditing(false);
      setValue("");
      toast.success("Onay bağlantıları gönderildi.");
    } catch {
      // Ağ hatasında düğme kilitli kalmasın (finally).
      toast.error(authErrorMessage(null));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <p>
        E-posta: <strong className="break-all">{displayEmail(email) ?? "—"}</strong>
      </p>

      {sentTo ? (
        <p className="rounded-lg border border-[var(--cp-border)] p-3 text-[var(--cp-muted)]" role="status">
          <strong className="text-[var(--cp-text)]">{sentTo}</strong> adresine geçiş bekliyor. İki onay bağlantısı
          gönderdik: biri şu anki adresine, biri yeni adresine. İkisini de açınca değişiklik tamamlanır; o zamana
          kadar girişin şu anki adresinle devam eder.
        </p>
      ) : null}

      {!hasPasswordLogin ? (
        <p className="text-[var(--cp-muted)]">
          {providerName} ile giriş yapıyorsun; adresin {providerName} hesabından geliyor. Adresi {providerName} hesabında
          değiştirebilirsin.
        </p>
      ) : editing ? (
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <label htmlFor="new-email" className="sr-only">
            Yeni e-posta
          </label>
          <input
            id="new-email"
            type="email"
            required
            autoComplete="email"
            placeholder="yeni@adres.com"
            className="min-w-0 flex-1 rounded-lg border border-[var(--cp-border)] bg-transparent px-3 py-2"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <button type="submit" disabled={busy} className="rounded-full border border-[var(--cp-border)] px-4 py-2 font-medium">
            {busy ? "Gönderiliyor…" : "Onay bağlantısı gönder"}
          </button>
          <button type="button" className="px-2 py-2 text-[var(--cp-muted)]" onClick={() => setEditing(false)}>
            Vazgeç
          </button>
        </form>
      ) : (
        <button type="button" className="inline-flex min-h-10 items-center rounded-full border border-[var(--cp-border)] px-4 font-medium hover:border-[var(--c-action)]" onClick={() => setEditing(true)}>
          E-posta adresini değiştir
        </button>
      )}

      <p>
        <Link href="/sifre-yenile" className="inline-flex min-h-10 items-center rounded-full border border-[var(--cp-border)] px-4 font-medium hover:border-[var(--c-action)]">
          {hasPasswordLogin ? "Şifreni değiştir" : "Şifre belirle"}
        </Link>
      </p>
    </div>
  );
}
