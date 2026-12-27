"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Eye, EyeOff, X } from "lucide-react";
import {
  ACCOUNT_SECURITY_COPY,
  accountSecurityMessage,
  wrongCodeMessage,
  type ReauthMethods,
} from "@/lib/auth/account-security-copy";
import "@/styles/confirm-dialog.css";
import "@/styles/account-security.css";

/**
 * Giriş yöntemlerinin penceresi (11 Aralık 2026, G-4): bilgilendirme, kimlik doğrulama ve sonuç aynı pencerede, adım
 * adım. Odak pencerenin içinde kalır; Escape ve "Vazgeç" kapatır (işlem sürerken kapanmaz); kapanınca odak pencereyi
 * açan düğmeye döner. Dışarıya dokunmak kapatmaz (yazılan şifre ya da kod kaybolmasın).
 */
export function AccountSecurityDialog({
  open,
  onClose,
  pending,
  title,
  children,
  returnFocusRef,
}: {
  open: boolean;
  onClose: () => void;
  pending: boolean;
  title: string;
  children: ReactNode;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  return (
    <Dialog.Root
      open={open}
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="cx-confirm-backdrop" />
        <Dialog.Popup className="cx-confirm cx-acsec" finalFocus={returnFocusRef} data-account-security-dialog>
          <div className="cx-confirm-head">
            <Dialog.Title className="cx-confirm-title">{title}</Dialog.Title>
            <Dialog.Close
              className="cx-confirm-close cx-glass"
              aria-label={ACCOUNT_SECURITY_COPY.close}
              aria-disabled={pending || undefined}
            >
              <X aria-hidden />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function DialogLines({ lines }: { lines: readonly string[] }) {
  return (
    <div className="cx-confirm-text">
      {lines.map((line) => (
        <span key={line} className="cx-confirm-line">
          {line}
        </span>
      ))}
    </div>
  );
}

export function DialogActions({
  cancelLabel = ACCOUNT_SECURITY_COPY.cancel,
  onCancel,
  confirmLabel,
  onConfirm,
  pending,
  tone,
  confirmRef,
}: {
  cancelLabel?: string;
  onCancel?: () => void;
  confirmLabel?: string;
  onConfirm?: () => void;
  pending: boolean;
  tone?: "danger" | "brand";
  confirmRef?: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <div className="cx-confirm-actions">
      {onCancel ? (
        <button
          type="button"
          className="cx-confirm-btn"
          aria-disabled={pending || undefined}
          onClick={() => {
            if (!pending) onCancel();
          }}
        >
          {cancelLabel}
        </button>
      ) : null}
      {confirmLabel && onConfirm ? (
        <button
          ref={confirmRef}
          type="button"
          className="cx-confirm-btn"
          data-tone={tone}
          aria-disabled={pending || undefined}
          aria-busy={pending || undefined}
          onClick={() => {
            if (!pending) onConfirm();
          }}
        >
          {confirmLabel}
        </button>
      ) : null}
    </div>
  );
}

type ReauthResponse = { ok?: boolean; error?: string; remaining?: number | null; resendIn?: number; retryIn?: number | null };

async function postReauth(body: Record<string, unknown>): Promise<{ status: number; body: ReauthResponse }> {
  try {
    const response = await fetch("/api/auth/reauth", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: ((await response.json().catch(() => ({}))) ?? {}) as ReauthResponse };
  } catch {
    return { status: 0, body: { error: "failed" } };
  }
}

/**
 * Kimlik doğrulama adımı: şifre (şifreyle açılmış hesapta) ya da e-postaya gelen 6 haneli kod. Başarıda `onVerified`
 * çağrılır; çağıran yarıda kalan işlemi kendiliğinden sürdürür.
 */
export function ReauthPanel({
  methods,
  onVerified,
  onCancel,
  busy,
  reason,
}: {
  reason?: string;
  methods: ReauthMethods;
  onVerified: () => void;
  onCancel: () => void;
  /** Doğrulamadan sonraki işlem sürüyor. */
  busy: boolean;
}) {
  const [mode, setMode] = useState<"password" | "code">(methods.password ? "password" : "code");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const errorId = useId();
  const fieldId = useId();
  const working = pending || busy;

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    fieldRef.current?.focus();
  }, [mode, codeSent]);

  if (!methods.password && !methods.code) {
    return (
      <>
        <p className="cx-confirm-text">{ACCOUNT_SECURITY_COPY.noMethod}</p>
        <DialogActions pending={false} cancelLabel={ACCOUNT_SECURITY_COPY.ok} onCancel={onCancel} />
      </>
    );
  }

  const fail = (message: string) => {
    setError(message);
    window.setTimeout(() => fieldRef.current?.focus(), 0);
  };

  async function sendCode() {
    if (working) return;
    setPending(true);
    setError(null);
    const result = await postReauth({ method: "send_code" });
    setPending(false);
    if (result.body.ok) {
      setCodeSent(true);
      setCode("");
      setResendIn(result.body.resendIn ?? 30);
      return;
    }
    if (result.body.error === "code_limit" && typeof result.body.retryIn === "number" && result.body.retryIn <= 60) {
      setCodeSent(true);
      setResendIn(result.body.retryIn);
      return;
    }
    fail(accountSecurityMessage(result.status === 0 ? "failed" : result.body.error));
  }

  async function submit() {
    if (working) return;
    setError(null);
    if (mode === "password") {
      if (!password) return fail(ACCOUNT_SECURITY_COPY.passwordRequired);
      setPending(true);
      const result = await postReauth({ method: "password", password });
      setPending(false);
      if (result.body.ok) {
        setPassword("");
        onVerified();
        return;
      }
      return fail(accountSecurityMessage(result.status === 0 ? "failed" : result.body.error));
    }
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) return fail(ACCOUNT_SECURITY_COPY.codeRequired);
    setPending(true);
    const result = await postReauth({ method: "code", code: digits });
    setPending(false);
    if (result.body.ok) {
      setCode("");
      onVerified();
      return;
    }
    if (result.body.error === "wrong_code") return fail(wrongCodeMessage(result.body.remaining));
    return fail(accountSecurityMessage(result.status === 0 ? "failed" : result.body.error));
  }

  return (
    <form
      className="cx-acsec-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === "code" && !codeSent) void sendCode();
        else void submit();
      }}
    >
      <p className="cx-confirm-text">{reason ?? ACCOUNT_SECURITY_COPY.reauthWhy}</p>
      {mode === "password" ? (
        <>
          <p className="cx-acsec-lead">{ACCOUNT_SECURITY_COPY.passwordLead}</p>
          <label className="cx-acsec-label" htmlFor={fieldId}>
            {ACCOUNT_SECURITY_COPY.passwordLabel}
          </label>
          <div className="cx-acsec-field">
            <input
              ref={fieldRef}
              id={fieldId}
              className="cx-acsec-input"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              maxLength={200}
            />
            <button
              type="button"
              className="cx-acsec-eye"
              aria-label={showPassword ? ACCOUNT_SECURITY_COPY.hidePassword : ACCOUNT_SECURITY_COPY.showPassword}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </button>
          </div>
        </>
      ) : codeSent ? (
        <>
          <p className="cx-acsec-lead" role="status">
            {ACCOUNT_SECURITY_COPY.codeSent(methods.emailHint)}
          </p>
          <label className="cx-acsec-label" htmlFor={fieldId}>
            {ACCOUNT_SECURITY_COPY.codeLabel}
          </label>
          <div className="cx-acsec-field">
            <input
              ref={fieldRef}
              id={fieldId}
              className="cx-acsec-input cx-acsec-input--code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/[^\d ]/g, ""))}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
            />
          </div>
          <p className="cx-acsec-hint">{ACCOUNT_SECURITY_COPY.codeSpam}</p>
        </>
      ) : (
        <p className="cx-acsec-lead">{ACCOUNT_SECURITY_COPY.codeLead(methods.emailHint)}</p>
      )}
      {error ? (
        <p id={errorId} className="cx-acsec-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="cx-confirm-actions">
        <button
          type="button"
          className="cx-confirm-btn"
          aria-disabled={working || undefined}
          onClick={() => {
            if (!working) onCancel();
          }}
        >
          {ACCOUNT_SECURITY_COPY.cancel}
        </button>
        <button type="submit" className="cx-confirm-btn" data-tone="brand" aria-disabled={working || undefined} aria-busy={working || undefined}>
          {mode === "code" && !codeSent
            ? pending
              ? ACCOUNT_SECURITY_COPY.sendingCode
              : ACCOUNT_SECURITY_COPY.sendCode
            : working
              ? ACCOUNT_SECURITY_COPY.verifying
              : ACCOUNT_SECURITY_COPY.verify}
        </button>
      </div>
      <div className="cx-acsec-alt">
        {mode === "code" && codeSent ? (
          <button
            type="button"
            className="cx-acsec-link"
            aria-disabled={resendIn > 0 || working || undefined}
            onClick={() => {
              if (resendIn <= 0 && !working) void sendCode();
            }}
          >
            {resendIn > 0 ? ACCOUNT_SECURITY_COPY.resendIn(resendIn) : ACCOUNT_SECURITY_COPY.resend}
          </button>
        ) : null}
        {mode === "password" && methods.code ? (
          <button
            type="button"
            className="cx-acsec-link"
            onClick={() => {
              setError(null);
              setMode("code");
            }}
          >
            {ACCOUNT_SECURITY_COPY.useCodeInstead}
          </button>
        ) : null}
        {mode === "code" && methods.password ? (
          <button
            type="button"
            className="cx-acsec-link"
            onClick={() => {
              setError(null);
              setMode("password");
            }}
          >
            {ACCOUNT_SECURITY_COPY.usePasswordInstead}
          </button>
        ) : null}
      </div>
    </form>
  );
}
