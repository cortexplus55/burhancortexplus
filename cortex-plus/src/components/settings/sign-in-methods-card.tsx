"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { appleNativeAvailable, startNativeApple } from "@/lib/auth/apple-native";
import { startWebOAuth } from "@/lib/auth/oauth-start";
import {
  SIGN_IN_METHODS_COPY,
  type SignInMethodRow,
} from "@/lib/auth/sign-in-methods";
import type { SocialProvider } from "@/lib/auth/sign-in-providers";
import { startNativeOAuth } from "@/lib/platform/native-auth";
import { useNativeApp } from "@/lib/platform/use-native-app";

/**
 * Ayarlar → "Giriş yöntemleri" (10 Aralık 2026, G-3). Satırlar sunucuda kurulur (`signInMethodRows`); bu bileşen yalnız
 * "Bağla" ve "Kaldır"ı yürütür. Bağlama girişle aynı yoldan döner (`/auth/callback?next=/ayarlar`): web'de sayfa
 * sağlayıcıya gider, uygulamada güvenli pencere, iPhone'da Apple için sistemin kendi sayfası (anahtar açıksa).
 */

const RETURN_PATH = "/ayarlar";

export function SignInMethodsCard({
  rows,
  nativeOAuth,
  appleNative,
}: {
  rows: SignInMethodRow[];
  nativeOAuth: boolean;
  appleNative: boolean;
}) {
  const router = useRouter();
  const native = useNativeApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<SignInMethodRow | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  async function link(provider: SocialProvider) {
    setError(null);
    setBusy(provider);
    let outcome: string;
    if (!native) {
      outcome = await startWebOAuth(provider, RETURN_PATH, { link: true });
    } else if (provider === "apple" && appleNativeAvailable(appleNative)) {
      outcome = await startNativeApple(RETURN_PATH, { link: true });
      if (outcome === "unavailable") outcome = await startNativeOAuth(provider, RETURN_PATH, { link: true });
    } else {
      outcome = await startNativeOAuth(provider, RETURN_PATH, { link: true });
    }
    if (outcome === "redirected") return;
    setBusy(null);
    if (outcome === "failed" || outcome === "unavailable") setError(SIGN_IN_METHODS_COPY.failed);
  }

  async function unlink(row: SignInMethodRow) {
    setBusy(row.id);
    setError(null);
    try {
      const response = await fetch("/api/auth/identity/unlink", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider: row.id }),
      });
      if (!response.ok) throw new Error(String(response.status));
      setConfirm(null);
      router.refresh();
    } catch {
      setError(SIGN_IN_METHODS_COPY.failed);
      setConfirm(null);
    } finally {
      setBusy(null);
    }
  }

  // Uygulamada Google ve Apple bağlamak güvenli pencere ister (`MOBILE_NATIVE_OAUTH`).
  const linkable = (row: SignInMethodRow) => row.canLink && (!native || nativeOAuth);

  return (
    <div className="cp-set-methods" data-testid="sign-in-methods">
      <h3 className="cp-set-methods-title">{SIGN_IN_METHODS_COPY.title}</h3>
      <ul>
        {rows.map((row) => (
          <li key={row.id} data-method={row.id} data-linked={row.linked || undefined}>
            <span className="cp-set-methods-text">
              <strong>{row.label}</strong>
              {row.detail ? <span>{row.detail}</span> : null}
            </span>
            {row.linked ? (
              <span className="cp-set-methods-actions">
                <span className="cp-set-methods-badge">{SIGN_IN_METHODS_COPY.linked}</span>
                {row.canUnlink ? (
                  <button
                    type="button"
                    className="cp-set-inline-link"
                    disabled={busy !== null}
                    aria-label={`${row.label}: ${SIGN_IN_METHODS_COPY.unlink}`}
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                      setConfirm(row);
                    }}
                  >
                    {SIGN_IN_METHODS_COPY.unlink}
                  </button>
                ) : null}
              </span>
            ) : row.id === "email" ? (
              <Link className="cp-set-inline-link" href="/sifremi-unuttum">
                {SIGN_IN_METHODS_COPY.setPassword}
              </Link>
            ) : linkable(row) ? (
              <button
                type="button"
                className="cp-set-inline-link"
                disabled={busy !== null}
                aria-busy={busy === row.id || undefined}
                aria-label={`${row.label}: ${SIGN_IN_METHODS_COPY.link}`}
                onClick={() => void link(row.id as SocialProvider)}
              >
                {SIGN_IN_METHODS_COPY.link}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {rows.filter((row) => row.linked).length === 1 && rows.some(linkable) ? (
        <p className="cp-set-methods-note">{SIGN_IN_METHODS_COPY.lastMethod}</p>
      ) : null}
      {error ? (
        <p className="cp-set-methods-error" role="alert">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={confirm ? SIGN_IN_METHODS_COPY.confirmTitle(confirm.label) : ""}
        description={confirm ? SIGN_IN_METHODS_COPY.confirmBody(confirm.label) : ""}
        confirmLabel={SIGN_IN_METHODS_COPY.unlink}
        pendingLabel="Kaldırılıyor…"
        pending={confirm !== null && busy === confirm.id}
        onConfirm={() => {
          if (confirm) void unlink(confirm);
        }}
        returnFocusRef={opener}
      />
    </div>
  );
}
