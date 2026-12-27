import { AudioLines, Check, CircleHelp, Mic, PenLine, X } from "lucide-react";
import { SPEAKER_LABEL } from "@/lib/learning/podcast-script";
import { type FlowJob, type FlowPrep } from "@/lib/mobile/material-flow";
import type { StudioScreenId } from "@/lib/studio-screen";

const sourceScreens = {
  kartlar: 77,
  test: 78,
  "dogru-yanlis": 79,
  sozlu: 80,
  yazili: 81,
  anlat: 82,
  podcast: 83,
  video: 85,
} as const satisfies Record<FlowJob, StudioScreenId>;

/** Konu seçimi ortak, onay kartı ürünün türüne bağlı. */
export function materialScreen(job: FlowJob, step: "source" | "topics" | "summary", hasPrep: boolean) {
  if (step === "topics") return 86;
  if (step === "summary") {
    if (job === "podcast") return 87;
    if (job === "video") return 88;
    if (job === "kartlar") return 89;
  }
  return job === "podcast" && !hasPrep ? 84 : sourceScreens[job];
}

/** Sahneler yalnız çizim dilini gösterir. Öğrencinin konusuyla ilgili yanıt üretmez. */
export function Storyboard() {
  return (
    <div className="st-story" aria-hidden>
      <svg viewBox="0 0 312 88" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {[0, 1, 2].map((step) => (
          <g key={step} transform={`translate(${step * 106} 0)`}>
            <rect x="1" y="1" width="98" height="86" rx="13" strokeWidth="1" strokeOpacity=".27" />
            <circle cx="50" cy="48" r="26" strokeDasharray="2 5" opacity=".45" />
            <circle cx="50" cy="48" r="9" fill="currentColor" fillOpacity=".15" />
            {step > 0 && <path d="M50 48L72 34 M50 48L28 35" />}
            {step > 1 && <path d="M50 48v27 M28 35a25 25 0 0 1 44-1" />}
            <path d="M12 13h12" strokeWidth="4" strokeOpacity=".38" />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function ProductionArt({ video }: { video: boolean }) {
  return video ? <Storyboard /> : (
    <div className="st-duet">
      <span><AudioLines aria-hidden />{SPEAKER_LABEL.ada}</span>
      <span className="v2-gem v2-gem-4" aria-hidden />
      <span><AudioLines aria-hidden />{SPEAKER_LABEL.kerem}</span>
    </div>
  );
}

/** Başlık bir konu seçildiği izlenimi vermemeli. */
export function SourceTitle({ job, hasPrep }: { job: FlowJob; hasPrep: boolean }) {
  const titles = {
    kartlar: <>Hatırlamak <em>için.</em></>,
    test: <>Neyi sınayalım?</>,
    "dogru-yanlis": <>Doğru mu, <em>yanlış mı?</em></>,
    sozlu: <>Sözlü <em>provası</em></>,
    yazili: <>Yazılıya <em>hazırlan.</em></>,
    anlat: <>Öğretmen <em>sensin.</em></>,
    podcast: hasPrep ? <>İki ses, <em>bir konu.</em></> : <>Bir soruyla <em>başla.</em></>,
    video: <>Bir dakikada <em>adım adım.</em></>,
  };
  return <p className="st-source-title">{titles[job]}</p>;
}

/** Kaynak seçiminde gerçek ilk konuyu *örnek* olarak kullanır. Henüz seçim yapılmadı. */
export function MaterialPreview({ job, first }: { job: FlowJob; first?: FlowPrep }) {
  const example = first?.topics[0]?.label;
  switch (job) {
    case "kartlar":
      return (
        <div className="st-stack">
          <span>Örnek kart · Ön yüz</span>
          <strong>{example ? `${example} konusunu nasıl açıklarsın?` : "Ana fikir nedir?"}</strong>
          <small>Yanıt kartın arkasında.</small>
        </div>
      );
    case "test":
      return (
        <div className="st-curve">
          <svg viewBox="0 0 300 108" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 84H288M148 8V99" strokeOpacity=".44" strokeWidth="1" />
            <path d="M35 9Q148 154 264 9" strokeWidth="3" />
            <path d="M94 84V65H148" strokeDasharray="4 4" />
            <circle cx="94" cy="65" r="4" fill="currentColor" />
          </svg>
          <small>Örnek grafik</small>
        </div>
      );
    case "dogru-yanlis":
      return (
        <div className="st-twin" aria-hidden>
          <Check /><span className="v2-gem v2-gem-1" /><X />
        </div>
      );
    case "sozlu":
      return (
        <div className="st-quote">
          <Mic aria-hidden size={20} />
          <div><small>Örnek sözlü sorusu</small><strong>“Bu konuyu günlük hayattan bir örnekle nasıl açıklarsın?”</strong></div>
        </div>
      );
    case "yazili":
      return (
        <div className="st-ticket">
          <PenLine aria-hidden size={21} />
          <div>
            <small>Yazılı provası</small>
            <strong>{example ? `Örnek konu · ${example}` : "Soruları kendi cümlelerinle yanıtla."}</strong>
            {first?.daysLeft != null && first.daysLeft >= 0 ? (
              <span>{first.daysLeft === 0 ? "Bugün" : `${first.daysLeft} gün kaldı`}</span>
            ) : null}
          </div>
        </div>
      );
    case "anlat":
      return (
        <div className="st-leaf">
          <small>Anlatacağım konu</small>
          <strong>Bir arkadaşına anlatır gibi kısa bir örnekle başla.</strong>
        </div>
      );
    case "podcast":
      return first ? (
        <div className="st-disc" aria-hidden><span className="v2-gem v2-gem-4" /></div>
      ) : (
        <div className="st-leaf">
          <CircleHelp aria-hidden size={21} />
          <strong>Dinlemek istediğim konu</strong>
          <small>Dinlemek istediğin konuyu yaz ya da notunu ekle.</small>
        </div>
      );
    case "video":
      return <Storyboard />;
  }
}

export function TopicGauge({ count, limit }: { count: number; limit: number }) {
  return (
    <div className="st-gauge" role="status">
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="43" fill="none" stroke="currentColor" strokeWidth="5" strokeOpacity=".14" />
        <circle cx="50" cy="50" r="43" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round"
          pathLength="100" strokeDasharray={`${count / limit * 100} 100`} transform="rotate(-90 50 50)" />
      </svg>
      <strong>{count} / {limit}</strong>
      <span>Seçili konu</span>
    </div>
  );
}
