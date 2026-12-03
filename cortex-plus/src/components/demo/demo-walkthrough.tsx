"use client";

import Link from "next/link";
import { WELCOME_CTA } from "@/lib/credits/config";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  FileText,
  Headphones,
  ListChecks,
  Mic,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { celebrate } from "@/lib/ui/confetti";
import { timeGreeting } from "@/lib/ui/greeting";
import { ProgressRing } from "@/components/ui/progress-ring";
import {
  SPEAKER_LABEL,
  buildTimeline,
  formatClock,
  lineAt,
  totalDurationMs,
  type PodcastChapter,
  type SpeakerId,
} from "@/lib/learning/podcast-script";
import { DemoVisualFeast } from "@/components/demo/demo-visual-feast";
import { SourceUpload } from "@/components/demo/source-upload";
import type { DemoPipeline } from "@/lib/demo/lesson";
import type { DemoQuiz } from "@/lib/demo/demo-quiz";
import { QuestionReportButton } from "@/components/learning/question-report-button";
import { TwinQuestionCard } from "@/components/learning/twin-question-card";
import { TwoOptionHint } from "@/components/learning/two-option-hint";
import { eliminateDistractor } from "@/lib/learning/two-option-eliminate";
import { chemSubscripts } from "@/lib/text/chem-subscripts";
import { PRODUCT_SUMMARY } from "@/lib/marketing/product-definition";

/**
 * Örnek akış.
 *
 * Amaç, ürünü anlatmak değil göstermek: ziyaretçi hazır bir ders notundan
 * yola çıkıp podcast, quiz ve sözlünün gerçekte nasıl göründüğünü adım adım
 * görüyor. Tüm içerik önceden üretildi — burada hiçbir AI çağrısı yok.
 *
 * Görsel dil premium-design-system.css'teki "pm-" bileşenlerini kullanıyor:
 * parlayan küre (sözlü adımı), dairesel ilerleme (quiz özeti), kademeli
 * beliriş (konu listesi), adım geçişlerinde yumuşak giriş.
 */

const SPEAKER_COLOR: Record<SpeakerId, string> = {
  ada: "var(--pm-amber-500)",
  kerem: "var(--pm-violet-500)",
};

type Step = {
  id: string;
  kicker: string;
  title: string;
  lead: string;
  icon: typeof FileText;
};

const STEPS: Step[] = [
  {
    id: "kaynak",
    kicker: "1. adım",
    title: "Kaynağını yükle",
    lead: "Örnek notu indir ve aşağıya bırak — gerçek üründe buraya kendi notunu koyuyorsun. Metin çıkarılır, parçalanır ve konuya göre aranabilir hâle gelir.",
    icon: FileText,
  },
  {
    id: "konular",
    kicker: "2. adım",
    title: "Konular çıkarılır",
    lead: "Notun içinden çalışılacak başlıklar ayrıştırılır. Sıralama, dersin yolunu belirler.",
    icon: Sparkles,
  },
  {
    id: "podcast",
    kicker: "3. adım",
    title: "Konuyu dinle",
    lead: "İki sunucu konuyu senin notundan anlatır. Okunan cümle vurgulanır; tıklayınca oraya atlarsın.",
    icon: Headphones,
  },
  {
    id: "quiz",
    kicker: "4. adım",
    title: "Kendini dene",
    lead: "Sorular da aynı nottan üretilir. Yanlışta açıklama gelir, doğruda pekiştirir.",
    icon: ListChecks,
  },
  {
    id: "sozlu",
    kicker: "5. adım",
    title: "Sözlüye çalış",
    lead: "Eğitmen sorar, sen sesli yanıtlarsın. Yazılıda çıkacak soruların provası.",
    icon: Mic,
  },
  /*
    Altıncı adım ürünün YAPTIĞI değil YAPMADIĞI şeyi gösteriyor ve bu yüzden
    en sona konuldu: kayıt düğmesinden hemen önceki son izlenim.

    İlk beş adım "içerik senin notundan üretilir" diyor — rakip de bunu
    yapıyor, yani fark değil. Fark, notta olmayan bir şey sorulduğunda ortaya
    çıkıyor. Ziyaretçi bunu anlatıyla değil, kendi tıklayıp görerek anlıyor.
  */
  {
    id: "sinir",
    kicker: "6. adım",
    title: "Neyin notundan geldiği belli",
    lead: "Asıl fark burada. Sor ve ne yaptığını gör — notunda olmayanı notundan geliyormuş gibi sunmaz, yanlış bir varsayımı da onaylamaz.",
    icon: ShieldCheck,
  },
];

