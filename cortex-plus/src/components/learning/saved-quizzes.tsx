import { studioScreen } from "@/lib/studio-screen";
import { ListChecks } from "lucide-react";
import { QuizGeneratePanel } from "@/components/learning/learning-generate-panels";
import { QuizRunner } from "@/components/learning/quiz-runner";
import { EmptyState, SectionCard } from "@/components/ui-kit/empty-state";
import { SAVED_LIST_NOTE } from "@/lib/learning/regenerate-copy";

type SavedQuiz = {
  id: string;
  title: string;
  questions: { id: string; text: string; options: string[] }[];
};

export function SavedQuizzes({ quizzes, cost }: { quizzes: SavedQuiz[]; cost: number | null }) {
  const create = (
      <SectionCard
        variant="parity"
        title="Yeni quiz üret"
        description="Konu gir, çoktan seçmeli sorular anında hazırlansın."
      >
        <QuizGeneratePanel creditCost={cost} />
      </SectionCard>
  );
  return (
    <div {...studioScreen(64)} className="space-y-6">
      {quizzes.length ? (
        <div className="space-y-4">
          {/* Merkezi Kredi kural D (3 Aralık 2026): kayıtlı testi açmak ve yeniden çözmek 0 Kredi. */}
          <p className="text-sm text-[var(--cp-muted)]">{SAVED_LIST_NOTE}</p>
          {quizzes.map((quiz, index) => (
            <details key={quiz.id} className="exam-saved-quiz" open={index === 0}>
              <summary>{quiz.title}<span>{quiz.questions.length} soru</span></summary>
              <QuizRunner quizId={quiz.id} title={quiz.title} questions={quiz.questions} />
            </details>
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
      {quizzes.length ? (
        <details className="exam-new-quiz">
          <summary>Yeni test</summary>
          {create}
        </details>
      ) : create}
    </div>
  );
}
