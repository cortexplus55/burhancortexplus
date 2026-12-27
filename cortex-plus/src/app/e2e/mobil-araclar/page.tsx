import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DocumentReading } from "@/components/documents/document-reading";
import { DocumentDeleteButton } from "@/components/documents/document-delete-button";
import { QuestionSolver } from "@/components/learning/question-solver";
import { SOLVER_ACCENT, SolverHero } from "@/components/learning/solver-hero";
import { ExplainStudio } from "@/components/learning/studio/explain-studio";
import { OralStudio } from "@/components/learning/studio/oral-studio";
import { WrittenStudio } from "@/components/learning/studio/written-studio";
import { PageShell } from "@/components/parity/page-shell";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { actionCreditCost } from "@/lib/credits/config";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { UiScope } from "@/lib/ui-v2/scope";
import { StudentShell } from "./shell";
import "@/styles/question-solver.css";
import "@/styles/ui-v2-studyo.css";
import "@/styles/ui-v2-studyo-tek.css";

export const dynamic = "force-dynamic";

const documentId = "00000000-0000-4000-8000-000000000075";
const topics = [
  { id: "1", title: "Hücre döngüsü", pageNumbers: [1, 2, 3, 4] },
  { id: "2", title: "Mitoz", pageNumbers: [5, 6, 7, 8] },
  { id: "3", title: "Mayoz", pageNumbers: [9, 10, 11, 12] },
];

/** Uygulamadaki sayfa ve stüdyo kabukları. Yükleme, soru okuma ve sınav yanıtları testte yerel karşılanır. */
export default async function MobileToolsPage({ searchParams }: { searchParams: Promise<{ arac?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const { arac } = await searchParams;
  if (arac === "soru") {
    return (
      <StudentShell>
        <PageShell width="read">
          <div className="cp-solver-page" style={{ ["--solver-accent" as string]: SOLVER_ACCENT }}>
            <Link href="/araclar" className="cp-solver-back">
              <ArrowLeft aria-hidden /> Çalışma Stüdyosu
            </Link>
            <SolverHero freeAccount={false} />
            <QuestionSolver tutorStyle="direct_solve" />
          </div>
        </PageShell>
      </StudentShell>
    );
  }
  if (arac === "belge" || arac === "okunamadi") {
    const failed = arac === "okunamadi";
    return (
      <StudentShell>
        <DocumentReading
          documentId={documentId}
          back={
            <Link href="/dokumanlar" className="inline-flex min-h-8 items-center text-xs text-[var(--cs-muted)] underline">
              <CtaArrow direction="back" className="mr-1 h-3.5 w-3.5" />
              Belgeler
            </Link>
          }
          filename={failed ? "Tahta.jpg" : "Biyoloji.pdf"}
          statusLine={failed ? "Başarısız" : "Hazır · 12 sayfa"}
          status={failed ? "failed" : "completed"}
          failedPhoto={failed}
          failedLabel="Yazılar okunamadı. Fotoğrafı daha net çekip yeniden yükle."
          initialPage={1}
          pageCount={failed ? 1 : 12}
          topics={failed ? [] : topics}
          tools={
            <section className="cs-pay-card space-y-3 p-5">
              <p>Belgen hazır.</p>
              <Link href={`/deneme-sinavlari/olustur?documentId=${documentId}`}>Sınav hazırlığı kur</Link>
              <Link href={`/studio/quiz?documentId=${documentId}`}>Konu testi</Link>
            </section>
          }
          management={<DocumentDeleteButton documentId={documentId} />}
        />
      </StudentShell>
    );
  }
  if (arac !== "anlat" && arac !== "sozlu" && arac !== "yazili") notFound();
  return (
    <StudentShell>
      <div className="cp-page">
        <UiScope keys={["studyo", "studyoTek"]}>
          {arac === "anlat" ? (
            <ExplainStudio creditCost={actionCreditCost("ORAL_EXAM_GENERATE")} initialTopic="Mitoz bölünme" />
          ) : arac === "sozlu" ? (
            <OralStudio creditCost={actionCreditCost("ORAL_EXAM_GENERATE")} initialTopic="Hücre bölünmesi" />
          ) : (
            <WrittenStudio
              creditCost={actionCreditCost("PRACTICE_EXAM_GENERATE")}
              initialTopic="Mitoz ve mayoz"
              initialTopics={["Mitoz", "Mayoz"]}
            />
          )}
        </UiScope>
      </div>
    </StudentShell>
  );
}
