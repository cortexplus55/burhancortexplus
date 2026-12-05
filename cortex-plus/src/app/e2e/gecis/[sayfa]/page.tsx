import { notFound } from "next/navigation";
import { GecisFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default async function E2eGecisPage({ params }: { params: Promise<{ sayfa: string }> }) {
  if (process.env.E2E_FIXTURE !== "1") notFound();
  const { sayfa } = await params;
  if (!["bir", "iki", "uc"].includes(sayfa)) notFound();
  return <GecisFixture slug={sayfa} />;
}
