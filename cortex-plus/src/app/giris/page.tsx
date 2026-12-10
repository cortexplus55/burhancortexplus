import { Suspense } from "react";
import GirisPage from "./giris-inner";
import { socialSignInConfig } from "@/lib/auth/sign-in-surface";

/**
 * Giriş sayfası. Supabase'de açık giriş sağlayıcıları (Google, Apple) sunucuda okunur ve sayfaya prop olarak gider
 * (10 Aralık 2026, `sign-in-surface.ts`); sayfa durağan kalır, düzen dosyasıyla 60 sn'de bir tazelenir.
 */
export default async function Page() {
  const social = await socialSignInConfig();
  return (
    <Suspense fallback={<div className="p-8">Yükleniyor…</div>}>
      <GirisPage social={social} />
    </Suspense>
  );
}
