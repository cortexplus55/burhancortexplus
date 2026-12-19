import { ParitySorShell } from "@/components/parity/sor-shell";
import { ToolsHub } from "@/components/parity/tools-hub";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { createServiceClient } from "@/lib/supabase/server";
import { loadGeneralReviewDue } from "@/lib/learning/general-review";
import { uiV2 } from "@/lib/ui-v2/flags";
import { studioLesson } from "@/lib/learning/local-practice/server";
import { uploadRoot } from "@/lib/learning/local-practice/uploads";
import { loadLatestPrep } from "@/lib/learning/prep-cards";
import { examPrepCramSheetHref } from "@/lib/learning/cram-sheet";
import { UiScope } from "@/lib/ui-v2/scope";
import "@/styles/ui-v2-studyo.css";
import "@/styles/ui-v2-studyo-tek.css";

export const metadata = { title: "Çalışma Stüdyosu" };

export default async function AraclarPage({ searchParams }: { searchParams: Promise<{ ders?: string }> }) {
  const { supabase, user } = await requireStudentArea();
  const service = createServiceClient();
  const [shell, deck, studyo, latestPrep, tek] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    loadGeneralReviewDue(service, user.id),
    uiV2("studyo", user.id),
    loadLatestPrep(supabase, user.id),
    uiV2("studyoTek", user.id),
  ]);
  // Sınav sabahı kâğıdı (15 Kasım 2026): son hazırlığın kâğıdına kısa yol. Merkezi Kredi (3 Aralık 2026): Plus kilidi
  // yok; kâğıdın sayfası hazırlık başına ilk açılışta 3 Kredi ister, sonra 0.
  const requested = uploadRoot() ? (await searchParams).ders ?? latestPrep?.id : null;
  const lesson = requested ? await studioLesson(service, user.id, requested).catch(() => null) : null;
  const cram = latestPrep && !lesson ? { href: examPrepCramSheetHref(latestPrep.id), prepTitle: latestPrep.title } : null;
  // 1 Dk Çizimli Video hazırlığın bir konusundan üretilir (1 Aralık 2026): kart son çalışılan hazırlığın video
  // sayfasını konu seçimiyle açar; hazırlık yoksa Sınavlar'a (hazırlık seçimi) gider.
  const studioHrefs = latestPrep && !lesson ? { video: `/deneme-sinavlari/${latestPrep.id}/video?mode=sketch_reel` } : {};
  // K2 (bayrak ui.v2.kullanim, kabuk okudu): kredi isteyen ve kilitli kartlar kapıyla (rozet baştan görünür).
  const gated = studyo || Boolean(shell.usage);

  return (
    <ParitySorShell {...shell}>
      {/* P9: tek dil Faz 8 görünümünün üstüne kurulu; açıkken Faz 8 kuralları da gelir (fikstürle aynı birleşim). */}
      <UiScope keys={[...(studyo || tek ? ["studyo"] : []), ...(tek ? ["studyoTek"] : [])]}>
        <ToolsHub lesson={lesson} deck={{ dueCount: deck.dueCount, total: deck.total }} gated={gated} cram={cram} studioHrefs={studioHrefs} tabs={tek} />
      </UiScope>
    </ParitySorShell>
  );
}
