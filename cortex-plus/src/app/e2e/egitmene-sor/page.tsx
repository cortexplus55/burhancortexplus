import { notFound } from "next/navigation";
import { EgitmeneSorFixture } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (29 Kasım 2026): "Eğitmene Sor" çekmecesi gerçek oturum ekranında (`ExamNodeSession`), sahte ağla.
 * `?tur=dy`: doğru/yanlış; varsayılan konu testi (2 soru).
 */
export default async function E2eEgitmeneSorPage({ searchParams }: { searchParams: Promise<{ tur?: string }> }) {
  if (process.env.E2E_FIXTURE !== "1") notFound();
  const params = await searchParams;
  return <EgitmeneSorFixture kind={params.tur === "dy" ? "true_false" : "quiz"} />;
}
