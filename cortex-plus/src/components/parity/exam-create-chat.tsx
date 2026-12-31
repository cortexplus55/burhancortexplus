"use client";

import { ProgrammeNote } from "./programme-note";
import type { ProgrammeSource } from "@/lib/curriculum/university-courses";

import { CREDIT_COSTS, creditLabel } from "@/lib/credits/config";
import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useMemo, useRef, useState } from "react";
import { currentDraftOwner, DRAFT_OWNER_HEADER, dropExamWizardDraft } from "@/lib/learning/exam-wizard-draft";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PLAN_NODE_META, type PlanNodeDraft } from "@/lib/learning/exam-prep-plan";
import { DEFAULT_STUDY_DAYS } from "@/lib/learning/exam-schedule-v2";
import { CreditGate } from "@/components/paywall/credit-gate";
import { FREE_PREP_LIMIT_CODE, FREE_PREP_LIMIT_MESSAGE } from "@/lib/billing/free-tier-copy";
import { subjectSuggestions } from "@/lib/learning/subjects";
import { DEFAULT_FAMILIARITY, FAMILIARITY_OPTIONS, type Familiarity } from "@/lib/learning/session-signals";

type Draft = { university?: ProgrammeSource; title: string; examType: string; topics: string[] };
type ChatMsg = { role: "user" | "assistant"; content: string };

const WEEKDAYS: { id: number; label: string }[] = [
  { id: 1, label: "Pzt" },
  { id: 2, label: "Sal" },
  { id: 3, label: "Çar" },
  { id: 4, label: "Per" },
  { id: 5, label: "Cum" },
  { id: 6, label: "Cmt" },
  { id: 7, label: "Paz" },
];

