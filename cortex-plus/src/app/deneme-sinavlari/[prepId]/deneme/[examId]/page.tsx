import Link from "next/link";
import { notFound } from "next/navigation";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { ParityExamRunner } from "@/components/parity/exam-runner";
import { PaperExamRunner } from "@/components/parity/paper-exam-runner";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { createServiceClient } from "@/lib/supabase/server";
import { firstExamSize, INCOMPLETE_EXAM, isUsableExamQuestion } from "@/lib/learning/mock-exam/single-key";
import { stripAnswerKeyForActiveExam } from "@/lib/security/answer-key-columns";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";
import "@/styles/ui-v2-sik.css";
import "@/styles/ui-v2-deneme.css";

export const metadata = { title: "Deneme" };

export default async function ExamPrepDenemePage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string; examId: string }>;
  searchParams: Promise<{ kagit?: string; yukle?: string }>;
}) {
  const { prepId, examId } = await params;
  // Kâğıtta çöz (17 Ekim 2026): kurulumda "Kâğıtta" seçildiyse; telefondan QR ile yükleme adımı.
  const { kagit, yukle } = await searchParams;
  const { supabase, user } = await requireStudentArea();
  // Kabuk, kâğıt ve sorular tek round-trip'te (3 Kasım 2026: havuz denemesi açılışı < 3 sn hedefi).
  const [shell, { data: exam }, { data: rows, error: rowsError }, sik, deneme] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    supabase.from("practice_exams").select("id, title, exam_prep_id, started_at, blueprint").eq("id", examId).eq("user_id", user.id).maybeSingle(),
    supabase
      .from("practice_exam_questions")
      .select("id, question_text, options, question_type, points")
      .eq("exam_id", examId)
      .order("sort_order"),
    // P10 (ui.v2.sik): şıklar tek bileşen görünümü.
    uiV2("sik", user.id),
    // P11 (ui.v2.deneme): deneme ekranları yeni görünüm.
    uiV2("deneme", user.id),
  ]);

  if (!exam || exam.exam_prep_id !== prepId) notFound();

  // Sadece sınav sahibi için, sunucu tarafında. Öğrencinin sorgusu anahtarsız kalır.
  const { data: keys, error: keyError } = rows?.length
    ? await createServiceClient()
        .from("practice_exam_questions")
        .select("id, correct_answer, correct_answers")
        .eq("exam_id", examId)
    : { data: [], error: null };
  const byId = new Map((keys ?? []).map((key) => [key.id, key] as const));
  const failed = rowsError || keyError || rows?.some((row) => !byId.has(row.id));
  const positions: number[] = [];
  const questions = failed ? [] : (rows ?? [])
    .filter((row, index) => {
      if (!isUsableExamQuestion({ ...row, ...byId.get(row.id), question_type: row.question_type ?? "mcq" })) return false;
      positions.push(index);
      return true;
    })
    .map((row) => stripAnswerKeyForActiveExam(row as Record<string, unknown>));
  const promised = firstExamSize(exam);
  const incomplete = !failed && promised !== null && (questions.length !== promised || rows?.length !== promised);
  const excluded = failed ? 0 : (rows?.length ?? 0) - questions.length;

  return (
    <ParitySorShell {...shell} chrome="session">
      {incomplete ? (
        <div className="cp-exam-page">
          <p role="status">{INCOMPLETE_EXAM}</p>
          <Link href={`/deneme-sinavlari/${prepId}`} className="cp-back-pill">
            <CtaArrow direction="back" />
            Konu yoluna dön
          </Link>
        </div>
      ) : questions.length && kagit === "1" ? (
        <PaperExamRunner
          examId={examId}
          prepId={prepId}
          title={exam.title ?? "Deneme"}
          questions={questions}
          excludedCount={excluded}
          startAtUpload={yukle === "1"}
        />
      ) : questions.length ? (
        // P11: deneme açıkken şıklar da yeni görünümde ("Şıklar ui.v2.sik ile"); yalnız deneme açıkken eski Tailwind
        // şıkkı (dolu eylem renkli harf, kenarlık) alt çubuktaki marka düğmesinin yanında ikinci dolgu oluyordu.
        <UiScope keys={[...(sik || deneme ? ["sik"] : []), ...(deneme ? ["deneme"] : [])]}>
          <ParityExamRunner
            examId={examId}
            prepId={prepId}
            title={exam.title ?? "Deneme"}
            questions={questions}
            sourcePositions={positions}
            excludedCount={excluded}
          />
        </UiScope>
      ) : (
        <div className="cp-exam-page">
          {excluded ? (
            <>
              <h1>Bu denemede geçerli soru kalmadı</h1>
              <p>Tek doğru cevabı doğrulanamayan sorular çıkarıldı. Yeni bir puan hesaplanmadı.</p>
              <Link className="cp-back-pill" href={`/deneme-sinavlari/${prepId}/deneme/kurulum`}>
                Yeni deneme hazırla
              </Link>
            </>
          ) : failed ? (
            <p>Sorular şu anda doğrulanamadı. Biraz sonra yeniden dene.</p>
          ) : <p>Sorular henüz hazır değil.</p>}
          <Link href={`/deneme-sinavlari/${prepId}`} className="cp-back-pill">
            <CtaArrow direction="back" />
            Konu yoluna dön
          </Link>
        </div>
      )}
    </ParitySorShell>
  );
}
