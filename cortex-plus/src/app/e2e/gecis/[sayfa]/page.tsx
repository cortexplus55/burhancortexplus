import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { GecisFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default async function E2eGecisPage({ params }: { params: Promise<{ sayfa: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const { sayfa } = await params;
  if (!["bir", "iki", "uc"].includes(sayfa)) notFound();
  return <GecisFixture slug={sayfa} />;
}
