import { studioScreen } from "@/lib/studio-screen";
import { ListChecks } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { QuizGeneratePanel } from "@/components/learning/learning-generate-panels";
import { QuizRunner } from "@/components/learning/quiz-runner";
import { EmptyState, SectionCard } from "@/components/ui-kit/empty-state";
import { requireUser } from "@/lib/auth/session";
import { getCreditCost } from "@/lib/credits/rules";
import { SAVED_LIST_NOTE } from "@/lib/learning/regenerate-copy";

export const metadata = { title: "Quizler" };

export default async function QuizlerPage() {
  const { supabase, user } = await requireUser();
  const cost = await getCreditCost("QUIZ_GENERATE");

  const { data: quizzes } = await supabase
    .from("quizzes")
    // correct_answer bilerek seçilmiyor: notlandırma sunucuda (quiz/grade).
    .select(
      "id, title, created_at, quiz_questions!inner(id, question_text, options, sort_order)",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(10);

  return (
    <AppShell title="Quizler">
      <div {...studioScreen(64)} className="space-y-6">
        <SectionCard
          variant="parity"
          title="Yeni quiz üret"
          description="Konu gir, çoktan seçmeli sorular anında hazırlansın."
        >
          <QuizGeneratePanel creditCost={cost} />
        </SectionCard>

        {quizzes?.length ? (
          <div className="space-y-4">
            {/* Merkezi Kredi kural D (3 Aralık 2026): kayıtlı testi açmak ve yeniden çözmek 0 Kredi. */}
            <p className="text-sm text-[var(--cp-muted)]">{SAVED_LIST_NOTE}</p>
            {quizzes.map((quiz) => (
              <QuizRunner
                key={quiz.id}
                quizId={quiz.id}
                title={quiz.title}
                questions={(quiz.quiz_questions ?? [])
                  .slice()
                  .sort((a, b) => a.sort_order - b.sort_order)
                  .map((question) => ({
                    id: question.id,
                    text: question.question_text,
                    options: Array.isArray(question.options)
                      ? (question.options as string[])
                      : [],
                  }))}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            variant="parity"
            icon={ListChecks}
            title="Henüz quizin yok"
            description="Bir konu yazarak ilk quizini oluştur."
          />
        )}
      </div>
    </AppShell>
  );
}
