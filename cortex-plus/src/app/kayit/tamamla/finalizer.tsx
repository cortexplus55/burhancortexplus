"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { SIGNUP_NEXT_KEY, SIGNUP_STORAGE_KEY, type SignupPayload } from "@/lib/parity/signup";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { planDestination } from "@/lib/platform/guest-plan-transfer";
import { guestHandoffTarget } from "@/lib/documents/guest-handoff";
import { completeSignupWithRetry, SIGNUP_SESSION_MISSING } from "@/lib/auth/finish-signup";
import { StatusScreen } from "@/components/brand/status-screen";
import "@/styles/auth-fields.css";

export function SignupFinalizer() {
  const router = useRouter();
  const started = useRef(false);
  const [message, setMessage] = useState("Birkaç saniye sürer; hazır olunca kendiliğinden açılır.");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    let payload: SignupPayload | null = null;
    try {
      const raw = localStorage.getItem(SIGNUP_STORAGE_KEY);
      if (raw) payload = JSON.parse(raw) as SignupPayload;
    } catch {
      payload = null;
    }

    if (!payload) {
      // Draft may be missing when email is confirmed on another device.
      // Resume via onboarding; middleware sends unauthenticated users to /giris.
      router.replace("/onboarding");
      return;
    }

    (async () => {
      // Yeniden deneme ortak yolda (`finish-signup.ts`, 10 Aralık 2026): uygulamanın kayıt sayfası da kullanır.
      const result = await completeSignupWithRetry(payload!, {
        onRetry: () => {
          setMessage("Oturum senkronize ediliyor…");
          router.refresh();
        },
      });
      if (result.ok) {
        let target = result.redirectTo;
        try {
          const storedNext = localStorage.getItem(SIGNUP_NEXT_KEY);
          // Faz 5 §1.3: açık bir `next` yoksa ve bu sekmede misafirin dosyası bekliyorsa kurulum sihirbazına.
          target = guestHandoffTarget(safeNextPath(storedNext, result.redirectTo), { explicitNext: Boolean(storedNext) });
          localStorage.removeItem(SIGNUP_STORAGE_KEY);
          localStorage.removeItem(SIGNUP_NEXT_KEY);
        } catch {
          /* ignore */
        }
        if (result.linkWarning) toast.warning(result.linkWarning);
        router.replace(planDestination(target));
        router.refresh();
        return;
      }

      if (result.error !== SIGNUP_SESSION_MISSING) {
        setFailed(true);
        setMessage(result.error);
        return;
      }

      setFailed(true);
      setMessage("Oturum açılamadı. Giriş yapıp tekrar dene.");
    })();
  }, [router]);

  // P3 (12 Aralık 2026): sitenin ortak durum ekranı (gerçek logo, tek marka düğmesi); emoji ve ayrı düğme stili yok.
  return (
    <StatusScreen
      title={failed ? "Hesabın hazırlanamadı" : "Hesabın hazırlanıyor"}
      text={message}
      primary={
        failed ? (
          <Link href="/giris" className="cx-status-brand">
            Giriş yap
          </Link>
        ) : (
          <span className="cx-status-wait" role="status" aria-live="polite">
            <span className="cx-status-spinner" aria-hidden />
            <span className="sr-only">{message}</span>
          </span>
        )
      }
      secondary={
        failed ? (
          <Link href="/kayit" className="cx-status-weak">
            Kayıt sayfasına dön
          </Link>
        ) : undefined
      }
    />
  );
}
