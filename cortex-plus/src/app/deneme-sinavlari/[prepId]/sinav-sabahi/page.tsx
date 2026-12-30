import { notFound } from "next/navigation";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { createServiceClient } from "@/lib/supabase/server";
import { examPrepHomeHref } from "@/lib/learning/exam-prep-hrefs";
import { formatDayLong } from "@/lib/format";
import { CramSheetView, type CramShare } from "@/components/parity/cram-sheet-view";
import { CramSheetUnlock } from "@/components/parity/cram-sheet-unlock";
import { cramSheetUnlocked } from "@/lib/learning/cram-sheet-unlock";
import { cramShareText } from "@/lib/learning/cram-sheet";
import { createPrepInviteToken, prepInviteUrl } from "@/lib/learning/prep-invite";
import { isAbsoluteHttpUrl } from "@/lib/learning/prep-share";
import { whatsappShareHref } from "@/lib/learning/duel-share";
import { qrSvgDataUri } from "@/lib/utils/qr-svg";
import { shareCodeUrl } from "@/lib/learning/class-share";
import { ensurePrepShareCode } from "@/lib/learning/prep-share-code";
import { cramConcepts } from "@/lib/learning/cram-concepts";
import { loadCramSheet } from "@/lib/learning/cram-sheet-load";

export const metadata = { title: "Sınav sabahı kâğıdı" };
export const dynamic = "force-dynamic";

/**
 * Sınav sabahı kâğıdı (31 Ekim 2026, Paket J3 #14): hazırlığın kayıtlı derslerinden formüller, sınav ipuçları,
 * tuzaklar, hafıza çivileri, "Sınavda sorulur" maddeleri ve öğrencinin en çok yanıldığı noktalar tek sayfada.
 * Model çağrısı yok, kredi düşmez. Yazdır düğmesi tarayıcının penceresini açar ("PDF olarak kaydet" oradan).
 * Bekleme kutusu (Suspense, loading.tsx) yok: bu projede sayfayı boşaltıyor.
 *
 * Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): Plus kilidi kalktı. Hazırlık başına ilk açılışta 3 Kredi
 * (`CRAM_SHEET_GENERATE`, `cram-sheet-unlock.ts`), sonra 0 Kredi; kâğıt büyümeye devam eder. Açılmamış hazırlıkta
 * kâğıt yüklenmez, yerine "Aç (3 Kredi)" kartı çizilir (ödeme `/api/learning/exam-prep/cram-sheet`).
 */
export default async function CramSheetPage({ params, searchParams }: {
  params: Promise<{ prepId: string }>;
  searchParams: Promise<{ kavram?: string; secim?: string }>;
}) {
  const { prepId } = await params;
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);

  const { data: prep } = await supabase
    .from("exam_preps")
    .select("id, title, exam_type, exam_date, target_score")
    .eq("id", prepId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!prep) notFound();

  const service = createServiceClient();
  const prepTitleEarly = (prep.title as string | null) ?? (prep.exam_type as string | null) ?? "Sınav hazırlığı";
  if (!(await cramSheetUnlocked(service, user.id, prepId))) {
    return (
      <ParitySorShell {...shell} chrome="focus" backHref={examPrepHomeHref(prepId)}>
        <CramSheetUnlock prepId={prepId} prepTitle={prepTitleEarly} homeHref={examPrepHomeHref(prepId)} />
      </ParitySorShell>
    );
  }

  const sheet = await loadCramSheet(service, {
    prepId,
    userId: user.id,
    targetScore: typeof prep.target_score === "number" ? prep.target_score : null,
  });
  const query = await searchParams;
  const concepts = cramConcepts(sheet, user.id, prepId);
  const start = concepts.find(item => item.id === query?.kavram)?.id;
  const prepTitle = prepTitleEarly;
  const examDay = formatDayLong((prep.exam_date as string | null) ?? null);
  const share = await cramShare(service, { prepId, userId: user.id, prepTitle });

  return (
    <ParitySorShell {...shell} chrome="focus" backHref={examPrepHomeHref(prepId)}>
      <CramSheetView key={[shell.account.draftScope, prepId, start, query?.secim].join(":")}
        study={{ prepId, scope: shell.account.draftScope, concepts, start, important: query?.secim === "onemli" }}
        sheet={sheet} prepTitle={prepTitle} examDay={examDay} homeHref={examPrepHomeHref(prepId)} share={share} />
    </ParitySorShell>
  );
}

/**
 * Paylaşım (15 Kasım 2026, ürün sahibi: "WhatsApp'ta paylaş, bağlantıyı kopyala, baskıda imza ve QR"). Kâğıdın kendi
 * adresi yalnız sahibine açık; paylaşılan bağlantı hazırlığın paylaşım kodudur (Faz 7, 20 Kasım 2026: `/davet/<kod>`;
 * arkadaş yolu ve 1. ünitenin dersini kendi hesabına klonlar, belge, cevap ve sonuç gitmez). Kod açılamazsa (göç
 * henüz yok) bugünkü imzalı sınıf daveti (`/hazirlik-davet`). QR yerel üreticiyle çizilir (`qr-svg.ts`, ağ isteği
 * yok, veri dışarı çıkmaz). İkisi de olmazsa paylaşım düğmeleri görünmez.
 */
async function cramShare(
  service: ReturnType<typeof createServiceClient>,
  input: { prepId: string; userId: string; prepTitle: string },
): Promise<CramShare | null> {
  const code = await ensurePrepShareCode(service, { prepId: input.prepId, userId: input.userId }).catch(() => null);
  const token = code?.ok ? null : createPrepInviteToken(input.prepId);
  const url = code?.ok ? shareCodeUrl(code.code) : token ? prepInviteUrl(token) : null;
  if (!url || !isAbsoluteHttpUrl(url)) return null;
  let qrSrc: string | null = null;
  try {
    qrSrc = qrSvgDataUri(url, { size: 160, margin: 2, title: "Bu hazırlığı telefonunda açma bağlantısının QR kodu" });
  } catch {
    qrSrc = null;
  }
  return { url, whatsappHref: whatsappShareHref(cramShareText(input.prepTitle), url), qrSrc };
}
