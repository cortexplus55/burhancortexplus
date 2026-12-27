"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Copy, GitFork, X } from "lucide-react";
import { toast } from "sonner";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { cn } from "@/lib/utils";

/** Yalnız bölünme konularında anlamlı. Diğer hazırlıklar dersin kendi konu başlıklarını kullanır. */
function DivisionDiagram() {
  return (
    <svg className="exam-cell-division" viewBox="0 0 280 126" role="img" aria-label="Mayoz I örneği. Dört kromozomlu hücreden iki kromozomlu iki hücre oluşur.">
      <g stroke="currentColor" strokeWidth="1.2">
        <g fill="currentColor" fillOpacity=".07" strokeOpacity=".55">
          <circle cx="61" cy="56" r="36" />
          <circle cx="217" cy="29" r="22" />
          <circle cx="217" cy="82" r="22" />
        </g>
        <path d="M97 56H132C159 56 145 29 175 29H191m-59 27c27 0 13 26 43 26h16m-6-58 6 5-6 5m0 43 6 5-6 5"
          fill="none" strokeOpacity=".65" strokeLinecap="round" />
        {[ [54, 49], [68,49], [54,63], [68,63], [210,29], [224,29], [210,82], [224,82] ].map(([x,y]) =>
          <path key={x + "-" + y} transform={`translate(${x} ${y})`} d="M-3-5L3 5M3-5L-3 5" strokeWidth="2.2" strokeLinecap="round" />
        )}
      </g>
      <g fill="currentColor" textAnchor="middle" fontFamily="monospace" fontSize="12">
        <text x="61" y="120">2n = 4</text>
        <text x="217" y="120">n = 2</text>
      </g>
    </svg>
  );
}

export function ExamTopicPick({
  prepId,
  topics,
}: {
  prepId: string;
  topics: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [hot, setHot] = useState(topics[0]?.id ?? null);

  async function pick(topicId: string) {
    setBusy(topicId);
    try {
      const res = await fetch("/api/learning/exam-prep/select-topic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId, topicId }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error("Konu seçilemedi.");
        return;
      }
      router.push(payload.nextHref ?? `/deneme-sinavlari/${prepId}`);
    } catch {
      toast.error("Bağlantı hatası.");
    } finally {
      setBusy(null);
    }
  }

  const division = topics.length === 2 && ["mayoz", "mitoz"].every((term) =>
    topics.some((topic) => topic.label.trim().toLocaleLowerCase("tr").split(" ")[0] === term),
  );
  const backHref = `/deneme-sinavlari/${prepId}`;

  return (
    <div {...studioScreen(30)} className="cp-exam-page cp-topic-pick-page">
      <div className="cp-topic-pick-top">
        <Link href={backHref} className="cp-back-pill">
          <CtaArrow direction="back" />
          Geri
        </Link>
        <Link href={backHref} className="cp-topic-pick-x" aria-label="Kapat">
          <X className="h-4 w-4" />
        </Link>
      </div>
      {division ? (
        <>
          <p className="cp-lesson-kicker">Biyoloji</p>
          <h1>Hangi bölünme?</h1>
          <DivisionDiagram />
        </>
      ) : (
        <>
          <h1>Konu seç</h1>
          <p className="cp-topic-pick-lead">Kısa bir başlangıç tanısının ardından derse geçeceksin.</p>
        </>
      )}
      <ol className="cp-topic-pick">
        {topics.map((topic, index) => (
          <li key={topic.id}>
            <button
              type="button"
              className={cn(
                "cp-topic-pick-item",
                (hot === topic.id || busy === topic.id) && "is-hot",
              )}
              disabled={Boolean(busy)}
              aria-pressed={hot === topic.id}
              onClick={() => setHot(topic.id)}
            >
              <span className="cp-topic-num" aria-hidden>
                {division ? (/^mayoz/i.test(topic.label.trim()) ? <GitFork size={18} /> : <Copy size={18} />) : index + 1}
              </span>
              <strong>
                {topic.label}
                {division ? <small>{/^mayoz/i.test(topic.label.trim()) ? "Kromozom sayısı yarıya iner." : "Kromozom sayısı korunur."}</small> : null}
              </strong>
              <span className="cp-topic-chevron" aria-hidden>{hot === topic.id ? <Check size={18} /> : null}</span>
            </button>
          </li>
        ))}
      </ol>
      {hot ? (
        <button type="button" className="cp-exam-continue cp-exam-continue--primary exam-topic-submit"
          disabled={Boolean(busy)} onClick={() => void pick(hot)}>
          {busy ? "Açılıyor…" : "Konuyu aç"} <CtaArrow />
        </button>
      ) : null}
    </div>
  );
}
