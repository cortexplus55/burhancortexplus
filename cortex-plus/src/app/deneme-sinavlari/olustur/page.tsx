import { sampleSetup } from "@/lib/platform/guest-plan-transfer";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { TeacherPdfStudy } from "@/components/parity/teacher-pdf-study";
import { GeneralPdfUpload } from "@/components/parity/general-pdf-upload";
import { uploadRoot } from "@/lib/learning/local-practice/uploads";
import { ExamCreateEntry } from "@/components/parity/exam-create-entry";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { NOT_STUDIO_EXAM_FILTER } from "@/lib/learning/studio-exam";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";
import "@/styles/ui-v2-kurulum.css";

type SetupParams = { ilk?: string; documentId?: string; ders?: string; istem?: string; mod?: string };

function offerGeneral(params: SetupParams) {
  if (params.mod === "sinavsiz") return true;
  // The first upload is undecided. Existing exam, draft and curriculum links
  // still open the wizard. The local lesson runner only controls its own PDF flow.
  if (params.documentId || params.ders || params.istem || params.ilk) return false;
  return params.mod === "secim" || (!params.mod && !!uploadRoot());
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<SetupParams> }) {
  const params = await searchParams;
  if (!offerGeneral(params)) return { title: "Sınav oluştur" };
  return { title: params.mod === "sinavsiz" ? "Sınavsız öğren" : "Çalışma biçimini seç" };
}
export const dynamic = "force-dynamic";

export default async function ExamCreatePage({
  searchParams,
}: {
  searchParams: Promise<SetupParams>;
}) {
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);
  const params = await searchParams;
  const documentId =
    typeof params.documentId === "string" &&
    /^[0-9a-f-]{36}$/i.test(params.documentId)
      ? params.documentId
      : null;

  // Müfredatım / Resmî sınavlar kartları kurulumu ders ve ilk mesaj dolu açar.
  const clip = (value: unknown, max: number) =>
    typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
  const initialSubject = clip(params.ders, 60);
  const initialPrompt = clip(params.istem, 300);
  const first = documentId || initialSubject || initialPrompt ? null : sampleSetup(params.ilk, params.mod);

  // Mounting the dated wizard writes its defaults to a draft, even on an untouched first screen.
  // Keep existing document, catalog and chat handoffs on their original route.
  if (offerGeneral(params)) {
    return (
      <ParitySorShell {...shell}>
        <div className="apw">
          {params.mod === "sinavsiz" ? (
            uploadRoot() && !params.documentId ? <GeneralPdfUpload /> :
              <TeacherPdfStudy attached={documentId ? { documentId, fileName: "Seçili PDF" } : undefined} />
          ) : (
            <section className="apw-step">
              <h1>Nasıl çalışmak istersin?</h1>
              <a className="apw-cta text-center" href="?mod=sinav">Sınava hazırlan</a>
              <a className="apw-tile mt-4 flex min-h-11 items-center justify-center" href="?mod=sinavsiz">Sınavsız öğren</a>
              <p className="apw-lead">{uploadRoot() ? "PDF’den tek sayfa seç." : "PDF’ni öğretmeninle çalış."} Sınavsız çalışırken tarih veya puan gerekmez.</p>
            </section>
          )}
        </div>
      </ParitySorShell>
    );
  }

  // Ders seçiminde en üste öğrencinin hâlihazırda çalıştığı dersler gelsin.
  const { data: profile } = await supabase.from("profiles").select("grade_level").eq("id", user.id).maybeSingle();
  const { data: goalRow } = await supabase
    .from("learning_goals")
    .select("goal_text")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: recentRows } = await supabase
    .from("exam_preps")
    .select("exam_type")
    .eq("user_id", user.id)
    // Araçlar'daki yazılının geçici hazırlığı ("deneme") ders listesine düşmesin (19 Ekim 2026).
    .or(NOT_STUDIO_EXAM_FILTER)
    .order("created_at", { ascending: false })
    .limit(12);

  // "okul" ve "Okul" iki ayrı seçenek gibi görünüyordu — büyük/küçük harf
  // farkını yok sayarak ilk yazılışı korunur.
  const seenSubjects = new Map<string, string>();
  for (const row of recentRows ?? []) {
    const label = (row.exam_type as string | null)?.trim();
    if (!label || label.length < 2 || (label === "local_general" && uploadRoot())) continue;
    const key = label.toLocaleLowerCase("tr");
    if (!seenSubjects.has(key)) seenSubjects.set(key, label);
  }
  const recentSubjects = [...seenSubjects.values()].slice(0, 6);
  const kurulumV2 = await uiV2("kurulum", user.id);

  return (
    <ParitySorShell {...shell}>
      <UiScope keys={kurulumV2 ? ["kurulum"] : []}>
      <ExamCreateEntry
        key={first ? user.id + params.ilk + params.mod : user.id}
        firstSetup={first}
        initialDocumentId={documentId}
        userId={user.id}
        recentSubjects={recentSubjects}
        initialSubject={initialSubject}
        initialPrompt={initialPrompt}
        prepLimitReached={false}
        gradeLevel={first?.gradeLevel ?? (typeof profile?.grade_level === "string" ? profile.grade_level : null)}
        profileGoal={first?.profileGoal ?? (typeof goalRow?.goal_text === "string" ? goalRow.goal_text : null)}
      />
      </UiScope>
    </ParitySorShell>
  );
}
