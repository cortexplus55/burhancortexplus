import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { ExamQuestionReviewClient } from "@/components/parity/exam-question-review-client";
import { UiScope } from "@/lib/ui-v2/scope";
import { PrepFixtureShell } from "../mobil-hazirlik/fixture";
import "@/styles/ui-v2-deneme.css";

export const dynamic = "force-dynamic";

const options = [
  "Sürekli teknolojik ilerleme",
  "Nüfus artışının hızlanması",
  "Tasarruf oranının bir kez artması",
  "Başlangıç sermayesinin artması",
  "Amortisman oranının bir kez düşmesi",
];

/** Tek cevaplı hazırlık, öğrenci yanıtı ve eski anahtarlar için yerel inceleme. */
export default async function ReviewDemo({ searchParams }: { searchParams: Promise<{ eski?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const legacy = (await searchParams).eski === "1";
  return (
    <PrepFixtureShell chrome="session">
      <UiScope keys={["deneme"]}>
        <ExamQuestionReviewClient
          prepId="yerel" examId="ornek" examTitle="Makroekonomi" score={25}
          questions={[
            { id: "1", question_type: legacy ? "multi_mcq" : "mcq",
              question_text: "Solow modelinde kişi başına gelirin uzun dönemde sürekli büyümesini ne sağlar?",
              options, correct_answer: options[0], correct_answers: legacy ? [options[0], options[4]] : [options[0]] },
            { id: "2", question_text: "Nakit tutma eğilimi artarken parasal taban sabit kalırsa para çarpanı ve para arzı nasıl değişir?",
              options: [], correct_answer: null,
              model_answer: "Daha çok nakit tutulduğunda bankaların mevduat yaratma kapasitesi azalır. Para çarpanı küçülür ve para arzı düşer." },
            { id: "3", question_type: "mcq", question_text: "Para arzı hangi iki büyüklüğün çarpımıdır?",
              options: ["Parasal taban ve para çarpanı", "Fiyat ve faiz"], correct_answer: "Parasal taban ve para çarpanı" },
            { id: "4", question_type: "mcq", question_text: "Bir malın fiyatı 100 liradan 120 liraya çıkarsa artış oranı nedir?",
              options: ["%10", "%20"], correct_answer: "%20" },
          ]}
          reviews={[
            { id: "r1", question_id: "1", user_answer: options[2], is_correct: false, liked: false,
              explanation: "Daha fazla tasarruf gelir düzeyini yükseltir. Büyümenin sürmesi için üretkenliğin de sürekli artması gerekir." },
            { id: "r2", question_id: "2", user_answer: "bilmiyorum.", is_correct: false, liked: false, verdict: "yanlis",
              explanation: "Para arzı, parasal taban ile para çarpanının çarpımıdır.", points_earned: 0, points_max: 10,
              feedback: { met: [], missed: ["Para çarpanının azalması", "Para arzının azalması"],
                steps: [{ n: 1, text: "bilmiyorum.", status: "ok" }] } },
            { id: "r3", question_id: "3", user_answer: null, is_correct: false, liked: false, explanation: null },
            { id: "r4", question_id: "4", user_answer: "%20", is_correct: true, liked: false, explanation: "20 / 100 = %20." },
          ]}
        />
      </UiScope>
    </PrepFixtureShell>
  );
}
