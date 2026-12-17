import { redirect } from "next/navigation";
import { ParityExamPrep } from "@/components/parity/exam-prep";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { loadPrepCards } from "@/lib/learning/prep-cards";
import { pathSkipKinds } from "@/lib/billing/node-free-meter";
import { createServiceClient } from "@/lib/supabase/server";
import { loadNearestExamCountdown } from "@/lib/learning/exam-countdown-load";
import { ProgressFreshness } from "@/components/parity/progress-freshness";
import { PROGRESS_SCOPE_PREP_LIST } from "@/lib/learning/progress-freshness";
import { readNativeRequest } from "@/lib/platform/native-request";
import { uiV2 } from "@/lib/ui-v2/flags";
import { istanbulDay } from "@/lib/istanbul-day";

export const metadata = { title: "Sınav hazırlığı" };

/*
  Sayfa tümüyle dinamik çiziliyor. Aynı sebep `/calisma-plani`'ndaki gibi:
  sarmalanan istemci bileşeni `useSearchParams()` kullanıyor, Suspense sınırı
  da yayında açılmıyordu. Sayfa zaten oturum gerektiriyor.
*/
export const dynamic = "force-dynamic";

/** Eski sekme bağlantıları (`?tab=mufredat`) 17 Ekim 2026'dan beri ayrı sayfalar. */
const TAB_PAGES: Record<string, string> = {
  okul: "/deneme-sinavlari/okulum",
  mufredat: "/deneme-sinavlari/mufredat",
  resmi: "/deneme-sinavlari/resmi",
};

export default async function DenemeSinavlariPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  if (tab && TAB_PAGES[tab]) redirect(TAB_PAGES[tab]);

  const { supabase, user } = await requireStudentArea();
  const [shell, cards, countdown, native, rowCards] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    pathSkipKinds(createServiceClient(), user.id)
      .catch(() => new Set<string>())
      .then((skip) => loadPrepCards(supabase, user.id, 24, skip)),
    loadNearestExamCountdown(supabase, user.id),
    readNativeRequest(),
    // P6 (17 Aralık 2026): satır kartları; bayrak kapalıyken bugünkü görünüm.
    uiV2("sinavlar", user.id),
  ]);

  return (
    // P6: yeni görünümde tepedeki gün bandı yok (ana ekranla aynı şeyi söylüyordu; gün her kartın satırında).
    <ParitySorShell {...shell} countdown={rowCards ? null : countdown}>
      {/* İlerleme önbelleği (1 Aralık 2026): kartların tamamlaması ve "Sıradaki" bitişten sonra yenilenmeden güncel. */}
      <ProgressFreshness scope={PROGRESS_SCOPE_PREP_LIST} renderedAt={Date.now()} />
      {/* Uygulamada (10 Aralık 2026, PR-5) tarih sütunlu, haftalık gruplu liste; web bugünkü gibi. */}
      <ParityExamPrep cards={cards} userId={user.id} native={native} today={native ? istanbulDay() : null} rowCards={rowCards} />
    </ParitySorShell>
  );
}
