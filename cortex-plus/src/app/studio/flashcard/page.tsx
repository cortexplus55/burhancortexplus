import { FlashcardStudio } from "@/components/learning/studio/flashcard-studio";
import { getCreditCost } from "@/lib/credits/rules";
import { requireStudentArea } from "@/lib/auth/session";
import { loadCompletedDocumentOptions } from "@/lib/documents/document-options";
import { studioConversationOption } from "@/lib/learning/studio-conversation";

export const metadata = { title: "Kartlar" };
export const dynamic = "force-dynamic";

export default async function FlashcardStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string; documentId?: string; sohbet?: string; baslat?: string }>;
}) {
  const { supabase, user } = await requireStudentArea();
  const params = await searchParams;
  const [creditCost, documents, conversation] = await Promise.all([
    getCreditCost("FLASHCARD_GENERATE"),
    loadCompletedDocumentOptions(supabase, user.id),
    // Sesli görüşme sonu kısayolu (4 Aralık 2026): kartlar bu sohbetin metninden.
    studioConversationOption(supabase, user.id, params.sohbet),
  ]);
  const initialDocumentId = documents.some((d) => d.id === params.documentId) ? params.documentId ?? null : null;
  return (
    <FlashcardStudio
      creditCost={creditCost}
      initialTopic={params.topic ?? ""}
      documents={documents}
      initialDocumentId={initialDocumentId}
      conversation={conversation}
      autoStart={params.baslat === "1"}
    />
  );
}
