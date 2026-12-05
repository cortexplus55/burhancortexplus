import { notFound } from "next/navigation";
import { OyunlastirmaFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default function E2eOyunlastirmaPage() {
  if (process.env.E2E_FIXTURE !== "1") notFound();
  return <OyunlastirmaFixture />;
}
