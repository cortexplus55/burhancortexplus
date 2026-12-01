import { AppShell } from "@/components/layout/app-shell";
import { RadioStations } from "@/components/parity/radio-stations";
import { requireStudentArea } from "@/lib/auth/session";
import { PREP_RADIO_NAME } from "@/lib/learning/prep-radio";
import { loadRadioStations } from "@/lib/learning/prep-radio-stations";
import { createServiceClient } from "@/lib/supabase/server";

export const metadata = { title: PREP_RADIO_NAME };

/**
 * Sınav Radyosu (30 Kasım 2026): hazırlıklarının sesi hazır podcast'leri, hazırlık hazırlık, konu sırasıyla ve 0 kredi.
 * Radyo önce yalnız hazırlık sayfasının "Araçlar" penceresindeydi. Kütüphane, podcast stüdyosu ve podcast
 * oynatıcısından tek dokunuşla gelinir; `?hazirlik=<kimlik>` o hazırlığın radyosunu açık getirir.
 *
 * Oturum gerektiren sayfa: `loading.tsx` yok, `Suspense` yok (AGENTS.md "Suspense sınırı").
 */
export const dynamic = "force-dynamic";

export default async function SinavRadyosuPage({
  searchParams,
}: {
  searchParams: Promise<{ hazirlik?: string | string[] }>;
}) {
  const { user } = await requireStudentArea();
  const params = await searchParams;
  const requested = typeof params.hazirlik === "string" ? params.hazirlik.trim() : "";
  const stations = await loadRadioStations(createServiceClient(), user.id);

  return (
    <AppShell
      title={PREP_RADIO_NAME}
      lead="Hazırlıklarında daha önce hazırlanan podcast'ler konu sırasıyla çalar; yeni ses üretilmez, 0 kredi."
      width="list"
    >
      <RadioStations
        stations={stations.map(({ prepId, title, items }) => ({ prepId, title, items }))}
        initialPrepId={requested || null}
      />
    </AppShell>
  );
}
