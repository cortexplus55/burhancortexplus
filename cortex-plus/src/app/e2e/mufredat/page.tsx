import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { MufredatFixture } from "./fixture";
import "@/styles/exam-create-wizard.css";

export const dynamic = "force-dynamic";

export default function E2eMufredatPage() {
  if (!e2eFixturesEnabled()) notFound();
  return <MufredatFixture />;
}
