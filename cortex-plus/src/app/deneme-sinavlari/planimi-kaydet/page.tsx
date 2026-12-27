import { ParitySorShell } from "@/components/parity/sor-shell";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { NOT_STUDIO_EXAM_FILTER } from "@/lib/learning/studio-exam";
import { istanbulDay } from "@/lib/istanbul-day";
import { examFamily } from "@/lib/platform/guest-plan-transfer";
import { ChooseStudyPlan } from "./choose-study-plan";

export const dynamic = "force-dynamic";
export const metadata = { title: "Çalışma planını seç" };

export default async function ChoosePlanPage() {
  const { user, supabase } = await requireStudentArea();
  // Yalnız okuma. Etkin hazırlık, konu sıraları ve puanlar seçim ekranını açınca değişmez.
  const [shell, plans] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    supabase.from("exam_preps").select("id, title, exam_type, learning_preferences, exam_date, exam_prep_nodes(status)")
      .eq("user_id", user.id).or(NOT_STUDIO_EXAM_FILTER).order("created_at", {ascending:false}).limit(100),
  ]);
  const today = istanbulDay();
  const existing = (plans.data ?? []).flatMap(plan => {
    if (plan.exam_date && plan.exam_date < today) return [];
    const steps = (plan.exam_prep_nodes ?? []) as { status: string }[];
    const done = steps.filter(step => step.status === "done").length;
    const total = steps.filter(step => step.status !== "skipped").length;
    if (!done || done === total) return [];
    return [{ id: plan.id, title: plan.title ?? plan.exam_type ?? "Sınav hazırlığı",
      exam: examFamily(plan.exam_type, plan.learning_preferences), done, total }];
  });
  return (
    <ParitySorShell {...shell} chrome="focus" backHref="/ogretmen">
      <ChooseStudyPlan owner={user.id} plans={existing} failed={!!plans.error} />
    </ParitySorShell>
  );
}
