import { TrueFalseStudio } from "@/components/learning/studio/true-false-studio";
import { readStudioTopics, topicsDisplayLabel } from "@/lib/learning/studio-topics";
import { getCreditCost } from "@/lib/credits/rules";
import { requireStudentArea } from "@/lib/auth/session";
import { loadCompletedDocumentOptions } from "@/lib/documents/document-options";

export const metadata = { title: "Doğru / Yanlış" };
export const dynamic = "force-dynamic";

/** 19 Ekim 2026: belgeden de çalışır (önce yalnız konu yazılıyordu). */
export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string; topics?: string | string[]; documentId?: string; baslat?: string }>;
}) {
  const { supabase, user } = await requireStudentArea();
  const [creditCost, documents, params] = await Promise.all([
    getCreditCost("TRUE_FALSE_GENERATE"),
    loadCompletedDocumentOptions(supabase, user.id),
    searchParams,
  ]);
  const initialDocumentId = documents.some((d) => d.id === params.documentId) ? params.documentId ?? null : null;
  const initialTopics = readStudioTopics(params.topics);
  return (
    <TrueFalseStudio
      userId={user.id} creditCost={creditCost}
      // Birden çok konu (10 Aralık 2026, "Ne hakkında olsun?"): `?topics=A&topics=B`; kutuda listenin adı görünür.
      initialTopic={initialTopics.length ? topicsDisplayLabel(initialTopics) : (params.topic ?? "")}
      initialTopics={initialTopics}
      documents={documents}
      initialDocumentId={initialDocumentId}
      autoStart={params.baslat === "1"}
    />
  );
}
