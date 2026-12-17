import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { BeklemeFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default function E2eBeklemePage() {
  if (!e2eFixturesEnabled()) notFound();
  return <BeklemeFixture />;
}
