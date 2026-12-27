import { SectionCard } from "@/components/ui-kit/empty-state";
import { SupportForm } from "@/components/support/support-form";
import { supportSlaLine } from "@/lib/support/sla";
import type { SupportCategoryId } from "@/lib/support/categories";

export function SupportRequest({ defaultCategory }: { defaultCategory: SupportCategoryId }) {
  return (
    <SectionCard
      title="Yeni destek talebi"
      description={`Ekibimiz e-posta ile dönüş yapar. ${supportSlaLine()}`}
    >
      <SupportForm defaultCategory={defaultCategory} />
    </SectionCard>
  );
}
