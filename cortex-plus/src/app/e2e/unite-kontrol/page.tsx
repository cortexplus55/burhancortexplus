import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { UniteKontrolFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default function E2eUniteKontrolPage() {
  if (!e2eFixturesEnabled()) notFound();
  return <UniteKontrolFixture />;
}
