import { SignupWizard } from "./signup-wizard";
import { Suspense } from "react";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { WELCOME_GIFT } from "@/lib/billing/free-tier-copy";
import { socialSignInConfig } from "@/lib/auth/sign-in-surface";

export const metadata = pageMetadata({
  title: "Hesap oluştur",
  description:
    `Öğrenci hesabı oluştur; hesabını onaylayınca ${WELCOME_GIFT} ile Cortex Plus'a başla.`,
  path: "/kayit",
});

/** Google ve Apple düğmeleri Supabase'de açık sağlayıcılardan (10 Aralık 2026, `sign-in-surface.ts`). */
export default async function KayitPage() {
  const social = await socialSignInConfig();
  return (
    <Suspense fallback={null}>
      <SignupWizard social={social} />
    </Suspense>
  );
}
