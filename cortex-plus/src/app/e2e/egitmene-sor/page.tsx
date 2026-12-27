import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { EgitmeneSorFixture } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (29 Kasım 2026): "Eğitmene Sor" çekmecesi gerçek oturum ekranında (`ExamNodeSession`), sahte ağla.
 * `?tur=dy`: doğru/yanlış; `?tur=sesli`: sesli soru-cevap; varsayılan konu testi (2 soru).
 */
export default async function E2eEgitmeneSorPage({ searchParams }: { searchParams: Promise<{ tur?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return <EgitmeneSorFixture kind={params.tur === "sesli" ? "qa" : params.tur === "dy" ? "true_false" : "quiz"} />;
}
