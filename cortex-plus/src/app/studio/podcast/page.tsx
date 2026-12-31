import { draftScope } from "@/lib/student/draft-scope";
import { createServiceClient } from "@/lib/supabase/server";
import { requiresStudioReceipt, studioPodcastAccess } from "@/lib/learning/studio-podcast-settlement";
import { notFound } from "next/navigation";
import { readPodcastMovement } from "@/lib/credits/ledger-status";
import { PodcastStudio, PodcastTransaction } from "@/components/learning/studio/podcast-studio";
import { readStudioTopics, topicsDisplayLabel } from "@/lib/learning/studio-topics";
import { getCreditCost } from "@/lib/credits/rules";
import { requireStudentArea } from "@/lib/auth/session";
import { loadCompletedDocumentOptions } from "@/lib/documents/document-options";
import { normalizeChapters } from "@/lib/learning/podcast-script";

export const metadata = { title: "Podcast" };
export const dynamic = "force-dynamic";

export default async function PodcastStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ islem?: string; topic?: string; topics?: string | string[]; documentId?: string; podcastId?: string; baslat?: string }>;
}) {
  const { supabase, user } = await requireStudentArea();
  const params = await searchParams;

  // İşlem bağlantısı salt okunur. Hatalı kimlik veya eşlik eden baslat=1
  // dahi yeni bir üretime, başka kaynağa ya da ücret teklifine geçemez.
  if ("islem" in params) {
    const entry = await readPodcastMovement(createServiceClient(), user.id, params.islem);
    return <PodcastTransaction entry={entry} />;
  }

  const [creditCost, documents, { data: library }, saved] = await Promise.all([
    getCreditCost("PODCAST_GENERATE"),
    loadCompletedDocumentOptions(supabase, user.id, undefined, params.documentId),
    supabase
      .from("podcasts")
      .select("id, title, topic, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8),
    params.podcastId
      ? supabase
          .from("podcasts")
          .select("id, title, tagline, topic, chapters")
          .eq("user_id", user.id)
          .eq("id", params.podcastId)
          .maybeSingle()
          .then((r) => r.data)
      : Promise.resolve(null),
  ]);

  const initialDocumentId = documents.some((d) => d.id === params.documentId) ? params.documentId ?? null : null;
  const access = saved && requiresStudioReceipt(saved.chapters)
    ? await studioPodcastAccess(createServiceClient(), user.id, saved.id)
    : "ready";
  const savedEpisode = saved && access === "ready"
    ? {
        id: saved.id as string,
        title: saved.title as string,
        tagline: (saved.tagline as string | null) ?? "",
        topic: saved.topic as string,
        chapters: normalizeChapters(saved.chapters),
      }
    : null;

  if ("podcastId" in params && !savedEpisode?.chapters.length) {
    return <PodcastTransaction entry={null} savedAccess={access === "review" ? "review" : "unconfirmed"} />;
  }
  if (params.documentId && !initialDocumentId && !params.podcastId) notFound();
  const initialTopics = readStudioTopics(params.topics);
  return (
    <PodcastStudio
      key={savedEpisode?.id ?? "entry"}
      account={draftScope(user.id)}
      verifiedEpisode={!!savedEpisode && requiresStudioReceipt(saved?.chapters)}
      creditCost={creditCost}
      // Birden çok konu (10 Aralık 2026, "Ne hakkında olsun?"): `?topics=A&topics=B`; kutuda listenin adı görünür.
      initialTopic={initialTopics.length ? topicsDisplayLabel(initialTopics) : (params.topic ?? "")}
      initialTopics={initialTopics}
      documents={documents}
      initialDocumentId={initialDocumentId}
      library={(library ?? []).map((p) => ({
        id: p.id as string,
        title: p.title as string,
        topic: p.topic as string,
        createdAt: p.created_at as string,
      }))}
      savedEpisode={savedEpisode?.chapters.length ? savedEpisode : null}
      savedAccess={access}
      autoStart={params.baslat === "1" && !params.podcastId}
    />
  );
}