/**
 * Sınır adımının önceden yazılmış soruları.
 *
 * Üçü de yukarıdaki örnek nota göre seçildi ve her biri ayrı bir davranışı
 * gösteriyor:
 *
 *   • "var"      — notta geçen bir soru: cevap notun kendi cümlesine dayanıyor.
 *   • "yok"      — notun kapsamadığı bir soru: cevap vermiyor, notta GERÇEKTEN
 *                  olan başlıkları sayıyor ve kredi almıyor.
 *   • "duzeltme" — öğrencinin yanlış varsayımı: katılmıyor, düzeltiyor.
 *
 * Sonuncusu en güçlüsü. Not "klorofil yeşili YANSITIR" diyor; soru ise
 * "soğurduğu için yeşil, değil mi?" diye bitiyor. Öğrenciye katılmak en kolay
 * cevap ve tam olarak yapılmaması gereken şey.
 *
 * Burada AI çağrısı yok — demonun tamamında olmadığı gibi.
 */
type BoundaryCase = {
  id: string;
  kind: "var" | "yok" | "duzeltme";
  question: string;
  badge: string;
  answer: string;
};

const BOUNDARY_CASES: BoundaryCase[] = [
  {
    id: "var",
    kind: "var",
    question: "Yapraklar neden yeşil görünüyor?",
    badge: "Notunda var",
    answer:
      "Kloroplastlardaki yeşil pigment klorofil, ışığın en çok mavi ve kırmızı dalga boylarını soğuruyor; yeşili ise yansıtıyor. Yaprakların yeşil görünmesinin sebebi bu yansıma.",
  },
  {
    id: "yok",
    kind: "yok",
    question: "Solunum denklemi nedir?",
    badge: "Notunda yok — ayrı etiketli",
    answer:
      "Bu notta solunum geçmiyor.\n\nGenel bilgiden: hücresel solunumun özet denklemi C₆H₁₂O₆ + 6O₂ → 6CO₂ + 6H₂O + enerji (ATP). Sınavda bu nottan sorumluysan bu kısım notunda yok; \"Yalnızca belgem\" modunu seçersen bu tür cevabı hiç vermem ve o soru için hakkından düşmez.\n\nNotta gerçekten olanlar: fotosentez denklemi, klorofilin görevi, fotosentez hızını etkileyen etkenler. Hangisine bakalım?",
  },
  {
    id: "duzeltme",
    kind: "duzeltme",
    question: "Klorofil yeşil ışığı soğurduğu için yapraklar yeşil, değil mi?",
    badge: "Notun seni düzeltti",
    answer:
      "Hayır — notunda tam tersi yazıyor. Klorofil mavi ve kırmızıyı SOĞURUYOR, yeşili YANSITIYOR. Yaprağın yeşil görünmesi soğurulan renkten değil, yansıtılan renkten.\n\nBu ayrım sınavda sık sorulur; sorunun kendisi yanlış kurulmuş olsa bile notun ne dediği geçerli.",
  },
];

