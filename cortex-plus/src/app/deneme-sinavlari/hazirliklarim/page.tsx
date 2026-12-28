import { FirstPlan } from "./first-plans";
import { parseSampleStatus } from "@/lib/platform/guest-plan-transfer";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { MyPrepsView } from "@/components/parity/my-preps-view";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { loadPrepCards } from "@/lib/learning/prep-cards";
import { pathSkipKindsForView } from "@/lib/billing/node-free-meter";
import { createServiceClient } from "@/lib/supabase/server";
import { ProgressFreshness } from "@/components/parity/progress-freshness";
import { PROGRESS_SCOPE_PREP_LIST } from "@/lib/learning/progress-freshness";

export const metadata = { title: "Sınav hazırlıklarım" };
export const dynamic = "force-dynamic";

/** Bütün hazırlıklar, Yaklaşan / Geçmiş (kıyas ürünü, 1 Ekim 2026). */
export default async function MyPrepsPage() {
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);
  const [cards, samples] = await Promise.all([
    pathSkipKindsForView(createServiceClient(), user.id, supabase)
      .catch(() => new Set<string>())
      .then((skip) => loadPrepCards(supabase, user.id, 100, skip)),
    supabase.from("study_plans").select("id, status, title, study_plan_tasks(id, title, completed, sort_order)")
      .eq("user_id", user.id).like("status", "sample-v1:%").order("created_at", {ascending:false}).limit(50),
  ]);
  const firstPlans = (samples.data ?? []).filter(row => parseSampleStatus(row.status) && row.study_plan_tasks?.length === 3);

  return (
    <ParitySorShell {...shell} chrome="focus" backHref="/deneme-sinavlari">
      {/* İlerleme önbelleği (1 Aralık 2026): kartların tamamlaması bitişten sonra yenilenmeden güncel. */}
      <ProgressFreshness scope={PROGRESS_SCOPE_PREP_LIST} renderedAt={Date.now()} />
      <MyPrepsView cards={cards} userInitial={shell.userInitial}>
        {firstPlans.map(plan => <FirstPlan status={plan.status} key={plan.id} id={plan.id} title={plan.title}
          tasks={[...plan.study_plan_tasks].sort((a, b) => a.sort_order - b.sort_order)} />)}
      </MyPrepsView>
    </ParitySorShell>
  );
}
