import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { Photosynthesis } from "./player";
export const dynamic = "force-dynamic";

export default function Daily() {
  if (!e2eFixturesEnabled()) notFound();
  if (process.env.NODE_ENV !== "development") notFound();
  return <Photosynthesis daily />;
}
