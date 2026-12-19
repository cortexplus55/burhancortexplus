import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { Photosynthesis, Quiz } from "../../player";
export const dynamic = "force-dynamic";

export default async function Node({ params }: { params: Promise<{ nodeId: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  if (process.env.NODE_ENV !== "development") notFound();
  const { nodeId } = await params;
  if (nodeId === "test") return <Quiz />;
  if (nodeId !== "ders") notFound();
  return <Photosynthesis />;
}