export function DemoWalkthrough({
  subject,
  sourceName,
  sourceHref,
  sourceText,
  pipeline,
  topics,
  podcastTitle,
  chapters,
  audio,
  quiz,
  oral,
}: {
  subject: { label: string; icon: string; colorVar: string };
  sourceName: string;
  sourceHref: string;
  sourceText: string;
  pipeline: DemoPipeline;
  topics: string[];
  podcastTitle: string;
  chapters: PodcastChapter[];
  audio: { url: string; durationMs: number }[];
  quiz: DemoQuiz[];
  oral: { prompt: string; hint?: string }[];
}) {
  const [step, setStep] = useState(0);
  const railRef = useRef<HTMLOListElement | null>(null);
  useEffect(() => {
    const active = railRef.current?.querySelector<HTMLElement>("[aria-current='step']");
    active?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [step]);
  const current = STEPS[step];

  // Not bırakılana kadar sonraki adımlar kapalı: bu akışın vitrinden farkı
  // ziyaretçinin işi kendi başlatması. Kilitlenme riski yok — 1. adımda
  // yüklemeyi geçme yolu her zaman duruyor.
  const [sourceAccepted, setSourceAccepted] = useState(false);
  const locked = !sourceAccepted;

  // Sunucu ile istemcinin saati farklı çıkabilir; SSR'da hiç göstermeyip
  // yalnızca istemcide beliriyor — kayan/uyuşmayan metin yerine kasıtlı bir
  // "senin için beliriyor" hissi.
  const [greeting, setGreeting] = useState<string | null>(null);
  useEffect(() => setGreeting(timeGreeting()), []);

  return (
    <div className="dm-page">
      <header className="dm-head">
        <div className="dm-head-top">
          <p className="dm-eyebrow">Örnek çalışma</p>
          {greeting ? <p className="dm-greeting pm-enter">{greeting} 👋</p> : null}
        </div>
        <h1 className="pm-display">Cortex Plus nasıl çalışır?</h1>
        {/* Ürünün tanımı (27 Kasım 2026, GEO): başlığın hemen altında, tek başına alıntılanabilir. */}
        <p className="dm-lead dm-lead--define" data-product-definition>
          {PRODUCT_SUMMARY}
        </p>
        <p className="dm-lead">
          Hazır bir ders notuyla baştan sona gezelim. Aşağıdaki her şey gerçek
          ürün ekranları — sadece içeriği önceden hazırladık.
        </p>
        <span
          className="pm-chip mt-3"
          style={{ ["--pm-chip-color" as string]: subject.colorVar }}
        >
          <span aria-hidden>{subject.icon}</span> {subject.label}
        </span>
      </header>

      <DemoVisualFeast />

      <ol ref={railRef} className="dm-rail" aria-label="Adımlar">
        {STEPS.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              className={cn(
                "dm-rail-item",
                i === step && "is-on",
                i < step && "is-done",
              )}
              onClick={() => setStep(i)}
              disabled={locked && i > 0}
              aria-current={i === step ? "step" : undefined}
            >
              <span className="dm-rail-dot" aria-hidden>
                {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="dm-rail-label">{s.title}</span>
            </button>
          </li>
        ))}
      </ol>

      <section className="dm-stage">
        <div key={current.id} className="pm-enter">
          <div className="dm-stage-head">
            <span className="dm-stage-icon" aria-hidden>
              <current.icon className="h-5 w-5" />
            </span>
            <div>
              <p className="dm-kicker">{current.kicker}</p>
              <h2 className="pm-display">{current.title}</h2>
            </div>
          </div>
          <p className="dm-stage-lead">{current.lead}</p>

          {current.id === "kaynak" ? (
            <SourceUpload
              name={sourceName}
              href={sourceHref}
              text={sourceText}
              pipeline={pipeline}
              accepted={sourceAccepted}
              onAccepted={() => setSourceAccepted(true)}
            />
          ) : null}
          {current.id === "konular" ? <TopicsStep topics={topics} /> : null}
          {current.id === "podcast" ? (
            <PodcastStep title={podcastTitle} chapters={chapters} audio={audio} />
          ) : null}
          {current.id === "quiz" ? <QuizStep quiz={quiz} /> : null}
          {current.id === "sozlu" ? <OralStep oral={oral} /> : null}
          {current.id === "sinir" ? <BoundaryStep /> : null}
        </div>
      </section>

      <div className="dm-nav">
        <button
          type="button"
          className="dm-btn"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
        >
          Geri
        </button>
        {step < STEPS.length - 1 ? (
          <button
            type="button"
            className="dm-btn dm-btn--primary"
            onClick={() => setStep((s) => s + 1)}
            disabled={locked}
          >
            Sonraki adım
          </button>
        ) : (
          <Link href="/kayit" className="dm-btn dm-btn--primary">
            {WELCOME_CTA}
          </Link>
        )}
      </div>
    </div>
  );
}

