import { PrepDuelList } from "@/components/duel/prep-duel-list";
import { notFound } from "next/navigation";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { NewDuelButton } from "@/components/duel/new-duel-button";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import "@/styles/duel.css";
import "@/styles/ui-v2-duello.css";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";

export const metadata = { title: "Düellolar" };
export const dynamic = "force-dynamic";

/** Hazırlığın düelloları — kıyas ürünündeki "Düellolar" ekranı. */
export default async function PrepDuelsPage({ params }: { params: Promise<{ prepId: string }> }) {
  const { prepId } = await params;
  const { supabase, user } = await requireStudentArea();
  const [shell, duelloV2] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    uiV2("duello", user.id),
  ]);

  const { data: prep } = await supabase
    .from("exam_preps")
    .select("id, title, exam_type")
    .eq("id", prepId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!prep) notFound();

  const { data: duels, error } = await supabase
    .from("prep_duels")
    .select("id, title, topic_label, share_code, created_at, prep_duel_runs(score)")
    .eq("exam_prep_id", prepId)
    .order("created_at", { ascending: false })
    .limit(20);

  const rows = (duels ?? []).map((duel) => {
    const runs = Array.isArray(duel.prep_duel_runs) ? (duel.prep_duel_runs as { score: number }[]) : [];
    return {
      code: duel.share_code as string,
      title: duel.title as string,
      topic: (duel.topic_label as string | null) ?? null,
      created: new Date(duel.created_at as string).toLocaleDateString("tr-TR", {
        timeZone: "Europe/Istanbul",
        day: "numeric",
        month: "long",
      }),
      plays: runs.length,
      best: runs.length ? Math.max(...runs.map((run) => run.score)) : null,
    };
  });

  return (
    <ParitySorShell {...shell} chrome="focus" backHref={`/deneme-sinavlari/${prepId}`}>
      <UiScope keys={duelloV2 ? ["duello"] : []}>
        <PrepDuelList rows={rows} error={Boolean(error)}>
          <NewDuelButton prepId={prepId} gated={duelloV2} />
        </PrepDuelList>
      </UiScope>
    </ParitySorShell>
  );
}
