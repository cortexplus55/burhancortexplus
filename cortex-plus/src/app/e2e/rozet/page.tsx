import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { RozetFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default function E2eRozetPage() {
  if (!e2eFixturesEnabled()) notFound();
  return <RozetFixture />;
}
