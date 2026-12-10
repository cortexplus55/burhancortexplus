import { notFound } from "next/navigation";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { MaterialFlow } from "@/components/mobile/material-flow";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { loadMaterialFlow } from "@/lib/mobile/material-flow-load";
import { FLOW_JOB_INFO, isFlowJob } from "@/lib/mobile/material-flow";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ is: string }>;
}) {
  const { is } = await params;
  return {
    title: isFlowJob(is)
      ? `${FLOW_JOB_INFO[is].name} · Ne hakkında olsun?`
      : "Ne hakkında olsun?",
  };
}

/**
 * "Ne hakkında olsun?" (10 Aralık 2026, mobil kalite paketi PR-6): uygulamada çipten ya da "+" sayfasından podcast,
 * kartlar, konu testi, doğru/yanlış ve video başlatılınca üç ekran. Son düğme bugünkü stüdyo sayfasını açar (aynı uç,
 * aynı kredi yolu). Web'de bu adrese gelen de aynı akışı görür; web'in kısayolları bugünkü stüdyo sayfalarına gider.
 */
export default async function MaterialFlowPage({
  params,
}: {
  params: Promise<{ is: string }>;
}) {
  const { is } = await params;
  if (!isFlowJob(is)) notFound();
  const { supabase, user } = await requireStudentArea();
  const [shell, preps] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    loadMaterialFlow(supabase, user.id).catch(() => []),
  ]);
  return (
    <ParitySorShell {...shell} chrome="session">
      <MaterialFlow job={is} preps={preps} />
    </ParitySorShell>
  );
}
