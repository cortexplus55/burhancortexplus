import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { HizliTaramaFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default async function E2eHizliTaramaPage({ searchParams }: { searchParams: Promise<{ bos?: string; oturum?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const { bos, oturum } = await searchParams;
  return <HizliTaramaFixture empty={bos === "1"} signedIn={oturum === "1"} />;
}