function tomorrowIso() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function ExamCreateChat({
  initialDocumentId = null,
  recentSubjects = [],
  initialSubject = null,
  initialPrompt = null,
  autoStart = false,
  initialExamDate,
  initialTarget,
  topicOnly = false,
  prepLimitReached = false,
}: {
  /** Stage 9 — deep link from topic map / docs list. */
  initialDocumentId?: string | null;
  /** Öğrencinin daha önce çalıştığı dersler — öneri çiplerinin ilk sırası. */
  recentSubjects?: string[];
  /** Katalog kartından gelen ders; hazırlığın exam_type'ı olur. */
  initialSubject?: string | null;
  /** Katalog kartından gelen ilk mesaj; kutuya yazılı gelir, öğrenci gönderir. */
  initialPrompt?: string | null;
  /** Hazır müfredat seçiminden gelince ilk istem kendiliğinden gönderilir (29 Ekim 2026). */
  autoStart?: boolean;
  /** Ücretsiz hesabın tek hazırlık hakkı dolu: ilk mesajda kapı açılır. */
  prepLimitReached?: boolean;
  /** Sihirbazda seçilen sınav tarihi (YYYY-MM-DD): yeniden sorulmaz. */
  initialExamDate?: string;
  /** Sihirbazda seçilen hedef puan. */
  initialTarget?: number;
  /** "Belgem yok" ile gelindi: belge seçici gösterilmez (her hazırlığın kendi materyali). */
  topicOnly?: boolean;
}) {
  const router = useRouter();
  const [draftOwner] = useState(currentDraftOwner);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "assistant",
      content: initialExamDate
        ? "Sınavında neler var, söyle. Konuları birlikte netleştirelim; yolunu çıkaracağım."
        : "Sınavında neler var, söyle. Konuları birlikte netleştirelim; sonra tarihi seçip yolunu çıkaracağım.",
    },
  ]);
  const [draft, setDraft] = useState<Draft>({
    title: "",
    examType: initialSubject ?? "Serbest",
    topics: [],
  });
  const [input, setInput] = useState(initialPrompt ?? "");
  const [examDate, setExamDate] = useState(initialExamDate ?? "");
  const [needDate, setNeedDate] = useState(false);
  const [preview, setPreview] = useState<PlanNodeDraft[]>([]);
  const [days, setDays] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const [paywallMessage, setPaywallMessage] = useState("Plan çıkarmak için kullanım hakkın doldu.");
  const [docs, setDocs] = useState<{ id: string; fileName: string }[]>([]);
  const [documentId, setDocumentId] = useState<string | null>(initialDocumentId);
  const [intakeMode, setIntakeMode] = useState<"legacy" | "v2">("legacy");
  const [dailyMinutes, setDailyMinutes] = useState(45);
  // Seçilmezse her gün (takvimin varsayılanıyla aynı; 19 Ekim 2026).
  const [studyDays, setStudyDays] = useState<number[]>([...DEFAULT_STUDY_DAYS]);
  const [hardTopics, setHardTopics] = useState<string[]>([]);
  const [prefStyle, setPrefStyle] = useState<"examples" | "theory" | "mixed">("mixed");
  const [prefPace, setPrefPace] = useState<"slow" | "normal" | "fast">("normal");
  // Aşinalık kurulumda bir kez (18 Ekim 2026): dersler bu düzeyle önceden yazılır.
  const [familiarity, setFamiliarity] = useState<Familiarity>(DEFAULT_FAMILIARITY);

  useEffect(() => {
    let alive = true;
    void fetch("/api/documents")
      .then((res) => (res.ok ? res.json() : { documents: [] }))
      .then((data: { documents?: { id: string; fileName: string }[] }) => {
        if (alive) setDocs(data.documents ?? []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Belge seçilince kredi harcamadan v2 profil / konu haritası var mı bak.
  useEffect(() => {
    if (!documentId) {
      setIntakeMode("legacy");
      return;
    }
    let alive = true;
    void fetch("/api/learning/exam-prep/intake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId, probeOnly: true }),
    })
      .then(async (res) => {
        if (!alive || !res.ok) return;
        const payload = await res.json().catch(() => ({}));
        if (payload.intakeMode === "v2" || payload.intakeMode === "legacy") {
          setIntakeMode(payload.intakeMode);
        }
        if (payload.intakeMode === "v2" && payload.draft?.topics?.length) {
          setDraft((prev) => ({
            ...prev,
            topics: payload.draft.topics,
            title: prev.title || payload.draft.title || prev.title,
          }));
          setNeedDate(true);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [documentId]);

  const canStart = Boolean(examDate && draft.topics.length && draft.title);
  const showProfile = intakeMode === "v2" && (needDate || draft.topics.length >= 2);

  const grouped = useMemo(() => {
    const map = new Map<number, PlanNodeDraft[]>();
    for (const node of preview) {
      map.set(node.dayIndex, [...(map.get(node.dayIndex) ?? []), node]);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [preview]);

  function toggleStudyDay(day: number) {
    setStudyDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort(),
    );
  }

  function toggleHardTopic(topic: string) {
    setHardTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic],
    );
  }

  // Hazır müfredat seçici dolu istemle gelir: öğrenci bir de "gönder"e basmasın, konu listesi hemen çıksın.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || !initialPrompt || autoStarted.current) return;
    autoStarted.current = true;
    void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function send(nextDate?: string) {
    const text = input.trim();
    if (!nextDate && !text) return;
    if (prepLimitReached) {
      setPaywallMessage(FREE_PREP_LIMIT_MESSAGE);
      setPaywall(true);
      return;
    }
    const history = nextDate
      ? messages
      : [...messages, { role: "user" as const, content: text }];
    if (!nextDate) {
      setMessages(history);
      setInput("");
    }
    setLoading(true);
    try {
      const res = await fetch("/api/learning/exam-prep/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history,
          examDate: nextDate || examDate || undefined,
          documentId: documentId ?? undefined,
          dailyMinutes: intakeMode === "v2" ? dailyMinutes : undefined,
          studyDays: intakeMode === "v2" ? studyDays : undefined,
          hardTopics: intakeMode === "v2" ? hardTopics : undefined,
          learningPreferences:
            intakeMode === "v2"
              ? { style: prefStyle, pace: prefPace }
              : undefined,
        }),
      });
      if (res.status === 402) {
        setPaywall(true);
        return;
      }
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(payload.error ?? "Yanıt alınamadı.");
        return;
      }
      setMessages((prev) => [...prev, { role: "assistant", content: payload.reply }]);
      // Seçilmiş ders (sihirbaz ya da katalog) sunucunun taslağıyla ezilmez; canlıda "Kimya" seçilip
      // hazırlık "Serbest" diye kaydedildi (19 Ekim 2026).
      if (payload.draft) setDraft(initialSubject ? { ...payload.draft, examType: initialSubject } : payload.draft);
      setNeedDate(Boolean(payload.needDate));
      setPreview(payload.preview ?? []);
      setDays(payload.days ?? null);
      if (payload.intakeMode === "v2" || payload.intakeMode === "legacy") {
        setIntakeMode(payload.intakeMode);
      }
    } catch {
      toast.error("Bağlantı hatası.");
    } finally {
      setLoading(false);
    }
  }

  async function startPlan() {
    if (!canStart) return;
    setStarting(true);
    try {
      const res = await fetch("/api/learning/exam-prep/create", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(draftOwner ? { [DRAFT_OWNER_HEADER]: draftOwner } : {}) },
        body: JSON.stringify({
          title: draft.title,
          examType: draft.examType,
          topics: draft.topics,
          examDate,
          familiarity,
          documentId: documentId ?? undefined,
          ...(initialTarget ? { targetScore: initialTarget } : {}),
          ...(intakeMode === "v2"
            ? {
                dailyMinutes,
                studyDays,
                hardTopics,
              }
            : {}),
          learningPreferences: intakeMode === "v2" || draft.university?.englishTerms ? {
            ...(intakeMode === "v2" && { style: prefStyle, pace: prefPace }),
            ...(draft.university?.englishTerms && { language: "tr", examTermLanguage: "en" }),
          } : undefined,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.status === 402) {
        setPaywallMessage(payload.code === FREE_PREP_LIMIT_CODE ? FREE_PREP_LIMIT_MESSAGE : (payload.error ?? paywallMessage));
        setPaywall(true);
        return;
      }
      if (!res.ok) {
        toast.error(payload.error ?? "Plan bu sefer gelmedi. Yeniden dene.");
        return;
      }
      if (payload.schedule?.summary) {
        toast.message(payload.schedule.summary);
        if (!payload.schedule.fits && payload.schedule.optionsIfTight?.length) {
          toast.warning(
            "Süre yetmiyor — günlük süreyi artır, önceliklendir veya kapsamı daralt.",
          );
        }
      } else {
        toast.success(`${days ?? ""} günlük planın hazır.`);
      }
      // Sihirbazdan "Belgem yok" ile gelindiyse o taslak bu hazırlıktı: silinir. Yoksa Sınavlar'da
      // "Taslaklar" ve sihirbaz "Kaldığın yerden devam ediyorsun" diye kurulmuş hazırlığı geri getiriyordu.
      if (topicOnly && draftOwner === currentDraftOwner()) void dropExamWizardDraft();
      router.push(`/deneme-sinavlari/${payload.prepId}`);
      router.refresh();
    } catch {
      toast.error("Bağlantı hatası.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div {...studioScreen(27)} className="cp-exam-page cp-wizard cp-wizard--flow">
      <div className="cp-wizard-progress" aria-hidden>
        <div
          className="cp-wizard-progress-fill"
          style={{ width: canStart ? "100%" : needDate ? "70%" : "35%" }}
        />
      </div>

      <h1>Sınavında neler var?</h1>
      <div className="cp-exam-intake">
        {messages.map((message, index) => (
          <p
            key={`${message.role}-${index}`}
            className={message.role === "user" ? "cp-exam-intake-user" : "cp-exam-intake-ai"}
          >
            {message.content}
          </p>
        ))}
      </div>

      {draft.topics.length > 0 && !documentId && (
        draft.university ? <>
          <ProgrammeNote source={draft.university} />
          <p className="cp-exam-source-note">Ders anlatımı genel bilgiye dayanır. Konuları değiştirmek için aşağıya yazabilirsin.</p>
        </> : <p className="cp-exam-source-note">Genel içerik önerisi. Okulunun programı doğrulanmadı. Konuları değiştirmek için aşağıya yazabilirsin.</p>
      )}
      {draft.topics.length ? (
        <ol className="cp-topic-numbered-list">
          {draft.topics.map((topic, index) => (
            <li key={`${topic}-${index}`}>
              <span className="cp-topic-num">{index + 1}</span>
              <span className="cp-topic-label">{topic}</span>
            </li>
          ))}
        </ol>
      ) : null}

      {needDate || draft.topics.length >= 2 ? (
        <label className="cp-field">
          <span>Sınav tarihi</span>
          <input
            type="date"
            min={tomorrowIso()}
            value={examDate}
            onChange={(event) => setExamDate(event.target.value)}
          />
        </label>
      ) : null}

      {needDate || draft.topics.length >= 2 ? (
        <fieldset className="cp-field">
          <legend>Bu derse ne kadar aşinasın?</legend>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }} role="group" aria-label="Aşinalık">
            {FAMILIARITY_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className="cp-back-pill"
                aria-pressed={familiarity === option.id}
                onClick={() => setFamiliarity(option.id)}
              >
                <span aria-hidden>{option.emoji}</span> {option.title}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      {!topicOnly && docs.length && (needDate || draft.topics.length >= 2) ? (
        <label className="cp-field">
          <span>Hangi kaynaktan çalışalım?</span>
          <select
            value={documentId ?? ""}
            onChange={(event) => {
              setDocumentId(event.target.value || null);
              setIntakeMode("legacy");
            }}
          >
            <option value="">Belge kullanma — konudan çalış</option>
            {docs.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.fileName}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {showProfile ? (
        <div className="cp-exam-intake" style={{ gap: "0.75rem" }}>
          <p className="text-sm text-[var(--cp-muted)]">
            Öğrenme profilin (sonra düzenlenebilir). Zor bulduğun konular öz-bildirimdir;
            tanışma testi ölçülen seviyeyi ayrı kaydeder.
          </p>
          <label className="cp-field">
            <span>Günlük süre üst sınırı (dakika)</span>
            <input
              type="number"
              min={5}
              max={480}
              step={5}
              value={dailyMinutes}
              onChange={(event) => setDailyMinutes(Number(event.target.value) || 45)}
            />
          </label>
          <fieldset className="cp-field">
            <legend>Çalışma günleri</legend>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
              {WEEKDAYS.map((day) => (
                <button
                  key={day.id}
                  type="button"
                  className="cp-back-pill"
                  aria-pressed={studyDays.includes(day.id)}
                  onClick={() => toggleStudyDay(day.id)}
                >
                  {day.label}
                </button>
              ))}
            </div>
          </fieldset>
          {draft.topics.length ? (
            <fieldset className="cp-field">
              <legend>Zor bulduğun konular (öz-bildirim)</legend>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                {draft.topics.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    className="cp-back-pill"
                    aria-pressed={hardTopics.includes(topic)}
                    onClick={() => toggleHardTopic(topic)}
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          <label className="cp-field">
            <span>Nasıl öğrenmek istersin?</span>
            <select
              value={prefStyle}
              onChange={(event) =>
                setPrefStyle(event.target.value as "examples" | "theory" | "mixed")
              }
            >
              <option value="examples">Örneklerle</option>
              <option value="theory">Kuram / tanım</option>
              <option value="mixed">Karışık</option>
            </select>
          </label>
          <label className="cp-field">
            <span>Tempo</span>
            <select
              value={prefPace}
              onChange={(event) =>
                setPrefPace(event.target.value as "slow" | "normal" | "fast")
              }
            >
              <option value="slow">Yavaş</option>
              <option value="normal">Normal</option>
              <option value="fast">Hızlı</option>
            </select>
          </label>
        </div>
      ) : null}

      {canStart && preview.length === 0 ? (
        <button
          type="button"
          className="cp-exam-continue cp-exam-continue--primary"
          disabled={loading}
          onClick={() => void send(examDate)}
        >
          {loading ? "Yol hazırlanıyor…" : "Çalışma yolunu hazırla"}
        </button>
      ) : null}

      {grouped.length ? (
        <div className="cp-exam-plan-preview">
          <p className="cp-lesson-kicker">{days} günlük yol</p>
          {grouped.map(([day, nodes]) => (
            <section key={day}>
              <h2>Gün {day}</h2>
              <ul>
                {nodes.map((node) => (
                  <li key={`${day}-${node.sortOrder}`}>
                    {/* Konu konu yolda başlık konuyu taşır ("Mol kavramı · Ders"); eski kalıpta türün adı. */}
                    {node.title?.trim() || PLAN_NODE_META[node.kind].title}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <button
            type="button"
            className="cp-exam-continue cp-exam-continue--primary"
            disabled={starting || !canStart}
            onClick={() => void startPlan()}
          >
            {starting ? "Kuruluyor…" : `${days} günlük planını başlat`}
            {!starting && !documentId && ` · ${creditLabel(CREDIT_COSTS.roadmap_without_document)}`}
          </button>
        </div>
      ) : null}

      {/*
        Boş kutu "ne yazacağım" duraksaması yapıyor. Çipler öğrencinin kendi
        derslerinden başlıyor; yeni öğrenciye yaygın dersler düşüyor.
        Konuyu yine öğrenci yazıyor — çip sadece ilk cümleyi kuruyor.
      */}
      {!draft.topics.length && !loading ? (
        <div className="cp-exam-chips">
          {subjectSuggestions(recentSubjects).map((subject) => (
            <button
              key={subject}
              type="button"
              className="cp-exam-chip"
              onClick={() => setInput(`${subject} sınavım var.`)}
            >
              {subject}
            </button>
          ))}
        </div>
      ) : null}

      <label className="cp-field">
        <span className="sr-only">Mesaj</span>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Sınavında ne var söyle"
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void send();
            }
          }}
        />
      </label>
      <button
        type="button"
        className="cp-exam-continue cp-exam-continue--primary"
        disabled={loading || !input.trim()}
        onClick={() => void send()}
      >
        {loading ? "Dinliyorum…" : "Gönder"}
      </button>

      <CreditGate
        open={paywall}
        onOpenChange={setPaywall}
        message={paywallMessage}
        returnPath="/deneme-sinavlari/olustur"
      />
    </div>
  );
}
