import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { HakimiyetFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default function E2eHakimiyetPage() {
  if (!e2eFixturesEnabled()) notFound();
  return <HakimiyetFixture />;
}
