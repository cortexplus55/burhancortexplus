import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import GirisPage from "@/app/giris/giris-inner";
import { SignupWizard } from "@/app/kayit/signup-wizard";
import { UiScope } from "@/lib/ui-v2/scope";
import type { SocialSignInConfig } from "@/lib/auth/sign-in-providers";
import "@/styles/ui-v2-giris.css";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (Faz 12B): giriş ve kayıt formu, `?ui=v2` ile `ui.v2.giris` sarmalayıcısıyla. Gerçek /giris ve
 * /kayit durağan (bayrak yerelde yalnız `UI_V2` ortam değişkeniyle açılır); yeni görünüm burada sınanır.
 * `?sayfa=kayit` kayıt sihirbazını çizer. Google ve Apple (10 Aralık 2026): `?saglayici=google,apple` Supabase'de açık
 * sağlayıcıların yerine geçer (verilmezse bilinmiyor sayılır), `?uygulama=1` `MOBILE_NATIVE_OAUTH` açık sayılır.
 */
export default async function E2eGirisPage({
  searchParams,
}: {
  searchParams: Promise<{ ui?: string; sayfa?: string; saglayici?: string; uygulama?: string }>;
}) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  const list = params.saglayici?.split(",").map((part) => part.trim());
  const social: SocialSignInConfig = {
    enabled: list ? { google: list.includes("google"), apple: list.includes("apple") } : null,
    nativeOAuth: params.uygulama === "1",
  };
  return (
    <UiScope keys={params.ui === "v2" ? ["giris"] : []}>
      {params.sayfa === "kayit" ? <SignupWizard social={social} /> : <GirisPage social={social} />}
    </UiScope>
  );
}
