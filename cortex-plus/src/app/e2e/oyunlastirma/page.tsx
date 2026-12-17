import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { OyunlastirmaFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default function E2eOyunlastirmaPage() {
  if (!e2eFixturesEnabled()) notFound();
  return <OyunlastirmaFixture />;
}
