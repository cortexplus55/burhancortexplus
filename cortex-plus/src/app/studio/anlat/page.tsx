import { ExplainStudio } from "@/components/learning/studio/explain-studio";
import { readStudioTopics, topicsDisplayLabel } from "@/lib/learning/studio-topics";
import { getCreditCost } from "@/lib/credits/rules";
import { requireStudentArea } from "@/lib/auth/session";
import { loadCompletedDocumentOptions } from "@/lib/documents/document-options";

export const metadata = { title: "Anlatarak Öğren" };
export const dynamic = "force-dynamic";

/** 24 Ekim 2026: belgeden de çalışır; anlatım öğrencinin kendi notuna göre değerlendirilir. */
export default async function ExplainStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string; topics?: string | string[]; documentId?: string }>;
}) {
  const { supabase, user } = await requireStudentArea();
  // Sohbetle aynı bütçeden harcıyor: tek model çağrısı, sohbetteki bir
  // soruyla aynı büyüklükte.
  const [creditCost, documents, params] = await Promise.all([
    getCreditCost("ORAL_EXAM_GENERATE"),
    loadCompletedDocumentOptions(supabase, user.id),
    searchParams,
  ]);
  const initialDocumentId = documents.some((d) => d.id === params.documentId) ? params.documentId ?? null : null;
  const initialTopics = readStudioTopics(params.topics);
  return (
    <ExplainStudio
      creditCost={creditCost}
      // Birden çok konu (10 Aralık 2026, "Ne hakkında olsun?"): `?topics=A&topics=B`; kutuda listenin adı görünür.
      initialTopic={initialTopics.length ? topicsDisplayLabel(initialTopics) : (params.topic ?? "")}
      initialTopics={initialTopics}
      documents={documents}
      initialDocumentId={initialDocumentId}
    />
  );
}
