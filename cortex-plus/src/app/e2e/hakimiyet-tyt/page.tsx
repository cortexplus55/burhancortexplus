import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { TytFixture } from "./fixture";
import { tytScenario } from "./scenario";

export const dynamic = "force-dynamic";

export default async function E2eHakimiyetTytPage() {
  if (!e2eFixturesEnabled()) notFound();
  const answered = (await cookies()).get("e2e_tyt")?.value === "answered";
  return <TytFixture units={tytScenario(answered)} />;
}
