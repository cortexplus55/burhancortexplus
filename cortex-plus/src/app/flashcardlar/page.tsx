import { istanbulDay } from "@/lib/istanbul-day";
import { Layers } from "lucide-react";
import { OfflineOpen } from "@/components/native/offline-study";
import { AppShell } from "@/components/layout/app-shell";
import { FlashcardGeneratePanel } from "@/components/learning/learning-generate-panels";
import { libraryPlans } from "@/lib/learning/library-card-reviews";
import { PracticeVocabulary } from "@/components/learning/practice-vocabulary";
import { FlashcardLibrary } from "@/components/learning/flashcard-deck";
import { EmptyState, SectionCard } from "@/components/ui-kit/empty-state";
import { requireUser } from "@/lib/auth/session";
import { getCreditCost } from "@/lib/credits/rules";
import { SAVED_LIST_NOTE } from "@/lib/learning/regenerate-copy";

export const metadata = { title: "Çalışma Kartlarım" };

export default async function FlashcardlarPage() {
  const { supabase, user } = await requireUser();
  const cost = await getCreditCost("FLASHCARD_GENERATE");

  const { data: sets } = await supabase
    .from("flashcard_sets")
    .select("id, title, document_id, created_at, flashcards!inner(id, front_text, back_text, sort_order)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  const plans = await libraryPlans(supabase, user.id, sets ?? []).catch(() => null);
  return (
    <AppShell title="Çalışma Kartlarım">
      <div className="space-y-6">
        <OfflineOpen />
        <SectionCard
          variant="parity"
          title="Yeni kart seti üret"
          description="Konu yaz, AI senin için çift yönlü kartlar hazırlasın."
        >
          <FlashcardGeneratePanel userId={user.id} creditCost={cost} />
        </SectionCard>

        {/* Merkezi Kredi kural D (3 Aralık 2026): kayıtlı desteyi açmak ve çalışmak 0 Kredi. */}
        {sets?.length ? <p className="text-sm text-[var(--cp-muted)]">{SAVED_LIST_NOTE}</p> : null}
        <PracticeVocabulary empty={!sets?.length && (
          <EmptyState
            variant="parity"
            icon={Layers}
            title="Henüz kart setin yok"
            description="Yukarıdan bir konu girerek ilk setini oluştur."
          />
        )} />
        {sets?.length ? (
          <FlashcardLibrary
            today={istanbulDay()}
            decks={sets.map((set) => ({
              id: set.id,
              title: set.title,
              plan: plans?.get(set.id) ?? { exams: [], suggested: "", dates: {}, incomplete: true },
              cards: (set.flashcards ?? [])
                .slice()
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((card) => ({
                  id: card.id,
                  front: card.front_text,
                  back: card.back_text,
                })),
            }))}
          />
        ) : null}
      </div>
    </AppShell>
  );
}
