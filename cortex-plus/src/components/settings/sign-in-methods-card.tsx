"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AccountSecurityDialog,
  DialogActions,
  DialogLines,
  ReauthPanel,
} from "@/components/settings/account-security-dialog";
import { appleNativeAvailable, startNativeApple } from "@/lib/auth/apple-native";
import {
  ACCOUNT_SECURITY_COPY,
  accountSecurityMessage,
  istanbulDateTime,
  parseLinkResult,
  type ReauthMethods,
} from "@/lib/auth/account-security-copy";
import { startWebOAuth } from "@/lib/auth/oauth-start";
import { SIGN_IN_METHODS_COPY, type SignInMethodRow } from "@/lib/auth/sign-in-methods";
import { parseSocialProvider, type SocialProvider } from "@/lib/auth/sign-in-providers";
import { startNativeOAuth } from "@/lib/platform/native-auth";
import { useNativeApp } from "@/lib/platform/use-native-app";

/**
 * Ayarlar → "Giriş yöntemleri" (G-3, 10 Aralık 2026; güvenli akış G-4, 11 Aralık 2026). Satırlar sunucuda kurulur
 * (`signInMethodRows`); bu bileşen "Bağla" ve "Kaldır"ı pencerede adım adım yürütür:
 *
 * - Bağla: ne olacağını anlatan pencere → sunucu izin verir (`/api/auth/identity/link-start`) ya da kimlik doğrulaması
 *   ister → sağlayıcının sayfası (web'de sayfa, uygulamada güvenli pencere, iPhone'da Apple'ın kendi sayfası). Dönüş
 *   Ayarlar'da tek satırla söylenir (`?baglama=`).
 * - Kaldır: onay → sunucu kaldırır ya da kimlik doğrulaması / bekleme (24 saatlik kilit) ister.
 * Kimlik doğrulaması aynı pencerede olur; doğrulanınca işlem kendiliğinden sürer. Hata cümleleri tek dosyadan
 * (`account-security-copy.ts`); hiçbir hata öğrenciyi yarım bir durumda bırakmaz.
 */

const RETURN_PATH = "/ayarlar";

/** Yeniden denemenin bir şey değiştirmeyeceği hatalar: pencere yalnız "Tamam" gösterir. */
const TERMINAL_ERRORS = new Set(["daily_limit", "linking_off", "provider_off", "already_linked", "not_linked", "last_method"]);

type Step = "intro" | "reauth" | "redirecting" | "lock" | "done";

type FlowState = {
  mode: "link" | "unlink";
  provider: SocialProvider;
  step: Step;
  methods?: ReauthMethods;
  error?: string | null;
  /** Kilitte: yeni bağlanan yöntem ve kilidin bittiği an. */
  lock?: { provider: SocialProvider; until: string };
  /** Bu pencerede kimlik bir kez doğrulandı (yeniden istenirse döngüye girilmez). */
  verified?: boolean;
};

type Notice = { tone: "success" | "error"; text: string };

type ApiBody = { ok?: boolean; error?: string; methods?: ReauthMethods; until?: string; provider?: string };

