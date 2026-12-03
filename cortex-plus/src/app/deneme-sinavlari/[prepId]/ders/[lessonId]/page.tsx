import Link from "next/link";
import { notFound } from "next/navigation";
import { ExamLessonBody } from "@/components/parity/exam-lesson-body";
import { ExamLessonToolbar } from "@/components/parity/exam-lesson-toolbar";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { readLessonV3 } from "@/lib/learning/lesson-v3";
import { readSourceCorrectionWarning } from "@/lib/learning/source-correction";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { prepLanguage } from "@/lib/learning/teacher-brain";
import { createServiceClient } from "@/lib/supabase/server";

export const metadata = { title: "Ders" };

export default async function ExamPrepLessonPage({
  params,
}: {
  params: Promise<{ prepId: string; lessonId: string }>;
}) {
  const { prepId, lessonId } = await params;
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);

  const [{ data: prep }, { data: lesson }] = await Promise.all([
    supabase
      .from("exam_preps")
      .select("id, title, learning_preferences")
      .eq("id", prepId)
      .eq("user_id", user.id)
      .maybeSingle(),
    // Ders içeriği soru anahtarlarını taşır: yalnız sunucu anahtarıyla okunur (göç 20261119150000). Sahiplik: ders bu
    // hazırlığa ait olmalı, hazırlık da (yukarıdaki sorgu) bu öğrencinin.
    createServiceClient()
      .from("exam_prep_lessons")
      .select("id, title, content_md, content_json, liked, exam_prep_id, created_at, topic_id")
      .eq("id", lessonId)
      .eq("exam_prep_id", prepId)
      .maybeSingle(),
  ]);

  if (!prep || !lesson || lesson.exam_prep_id !== prepId) notFound();

  const content = (lesson.content_md as string) ?? "";
  // Yapı varsa adım adım göster; eski dersler markdown olarak açılmayı sürdürür.
  const structured = lesson.content_json
    ? readLessonV3(lesson.content_json)
    : null;

  const created = lesson.created_at
    ? new Date(lesson.created_at as string).toLocaleDateString("tr-TR", {
        day: "numeric",
        month: "long",
      })
    : null;

  return (
    <ParitySorShell {...shell} chrome="session">
      <article className="cp-exam-page cp-lesson-page">
        <Link href={`/deneme-sinavlari/${prepId}`} className="cp-back-pill">
          <CtaArrow direction="back" />
          Geri
        </Link>
        <div className="cp-exam-result-divider" aria-hidden />
        <p className="cp-lesson-kicker">{prep.title ?? "Sınav hazırlığı"}</p>
        <h1>{lesson.title}</h1>
        {created ? <p className="cp-lesson-date">{created}</p> : null}

        <ExamLessonToolbar
          lessonId={lesson.id}
          text={content}
          initialLiked={Boolean(lesson.liked)}
        />

        {structured ? (
          <ExamLessonSteps
            lesson={structured}
            language={prepLanguage(prep.learning_preferences)}
            closeHref={`/deneme-sinavlari/${prepId}`}
            sourceCorrection={readSourceCorrectionWarning(structured.sourceCorrectionWarning ?? null)}
          />
        ) : (
          <ExamLessonBody content={content} />
        )}

        <div className="cp-exam-result-actions">
          <Link href={`/deneme-sinavlari/${prepId}`} className="cp-exam-continue cp-exam-continue--primary">
            Çalışma yoluna dön
          </Link>
        </div>
      </article>
    </ParitySorShell>
  );
}
