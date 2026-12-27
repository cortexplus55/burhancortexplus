import { SectionCard } from "@/components/ui-kit/empty-state";
import { SupportForm } from "@/components/support/support-form";
import { supportSlaLine } from "@/lib/support/sla";
import type { SupportCategoryId } from "@/lib/support/categories";

export function SupportRequest({ defaultCategory }: { defaultCategory: SupportCategoryId }) {
  const reply = `Ekibimiz e-posta ile dönüş yapar. ${supportSlaLine()}`;
  if (defaultCategory === "genel") {
    return (
      <section className="v2-support-request" aria-label="Yeni destek talebi">
        <SupportForm defaultCategory={defaultCategory} />
        <p className="cp-section-desc">{reply}</p>
      </section>
    );
  }
  return (
    <SectionCard
      title="Yeni destek talebi"
      description={reply}
    >
      <SupportForm defaultCategory={defaultCategory} />
    </SectionCard>
  );
}