async function post(path: string, body: Record<string, unknown>): Promise<{ status: number; body: ApiBody }> {
  try {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: ((await response.json().catch(() => ({}))) ?? {}) as ApiBody };
  } catch {
    return { status: 0, body: { error: "failed" } };
  }
}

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
  const [flow, setFlow] = useState<FlowState | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  // Bağlamanın dönüşü (`?baglama=…&saglayici=…`): tek satırlık sonuç; adres temizlenir (yenileyince tekrar çıkmasın).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = parseLinkResult(params.get("baglama"));
    if (!result) return;
    const provider = parseSocialProvider(params.get("saglayici"));
    // Adres yalnız tarayıcıdan okunabildiği için durum etkide kurulur (sunucu çizimi sonucu bilmez).
    setNotice({ tone: result === "tamam" ? "success" : "error", text: ACCOUNT_SECURITY_COPY.linkResult(result, provider) });
    params.delete("baglama");
    params.delete("saglayici");
    const query = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}#giris-yontemleri`);
  }, []);

  const close = () => {
    setFlow(null);
    setPending(false);
  };

  async function startProvider(provider: SocialProvider): Promise<void> {
    let outcome: string;
    if (!native) {
      outcome = await startWebOAuth(provider, RETURN_PATH, { link: true });
    } else if (provider === "apple" && appleNativeAvailable(appleNative)) {
      outcome = await startNativeApple(RETURN_PATH, { link: true });
      if (outcome === "unavailable") outcome = await startNativeOAuth(provider, RETURN_PATH, { link: true });
    } else {
      outcome = await startNativeOAuth(provider, RETURN_PATH, { link: true });
    }
    // Sayfa sağlayıcıya gidiyor ya da güvenli pencere açıldı: dönüş Ayarlar'a gelir.
    if (outcome === "redirected" || outcome === "opened") return;
    setPending(false);
    if (outcome === "cancelled") {
      close();
      return;
    }
    const error = ACCOUNT_SECURITY_COPY.linkResult(outcome === "taken" ? "baska-hesap" : "olmadi", provider);
    setFlow((current) => current && { ...current, step: outcome === "taken" ? "done" : "intro", error });
  }

  /** Bir isteğin cevabını pencerenin bir sonraki adımına çevirir; işlem sürebilecekse "ok". */
  function settle(current: FlowState, status: number, body: ApiBody): "ok" | "stop" {
    if (status >= 200 && status < 300 && body.ok) return "ok";
    if (body.error === "reauth_required" && body.methods) {
      setFlow(
        current.verified
          ? { ...current, step: "done", error: ACCOUNT_SECURITY_COPY.verifiedAgain }
          : { ...current, step: "reauth", methods: body.methods, error: null },
      );
      return "stop";
    }
    if (body.error === "recent_link_lock" && body.until) {
      const lockProvider = parseSocialProvider(body.provider) ?? current.provider;
      setFlow({ ...current, step: "lock", lock: { provider: lockProvider, until: body.until }, error: null });
      return "stop";
    }
    const message = accountSecurityMessage(status === 0 ? "failed" : body.error);
    setFlow({ ...current, step: body.error && TERMINAL_ERRORS.has(body.error) ? "done" : "intro", error: message });
    return "stop";
  }

  async function proceed(current: FlowState) {
    setPending(true);
    if (current.mode === "link") {
      const result = await post("/api/auth/identity/link-start", { provider: current.provider });
      if (settle(current, result.status, result.body) === "stop") {
        setPending(false);
        return;
      }
      setFlow({ ...current, step: "redirecting", error: null });
      await startProvider(current.provider);
      return;
    }
    const result = await post("/api/auth/identity/unlink", { provider: current.provider });
    setPending(false);
    if (settle(current, result.status, result.body) === "stop") return;
    setFlow(null);
    setNotice({ tone: "success", text: ACCOUNT_SECURITY_COPY.unlinked(current.provider) });
    router.refresh();
  }

  // Uygulamada Google ve Apple bağlamak güvenli pencere ister (`MOBILE_NATIVE_OAUTH`).
  const linkable = (row: SignInMethodRow) => row.canLink && (!native || nativeOAuth);

  const open = (event: React.MouseEvent<HTMLButtonElement>, mode: FlowState["mode"], provider: SocialProvider) => {
    opener.current = event.currentTarget;
    setNotice(null);
    setFlow({ mode, provider, step: "intro" });
  };

  return (
    <div className="cp-set-methods" id="giris-yontemleri" data-testid="sign-in-methods">
      <h3 className="cp-set-methods-title">{SIGN_IN_METHODS_COPY.title}</h3>
      {notice ? (
        <p
          className="cp-set-methods-notice"
          data-tone={notice.tone}
          role={notice.tone === "error" ? "alert" : "status"}
          data-testid="sign-in-methods-notice"
        >
          {notice.text}
        </p>
      ) : null}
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
                    disabled={flow !== null}
                    aria-label={`${row.label}: ${SIGN_IN_METHODS_COPY.unlink}`}
                    onClick={(event) => open(event, "unlink", row.id as SocialProvider)}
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
                disabled={flow !== null}
                aria-label={`${row.label}: ${SIGN_IN_METHODS_COPY.link}`}
                onClick={(event) => open(event, "link", row.id as SocialProvider)}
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

      <AccountSecurityDialog
        open={flow !== null}
        onClose={close}
        pending={pending}
        title={flow ? flowTitle(flow) : ""}
        returnFocusRef={opener}
      >
        {flow ? (
          <FlowBody
            flow={flow}
            pending={pending}
            onProceed={() => void proceed(flow)}
            onVerified={() => {
              const next: FlowState = { ...flow, step: "intro", verified: true, error: null };
              setFlow(next);
              void proceed(next);
            }}
            onClose={close}
          />
        ) : null}
      </AccountSecurityDialog>
    </div>
  );
}

