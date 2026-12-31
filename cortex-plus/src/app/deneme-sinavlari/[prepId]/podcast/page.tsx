import { notFound } from "next/navigation";
import { parsePodcastLength } from "@/lib/learning/podcast-formats";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { PrepPodcastSession } from "@/components/parity/prep-podcast-session";
import { PrepPodcastPicker } from "@/components/parity/prep-studio-entry";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";

export const metadata = { title: "Podcast" };
export const dynamic = "force-dynamic";


export default async function PrepPodcastPage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string }>;
  searchParams: Promise<{ topicId?: string; length?: string; kayitli?: string }>;
}) {
  const { prepId } = await params;
  const query = await searchParams;
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);
  const { data: prep } = await supabase
    .from("exam_preps")
    .select("id")
    .eq("id", prepId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!prep) notFound();

  if (!query.topicId) {
    const { data: topics } = await supabase
      .from("exam_prep_topics")
      .select("id, label")
      .eq("exam_prep_id", prepId)
      .order("sort_order");
    return (
      <ParitySorShell {...shell} chrome="focus" backHref={`/deneme-sinavlari/${prepId}`}>
        <PrepPodcastPicker
          initialLength={parsePodcastLength(query.length)}
          prepId={prepId}
          topics={(topics ?? [])
            .filter((topic) => topic.id && topic.label)
            .map((topic) => ({ id: topic.id, label: topic.label }))}
        />
      </ParitySorShell>
    );
  }

  const { data: topic } = await supabase
    .from("exam_prep_topics")
    .select("id, label")
    .eq("id", query.topicId)
    .eq("exam_prep_id", prepId)
    .maybeSingle();
  if (!topic) notFound();

  // Oturum ekranı (6 Kasım 2026 telefon denetimi): ders, test ve yoldaki podcast gibi üst çubuk ve alt
  // menü yok, tek çıkış oynatıcının ×'i. Uygulama kabuğunun yapışkan alt menüsü oynatıcı kontrollerini
  // ve dökümün son satırlarını örtüyordu.
  return (
    <ParitySorShell {...shell} chrome="session">
      <PrepPodcastSession
        prepId={prepId}
        topicId={topic.id}
        topicLabel={topic.label}
        cacheOnly={query.kayitli === "1"}
        length={parsePodcastLength(query.length)}
      />
    </ParitySorShell>
  );
}
