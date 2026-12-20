import { ParitySorShell } from "@/components/parity/sor-shell";
import { BoardLauncher } from "@/components/board/board-launcher";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { teacherCharacter, teacherCharacterFromMetadata } from "@/lib/teacher/characters";
import { BOARD_COPY, boardExitHref } from "@/lib/board/copy";

export const dynamic = "force-dynamic";

export const metadata = { title: BOARD_COPY.title };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Tahtada anlat" (11 Aralık 2026): öğretmen soruyu tahtada çizerek, sesli anlatır. Girişler: öğretmen sohbetindeki
 * "Tahtada anlat" çipi ve "+" menüsü, ana ekranın soru çubuğu, "+" sayfası ve soru çözümünün altı. Adres: `?soru=` (soru
 * varsa tahta hemen yazılır), `?hazirlik=` (öğrencinin notuna dayanır; sahiplik uçta da denetlenir), `?kaynak=cozum`
 * (çözücünün çözümü sekme belleğinden). Tam ekran oturum görünümü; Suspense yok.
 */
export default async function TahtaPage({
  searchParams,
}: {
  searchParams: Promise<{ soru?: string; hazirlik?: string; dugum?: string; kaynak?: string }>;
}) {
  const params = await searchParams;
  const { supabase, user } = await requireStudentArea();
  const prepCandidate = typeof params.hazirlik === "string" && UUID.test(params.hazirlik) ? params.hazirlik : null;
  const [shell, prep] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    prepCandidate
      ? supabase
          .from("exam_preps")
          .select("id")
          .eq("id", prepCandidate)
          .eq("user_id", user.id)
          .maybeSingle()
          .then(({ data }) => (data ? (data.id as string) : null), () => null)
      : Promise.resolve(null),
  ]);
  const teacherName = teacherCharacter(teacherCharacterFromMetadata(user.user_metadata)).name;
  const question = typeof params.soru === "string" ? params.soru.slice(0, 400) : "";
  return (
    <ParitySorShell {...shell} chrome="session">
      <BoardLauncher
        initialQuestion={question}
        prepId={prep}
        fromSolution={params.kaynak === "cozum"}
        teacherName={teacherName}
        closeHref={boardExitHref(prep, params.dugum)}
      />
    </ParitySorShell>
  );
}