function flowTitle(flow: FlowState): string {
  if (flow.step === "reauth") return ACCOUNT_SECURITY_COPY.reauthTitle;
  if (flow.step === "lock") return ACCOUNT_SECURITY_COPY.lockTitle;
  return flow.mode === "link"
    ? ACCOUNT_SECURITY_COPY.linkTitle(flow.provider)
    : ACCOUNT_SECURITY_COPY.unlinkTitle(flow.provider);
}

function FlowBody({
  flow,
  pending,
  onProceed,
  onVerified,
  onClose,
}: {
  flow: FlowState;
  pending: boolean;
  onProceed: () => void;
  onVerified: () => void;
  onClose: () => void;
}) {
  if (flow.step === "reauth" && flow.methods) {
    return <ReauthPanel methods={flow.methods} onVerified={onVerified} onCancel={onClose} busy={pending} />;
  }
  if (flow.step === "lock" && flow.lock) {
    return (
      <>
        <p className="cx-confirm-text">
          {ACCOUNT_SECURITY_COPY.lockBody(flow.lock.provider, istanbulDateTime(flow.lock.until))}
        </p>
        <DialogActions pending={false} cancelLabel={ACCOUNT_SECURITY_COPY.ok} onCancel={onClose} />
      </>
    );
  }
  if (flow.step === "done") {
    return (
      <>
        <p className="cx-acsec-error" role="alert">
          {flow.error ?? accountSecurityMessage("failed")}
        </p>
        <DialogActions pending={false} cancelLabel={ACCOUNT_SECURITY_COPY.ok} onCancel={onClose} />
      </>
    );
  }
  if (flow.step === "redirecting") {
    return (
      <>
        <p className="cx-confirm-text" role="status">
          {ACCOUNT_SECURITY_COPY.redirecting(flow.provider)} {ACCOUNT_SECURITY_COPY.successLinkNote}
        </p>
        <DialogActions pending={false} cancelLabel={ACCOUNT_SECURITY_COPY.close} onCancel={onClose} />
      </>
    );
  }
  const linking = flow.mode === "link";
  const confirmLabel = linking
    ? pending
      ? ACCOUNT_SECURITY_COPY.redirecting(flow.provider)
      : ACCOUNT_SECURITY_COPY.linkStart
    : pending
      ? ACCOUNT_SECURITY_COPY.unlinkPending
      : ACCOUNT_SECURITY_COPY.unlinkConfirm;
  return (
    <>
      <DialogLines
        lines={linking ? ACCOUNT_SECURITY_COPY.linkLines(flow.provider, null) : ACCOUNT_SECURITY_COPY.unlinkLines(flow.provider)}
      />
      {flow.error ? (
        <p className="cx-acsec-error" role="alert">
          {flow.error}
        </p>
      ) : null}
      <DialogActions
        pending={pending}
        onCancel={onClose}
        confirmLabel={confirmLabel}
        tone={linking ? "brand" : "danger"}
        onConfirm={onProceed}
      />
    </>
  );
}

