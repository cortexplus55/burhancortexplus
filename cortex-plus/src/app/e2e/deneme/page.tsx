import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { ParityExamRunner } from "@/components/parity/exam-runner";
import { UiScope } from "@/lib/ui-v2/scope";
// Üründe bu ekran öğrenci kabuğunun içinde çizilir; kabuğun stilleri (düğmelerin zemini) burada da yüklensin.
import "@/styles/parity-shell.css";
import "@/styles/ui-v2-sik.css";
import "@/styles/ui-v2-deneme.css";

export const dynamic = "force-dynamic";

const QUESTIONS = Array.from({ length: 20 }, (_, index) => {
  const n = index + 1;
  return {
    id: `e2e-q-${n}`,
    text: `Madde ${n}. Bu ifade için doğru seçenek hangisidir?`,
    options: [`Seçenek ${n} A`, `Seçenek ${n} B`, `Seçenek ${n} C`, `Seçenek ${n} D`],
    question_type: "mcq",
  };
});

/** `?ui=yeni`: P10 + P11 görünümü (ui.v2.sik ve ui.v2.deneme açıkken); `?acik=1` 2. soru açık uçlu. */
export default async function E2eDenemePage({
  searchParams,
}: {
  searchParams: Promise<{ ui?: string; acik?: string }>;
}) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  const questions =
    params.acik === "1"
      ? QUESTIONS.map((q, i) => (i === 1 ? { id: q.id, text: "Fotosentezin ışık tepkimelerini açıklayınız.", options: [], question_type: "open" } : q))
      : QUESTIONS;
  return (
    <UiScope keys={params.ui === "yeni" ? ["sik", "deneme"] : []}>
      <ParityExamRunner examId="e2e-exam" prepId="e2e-prep" title="Deneme" questions={questions} />
    </UiScope>
  );
}
