import { notFound } from "next/navigation";
import { QuizStudio } from "@/components/learning/studio/quiz-studio";
import { readStudioTopics, topicsDisplayLabel } from "@/lib/learning/studio-topics";
import { getCreditCost } from "@/lib/credits/rules";
import { requireStudentArea } from "@/lib/auth/session";
import { loadCompletedDocumentOptions } from "@/lib/documents/document-options";
import { studioConversationOption } from "@/lib/learning/studio-conversation";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";
import "@/styles/ui-v2-sik.css";

export const metadata = { title: "Konu testi" };
export const dynamic = "force-dynamic";

export default async function QuizStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string; topics?: string | string[]; documentId?: string; sohbet?: string; baslat?: string }>;
}) {
  const { supabase, user } = await requireStudentArea();
  const params = await searchParams;
  const [creditCost, documents, conversation, sik] = await Promise.all([
    getCreditCost("QUIZ_GENERATE"),
    loadCompletedDocumentOptions(supabase, user.id, undefined, params.documentId),
    // Sesli görüşme sonu kısayolu (4 Aralık 2026): sorular bu sohbetin metninden.
    studioConversationOption(supabase, user.id, params.sohbet),
    // P10 (ui.v2.sik): şıklar tek bileşen görünümü.
    uiV2("sik", user.id),
  ]);
  const initialDocumentId =
    params.documentId && documents.some((d) => d.id === params.documentId)
      ? params.documentId
      : null;
  if (params.documentId && !initialDocumentId) notFound();
  const initialTopics = readStudioTopics(params.topics);
  return (
    <UiScope keys={sik ? ["sik"] : []}>
    <QuizStudio
      creditCost={creditCost}
      // Birden çok konu (10 Aralık 2026, "Ne hakkında olsun?"): `?topics=A&topics=B`; kutuda listenin adı görünür.
      initialTopic={initialTopics.length ? topicsDisplayLabel(initialTopics) : (params.topic ?? "")}
      initialTopics={initialTopics}
      documents={documents}
      initialDocumentId={initialDocumentId}
      conversation={conversation}
      autoStart={params.baslat === "1"}
    />
    </UiScope>
  );
}
