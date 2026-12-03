import { SignupWizard } from "./signup-wizard";
import { Suspense } from "react";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { WELCOME_GIFT } from "@/lib/billing/free-tier-copy";

export const metadata = pageMetadata({
  title: "Hesap oluştur",
  description:
    `Öğrenci hesabı oluştur; hesabını onaylayınca ${WELCOME_GIFT} ile Cortex Plus'a başla.`,
  path: "/kayit",
});

export default function KayitPage() {
  return (
    <Suspense fallback={null}>
      <SignupWizard />
    </Suspense>
  );
}
