import { AppShell } from "@/components/layout/app-shell";
import { requireStudentArea } from "@/lib/auth/session";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";
import "@/styles/ui-v2-studyo.css";
import "@/styles/ui-v2-studyo-tek.css";

export default async function StudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireStudentArea();
  // Faz 8: `ui.v2.studyo` açıkken yeni görünümün sarmalayıcısı (kapalıyken DOM aynı).
  // P9: `ui.v2.studyoTek` açıkken tek tasarım dili (kapalıyken DOM aynı). Tek dil Faz 8'in üstüne kurulu: açıkken
  // Faz 8 kuralları da gelir (fikstürle aynı birleşim).
  const [studyo, tek] = await Promise.all([uiV2("studyo", user.id), uiV2("studyoTek", user.id)]);
  const keys = [...(studyo || tek ? ["studyo"] : []), ...(tek ? ["studyoTek"] : [])];
  return (
    <AppShell>
      <UiScope keys={keys}>{children}</UiScope>
    </AppShell>
  );
}
