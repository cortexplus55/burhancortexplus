import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { EmailChangeCard } from "@/components/profile/email-change-card";
import { SignInMethodsCard } from "@/components/settings/sign-in-methods-card";
import { SectionCard } from "@/components/ui-kit/empty-state";
import { signInMethodRows } from "@/lib/auth/sign-in-methods";
import "@/styles/parity-shell.css";

export const dynamic = "force-dynamic";

/**
 * /ayarlar kartları (giriş gerektirmeden): uzun adres 320 px'te sayfayı kaydırmamalı. G-3 (10 Aralık 2026): "Giriş
 * yöntemleri" `?durum=tek` (yalnız Apple, gizli e-posta; bağlama açık), `?durum=iki` (e-posta + Google; bağlama açık),
 * `?durum=kapali` (bağlama kapalı: yalnız liste).
 */
const STATES = {
  tek: { providers: ["apple"], email: "x7k2m9@privaterelay.appleid.com", manualLinking: true },
  iki: { providers: ["email", "google"], email: "elif.kaya@example.com", manualLinking: true },
  kapali: { providers: ["email", "google"], email: "elif.kaya@example.com", manualLinking: false },
} as const;

export default async function E2eAyarlarPage({ searchParams }: { searchParams: Promise<{ durum?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const { durum } = await searchParams;
  const state = STATES[(durum ?? "iki") as keyof typeof STATES] ?? STATES.iki;
  const rows = signInMethodRows({
    identities: state.providers.map((provider) => ({
      provider,
      identity_data: { email: provider === "apple" ? state.email : "elif.kaya@example.com" },
    })),
    email: state.email,
    manualLinking: state.manualLinking,
    enabled: { google: true, apple: true },
  });
  return (
    <div className="cs-app cp-sor-root">
      <main className="cp-sor-main">
        <div className="cp-page">
          <div className="cp-page-head">
            <h1 className="cp-page-title">Ayarlar</h1>
          </div>
          <div className="space-y-6">
      <SectionCard title="E-posta ve şifre" description="Giriş yaptığın adres ve şifren.">
        <EmailChangeCard
          email="cok-uzun-bir-ogrenci-adresi+deneme12345@ornek-alan-adi.com.tr"
          pendingEmail={null}
          hasPasswordLogin
        />
      </SectionCard>
      <SectionCard title="Giriş ve güvenlik" description="Giriş yaptığın yöntemler.">
        <SignInMethodsCard rows={rows} nativeOAuth={false} appleNative={false} />
      </SectionCard>
          </div>
        </div>
      </main>
    </div>
  );
}