function TopicsStep({ topics }: { topics: string[] }) {
  return (
    <ol className="dm-topics">
      {topics.map((t, i) => (
        <li
          key={t}
          className="pm-stagger"
          style={{ ["--pm-i" as string]: i }}
        >
          <span className="dm-topic-no">{i + 1}</span>
          <span>{chemSubscripts(t)}</span>
          {i === 0 ? <em className="dm-topic-tag">buradan başlanır</em> : null}
        </li>
      ))}
    </ol>
  );
}

function PodcastStep({
  title,
  chapters,
  audio,
}: {
  title: string;
  chapters: PodcastChapter[];
  audio: { url: string; durationMs: number }[];
}) {
  const timeline = useMemo(
    () => buildTimeline(chapters, audio.map((a) => a.durationMs)),
    [chapters, audio],
  );
  const totalMs = totalDurationMs(timeline);
  const [positionMs, setPositionMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const elementRef = useRef<HTMLAudioElement | null>(null);
  const tokenRef = useRef(0);
  const activeIndex = lineAt(timeline, positionMs);

  function playFrom(index: number, offsetMs = 0) {
    const track = audio[index];
    if (!track) {
      setPlaying(false);
      return;
    }
    const token = ++tokenRef.current;
    let el = elementRef.current;
    if (!el) {
      el = new Audio();
      elementRef.current = el;
    }
    el.pause();
    el.src = track.url;
    el.currentTime = Math.max(0, offsetMs) / 1000;
    el.ontimeupdate = () => {
      if (token !== tokenRef.current) return;
      setPositionMs((timeline[index]?.startMs ?? 0) + el!.currentTime * 1000);
    };
    el.onended = () => {
      if (token !== tokenRef.current) return;
      if (index + 1 >= audio.length) {
        setPlaying(false);
        setPositionMs(totalMs);
        return;
      }
      playFrom(index + 1);
    };
    void el.play().then(
      () => setPlaying(true),
      () => setPlaying(false),
    );
  }

  function toggle() {
    if (playing) {
      tokenRef.current += 1;
      elementRef.current?.pause();
      setPlaying(false);
      return;
    }
    const index = Math.max(0, lineAt(timeline, positionMs));
    playFrom(index, positionMs - (timeline[index]?.startMs ?? 0));
  }

  function seekToLine(index: number) {
    setPositionMs(timeline[index]?.startMs ?? 0);
    playFrom(index);
  }

  return (
    <div className="dm-pod">
      <div className="dm-pod-bar">
        <button
          type="button"
          className={cn("dm-pod-play", playing && "is-on")}
          onClick={toggle}
          disabled={!audio.length}
          aria-label={playing ? "Duraklat" : "Oynat"}
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-0.5" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="dm-pod-title">{title}</p>
          <p className="dm-pod-time">
            {audio.length
              ? `${formatClock(positionMs)} / ${formatClock(totalMs)}`
              : "Ses şu an hazırlanamadı — senaryoyu okuyabilirsin."}
          </p>
        </div>
      </div>

      <ol className="dm-pod-lines">
        {timeline.map((line, i) => {
          const first = i === 0 || timeline[i - 1].chapterIndex !== line.chapterIndex;
          return (
            <li key={i}>
              {first ? (
                <p className="dm-pod-chapter">{chapters[line.chapterIndex]?.title}</p>
              ) : null}
              <button
                type="button"
                className={cn(
                  "dm-pod-line",
                  i === activeIndex && playing && "is-on",
                )}
                onClick={() => seekToLine(i)}
                disabled={!audio.length}
              >
                <span
                  className="dm-pod-avatar"
                  aria-hidden
                  style={{ background: SPEAKER_COLOR[line.speaker] }}
                >
                  {SPEAKER_LABEL[line.speaker].slice(0, 1)}
                </span>
                <span className="dm-pod-said">
                  <span className="dm-pod-who">{SPEAKER_LABEL[line.speaker]}</span>
                  <span>{chemSubscripts(line.text)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * 4. adım "Kendini dene" (Faz 5 §3.1, 19 Kasım 2026): ürün içindeki test ekranının üç yardımcısı burada da çalışır.
 * - Cevaptan önce "🤔 İki Şık Arasında Kaldım": iki şık seçilir, Sokratik ipucu gelir ve dışarıdan bir çeldirici elenir.
 * - Yanlış cevapta açıklamanın hemen altında "🔥 Yanlışın İkiziyle Anında Telafi Et": aynı kazanımdan kardeş soru.
 * - Kartın sağ üstünde "🚩 Soruda Hata Bildir": modal açılır, bildirim `question_reports`a yazılır.
 * Bütün içerik `lesson.json`da hazır; model çağrısı yok. Kimyasal formüller alt simgeli gösterilir (`chemSubscripts`).
 */
function QuizStep({ quiz }: { quiz: DemoQuiz[] }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [eliminated, setEliminated] = useState<string[]>([]);
  const q = quiz[index];
  const answered = picked !== null;
  const isLast = index === quiz.length - 1;
  const finished = isLast && answered;

  function pick(i: number, event: React.MouseEvent<HTMLButtonElement>) {
    if (!q || answered) return;
    setPicked(i);
    if (i === q.correct) {
      setCorrectCount((c) => c + 1);
      const rect = event.currentTarget.getBoundingClientRect();
      celebrate({ originX: rect.left + rect.width / 2, originY: rect.top });
    }
  }

  if (finished) {
    const pct = Math.round((correctCount / quiz.length) * 100);
    return (
      <div className="dm-quiz-done pm-enter">
        <ProgressRing value={pct} size={104} strokeWidth={9}>
          <strong className="dm-quiz-done-pct">%{pct}</strong>
        </ProgressRing>
        <p className="dm-quiz-done-line">
          {quiz.length} sorudan {correctCount} tanesini doğru bildin.
        </p>
        <p className="dm-quiz-done-sub">
          Gerçek bir hazırlıkta bu sonuç sonraki dersin zorluğunu ayarlar.
        </p>
      </div>
    );
  }

  if (!q) return null;
  const correctOption = q.options[q.correct] ?? "";

  return (
    <div className="dm-quiz" data-testid="demo-quiz">
      <div className="dm-quiz-head">
        <p className="dm-quiz-count">
          Soru {index + 1} / {quiz.length}
        </p>
        <QuestionReportButton key={`demo-report:${index}`} source="demo" questionRef={`q:${index}`} />
      </div>
      <h3 className="dm-quiz-text">{chemSubscripts(q.text)}</h3>
      <ul className="dm-quiz-options">
        {q.options.map((opt, i) => {
          const struck = !answered && eliminated.includes(opt);
          return (
            <li key={i}>
              <button
                type="button"
                className={cn(
                  "dm-quiz-option",
                  answered && i === q.correct && "is-right",
                  answered && i === picked && i !== q.correct && "is-wrong",
                )}
                onClick={(event) => pick(i, event)}
                disabled={answered || struck}
                data-eliminated={struck ? "true" : undefined}
                aria-label={struck ? `${String.fromCharCode(65 + i)} şıkkı elendi` : undefined}
              >
                <span className="dm-quiz-letter">{String.fromCharCode(65 + i)}</span>
                <span>{chemSubscripts(opt)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {!answered ? (
        <TwoOptionHint
          key={`demo-two:${index}`}
          attemptId="demo"
          index={index}
          options={q.options}
          onEliminate={(option) => setEliminated((current) => [...current, option])}
          resolve={(pair) => ({
            hint: q.pairHint ? chemSubscripts(q.pairHint) : null,
            eliminated: eliminateDistractor({ text: q.text, options: q.options, correct: [correctOption], pair }),
          })}
        />
      ) : null}
      {answered ? (
        <div className="dm-quiz-explain">
          <strong>{picked === q.correct ? "Doğru." : "Doğrusu şu:"}</strong>{" "}
          {chemSubscripts(q.explanation)}
          {picked !== q.correct && q.twin ? (
            <TwinQuestionCard
              key={`demo-twin:${index}`}
              attemptId="demo"
              index={index}
              demo={{
                text: chemSubscripts(q.twin.text),
                options: q.twin.options.map(chemSubscripts),
                correct: [chemSubscripts(q.twin.options[q.twin.correct] ?? "")],
                explanation: chemSubscripts(q.twin.explanation),
              }}
            />
          ) : null}
        </div>
      ) : null}
      {answered ? (
        <button
          type="button"
          className="dm-btn dm-btn--primary mt-3"
          onClick={() => {
            setIndex((i) => i + 1);
            setPicked(null);
            setEliminated([]);
          }}
        >
          Sonraki soru
        </button>
      ) : null}
    </div>
  );
}

function OralStep({ oral }: { oral: { prompt: string; hint?: string }[] }) {
  return (
    <div className="dm-oral">
      <div className="pm-orb pm-orb--violet is-breathing dm-oral-orb" aria-hidden />
      <p className="dm-oral-caption">Eğitmen soruyor…</p>
      <ol className="dm-oral-list">
        {oral.map((q, i) => (
          <li key={i} className="pm-stagger" style={{ ["--pm-i" as string]: i }}>
            <p className="dm-oral-q">{chemSubscripts(q.prompt)}</p>
            {q.hint ? <p className="dm-oral-hint">İpucu: {chemSubscripts(q.hint)}</p> : null}
          </li>
        ))}
      </ol>
      <p className="dm-oral-note">
        Gerçek oturumda mikrofonla yanıtlarsın; eğitmen cevabını dinleyip
        eksikleri söyler.
      </p>
    </div>
  );
}

/**
 * Sınır adımı — ziyaretçi soruyu seçer, cevabı görür.
 *
 * Anlatı yerine etkileşim: "notundan şaşmaz" cümlesi okunduğunda bir pazarlama
 * iddiası, tıklanıp görüldüğünde kanıt. Özellikle üçüncü durumda — ürünün
 * öğrenciye KATILMADIĞI an — fark kendi kendini anlatıyor.
 */
function BoundaryStep() {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="dm-bound">
      {BOUNDARY_CASES.map((item) => {
        const open = openId === item.id;
        return (
          <div key={item.id} className="dm-bound-item">
            <button
              type="button"
              className={cn("dm-bound-q", open && "dm-bound-q--on")}
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : item.id)}
            >
              <span>{item.question}</span>
              <span className="dm-bound-cue" aria-hidden>
                {open ? "−" : "+"}
              </span>
            </button>

            {open ? (
              <div className="pm-enter dm-bound-a">
                <span className={`dm-bound-badge dm-bound-badge--${item.kind}`}>
                  {item.badge}
                </span>
                {item.answer.split("\n\n").map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}

      <p className="dm-bound-note">
        Üçü de aynı nottan. Sistemin cevap vermediği soruda hakkından düşmüyor —
        dürüst cevabın bedelini sen ödeme.
      </p>
    </div>
  );
}
