import { WrittenStudio } from "@/components/learning/studio/written-studio";
import { readStudioTopics, topicsDisplayLabel } from "@/lib/learning/studio-topics";
import { getCreditCost } from "@/lib/credits/rules";
import { requireStudentArea } from "@/lib/auth/session";
import { loadCompletedDocumentOptions } from "@/lib/documents/document-options";

export const metadata = { title: "Yazılı deneme" };
export const dynamic = "force-dynamic";

export default async function WrittenStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string; topics?: string | string[]; documentId?: string; baslat?: string }>;
}) {
  const { supabase, user } = await requireStudentArea();
  const [creditCost, documents, params] = await Promise.all([
    getCreditCost("PRACTICE_EXAM_GENERATE"),
    loadCompletedDocumentOptions(supabase, user.id),
    searchParams,
  ]);
  const initialDocumentId =
    params.documentId && documents.some((d) => d.id === params.documentId) ? params.documentId : null;
  const initialTopics = readStudioTopics(params.topics);
  return (
    <WrittenStudio
      creditCost={creditCost}
      // Birden çok konu (10 Aralık 2026, "Ne hakkında olsun?"): `?topics=A&topics=B`; kutuda listenin adı görünür.
      initialTopic={initialTopics.length ? topicsDisplayLabel(initialTopics) : (params.topic ?? "")}
      initialTopics={initialTopics}
      autoStart={params.baslat === "1"}
      documents={documents}
      initialDocumentId={initialDocumentId}
    />
  );
}
