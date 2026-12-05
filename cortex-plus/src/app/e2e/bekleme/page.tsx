import { notFound } from "next/navigation";
import { BeklemeFixture } from "./fixture";

export const dynamic = "force-dynamic";

export default function E2eBeklemePage() {
  if (process.env.E2E_FIXTURE !== "1") notFound();
  return <BeklemeFixture />;
}
