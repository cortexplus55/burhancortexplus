import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { fixturePlan } from "../ana-ekran/plan";
import { KullanimFixture, type KullanimScreen } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (K2, 17 Aralık 2026; bayrak `ui.v2.kullanim`): Kredi ve Kullanım sayfası, kilit rozetli stüdyo
 * kartları, sade yükseltme penceresi ve "kredi yetmedi" penceresi. Veritabanısız.
 * `?plan=plus|hafta|sigma` (yoksa ücretsiz), `?ekran=studyo|pencere|yetmedi` (yoksa kullanım sayfası), `?kapali=1` bayrak
 * kapalıyken bugünkü görünüm (önce/sonra görüntüsü).
 */
export default async function KullanimFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; ekran?: string; kapali?: string; acik?: string }>;
}) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  const screen: KullanimScreen =
    params.ekran === "studyo" || params.ekran === "pencere" || params.ekran === "yetmedi" ? params.ekran : "kullanim";
  return <KullanimFixture plan={fixturePlan(params.plan)} screen={screen} off={params.kapali === "1"} autoOpen={params.acik === "1"} />;
}
