import { ParitySorShell } from "@/components/parity/sor-shell";
import { BoardSampleScreen } from "@/components/board/board-sample-screen";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { teacherCharacter, teacherCharacterFromMetadata } from "@/lib/teacher/characters";
import { isBoardSampleId } from "@/lib/board/samples";
import { BOARD_COPY } from "@/lib/board/copy";

export const dynamic = "force-dynamic";

export const metadata = { title: `${BOARD_COPY.title} · Örnek` };

/**
 * Örnek tahta (11 Aralık 2026): "Tahta demosunu izle · 0 Kredi". Elle yazılmış senaryo; model ve ses yok, kredi düşmez.
 * `?konu=hucre|newton|fotosentez|turev|iklim`. Takip sorusu gerçek tahtayı (5 Kredi) açar.
 */
export default async function TahtaOrnekPage({ searchParams }: { searchParams: Promise<{ konu?: string }> }) {
  const { konu } = await searchParams;
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);
  const teacherName = teacherCharacter(teacherCharacterFromMetadata(user.user_metadata)).name;
  return (
    <ParitySorShell {...shell} chrome="session">
      <BoardSampleScreen sample={isBoardSampleId(konu) ? konu : "hucre"} teacherName={teacherName} />
    </ParitySorShell>
  );
}
