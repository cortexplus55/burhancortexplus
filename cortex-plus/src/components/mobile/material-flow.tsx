"use client";

import { studioScreen } from "@/lib/studio-screen";
import { MaterialPreview, materialScreen, ProductionArt, SourceTitle, TopicGauge } from "./material-preview";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  FileUp,
  Loader2,
  PencilLine,
  X,
} from "lucide-react";
import { useUniversalDocumentUpload } from "@/lib/documents/use-universal-upload";
import {
  postDocumentProcess,
  requestDocumentProcessing,
} from "@/lib/documents/process-session";
import { DOCUMENT_UPLOAD_ACCEPT } from "@/lib/documents/upload-accept";
import { photoSetProgressLine } from "@/lib/learning/exam-wizard-copy";
import { setNativeBackHandler } from "@/lib/platform/native-back-intercept";
import {
  filterTopics,
  FLOW_FILTER_LABEL,
  FLOW_MAX_TOPICS,
  multiTopic,
  topicsButtonLabel,
  FLOW_JOB_INFO,
  FLOW_TOPIC_STATUS_LABEL,
  flowCreateLabel,
  flowLaunchHref,
  materialCards,
  withoutMaterialCard,
  prepLine,
  topicFilters,
  validTypedTopic,
  type FlowJob,
  type FlowMaterial,
  type FlowPrep,
  type FlowTopicFilter,
} from "@/lib/mobile/material-flow";
import { cn } from "@/lib/utils";
import "@/styles/mobile.css";

type Step = "source" | "topics" | "summary";

const STEP_INDEX: Record<Step, number> = { source: 1, topics: 2, summary: 3 };

/** Kaynak ekranında baştan görünen hazırlık sayısı; kalanı "Tüm hazırlıklar" ile açılır. */
const PREPS_SHOWN = 3;

/**
 * "Ne hakkında olsun?" akışı (10 Aralık 2026, mobil kalite paketi PR-6): kaynak → konular → materyal özeti. Son düğme
 * bugünkü stüdyo sayfasını seçimle ve kendiliğinden başlatmayla açar; uç, kredi yolu ve bekleme ekranı aynı. Uçlar
 * tek konu ve tek belge aldığı için seçim tek materyaldir (tek konu ya da hazırlığın tamamı). Android geri tuşu her
 * ekranda bir geri.
 */
export function MaterialFlow({
  job,
  preps,
}: {
  job: FlowJob;
  preps: readonly FlowPrep[];
}) {
  const router = useRouter();
  const info = FLOW_JOB_INFO[job];
  const video = job === "video";
  const [step, setStep] = useState<Step>("source");
  const [prepId, setPrepId] = useState<string | null>(null);
  // Seçilen konular, seçim sırasıyla (video tek konu; öbürleri en çok FLOW_MAX_TOPICS).
  const [picked, setPicked] = useState<string[]>([]);
  const multi = multiTopic(job);
  const [filter, setFilter] = useState<FlowTopicFilter>("all");
  const [material, setMaterial] = useState<FlowMaterial | null>(null);
  const [allPreps, setAllPreps] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const prep = preps.find((item) => item.id === prepId) ?? null;
  const filters = useMemo(
    () => (prep ? topicFilters(prep.topics) : ["all" as const]),
    [prep],
  );
  const topics = prep
    ? filterTopics(prep.topics, filters.includes(filter) ? filter : "all")
    : [];

  const back = (): boolean => {
    if (step === "summary") {
      setStep(
        material?.kind === "prep-topic" ||
          material?.kind === "prep-topics" ||
          material?.kind === "prep-all"
          ? "topics"
          : "source",
      );
      return true;
    }
    if (step === "topics") {
      setStep("source");
      return true;
    }
    return false;
  };

  // Android geri tuşu: ekran içinde bir geri; ilk ekranda sayfanın kendi geri hareketi.
  useEffect(() => {
    setNativeBackHandler(() => back());
    return () => setNativeBackHandler(null);
  });

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  const engine = useUniversalDocumentUpload(
    { lanes: 1, photoSet: true, fastStart: false, single: true },
    {
      process: async ({ documentId, item }) => {
        setBusy("Belgen okunuyor…");
        const result = await requestDocumentProcessing({
          documentId,
          post: postDocumentProcess,
        });
        if (!result.ok) {
          toast.error(
            typeof result.body?.error === "string"
              ? result.body.error
              : "Belge bu sefer işlenemedi; yeniden dene.",
          );
          return "stop";
        }
        setMaterial({
          kind: "document",
          documentId,
          fileName: item.file.name || "Belgen",
        });
        setStep("summary");
        return true;
      },
    },
  );

  async function upload(files: File[]) {
    setBusy("Yükleniyor…");
    try {
      const result = await engine.run(files);
      if (result.failed.length && !result.stopped)
        toast.error(result.firstError ?? "Belge yüklenemedi.");
    } finally {
      setBusy(null);
    }
  }

  const pickPrep = (id: string) => {
    setPrepId(id);
    setPicked([]);
    setFilter("all");
    setStep("topics");
  };

  const useTopics = () => {
    if (!prep) return;
    const chosen = picked
      .map((id) => prep.topics.find((item) => item.id === id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    const topic = chosen.length === 1 ? chosen[0] : null;
    if (chosen.length >= 2 && multi) {
      setMaterial({
        kind: "prep-topics",
        prepId: prep.id,
        prepTitle: prep.title,
        topics: chosen.map((item) => ({ id: item.id, label: item.label })),
        documentId: prep.documentId,
      });
    } else if (topic) {
      setMaterial({
        kind: "prep-topic",
        prepId: prep.id,
        prepTitle: prep.title,
        topicId: topic.id,
        topicLabel: topic.label,
        documentId: prep.documentId,
      });
    } else if (!video) {
      setMaterial({
        kind: "prep-all",
        prepId: prep.id,
        prepTitle: prep.title,
        documentId: prep.documentId,
      });
    } else {
      return;
    }
    setStep("summary");
  };

  const launch = () => {
    if (!material) return;
    const href = flowLaunchHref(job, material);
    if (!href) return;
    setLaunching(true);
    router.push(href);
  };

  const visiblePreps = allPreps ? preps : preps.slice(0, PREPS_SHOWN);
  const cards = material ? materialCards(material) : [];
  const card = cards[0] ?? null;

  return (
    <div {...studioScreen(materialScreen(job, step, preps.length > 0))} className="cxm-flow" data-step={step}>
      <div className="cxm-flow-head">
        {step === "source" ? (
          <Link href="/araclar" className="cxm-flow-back" aria-label="Geri">
            <ArrowLeft aria-hidden />
          </Link>
        ) : (
          <button
            type="button"
            className="cxm-flow-back"
            aria-label="Geri"
            onClick={back}
          >
            <ArrowLeft aria-hidden />
          </button>
        )}
        <span className="cxm-flow-job">{info.name}</span>
        <span
          className="cxm-flow-step"
          aria-label={`Adım ${STEP_INDEX[step]} / 3`}
        >
          {STEP_INDEX[step]} / 3
        </span>
      </div>

      {step === "source" ? (
        <section className="cxm-flow-body" aria-labelledby="cxm-flow-title">
          <h1
            id="cxm-flow-title"
            ref={headingRef}
            tabIndex={-1}
            className="cxm-flow-title"
          >
            Ne hakkında olsun?
          </h1>
          {!typing && !busy ? (
            <>
              <SourceTitle job={job} hasPrep={preps.length > 0} />
              <MaterialPreview job={job} first={preps[0]} />
            </>
          ) : null}
          {video ? (
            <p className="cxm-flow-note">
              Video bir hazırlığının tek konusundan hazırlanır.
            </p>
          ) : (
            <div className="cxm-flow-quick" role="group" aria-label="Kaynak">
              <button
                type="button"
                className="cxm-flow-quick-btn"
                disabled={Boolean(busy)}
                onClick={() => cameraRef.current?.click()}
              >
                <Camera aria-hidden />
                Fotoğraf çek
              </button>
              <button
                type="button"
                className="cxm-flow-quick-btn"
                disabled={Boolean(busy)}
                onClick={() => fileRef.current?.click()}
              >
                <FileUp aria-hidden />
                Dosya
              </button>
              <button
                type="button"
                className={cn("cxm-flow-quick-btn", typing && "is-on")}
                aria-expanded={typing}
                disabled={Boolean(busy)}
                onClick={() => setTyping((value) => !value)}
              >
                <PencilLine aria-hidden />
                Konuyu yaz
              </button>
              <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => {
                  const files = event.target.files
                    ? [...event.target.files]
                    : [];
                  event.target.value = "";
                  if (files.length) void upload(files);
                }}
              />
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={DOCUMENT_UPLOAD_ACCEPT}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => {
                  const files = event.target.files
                    ? [...event.target.files]
                    : [];
                  event.target.value = "";
                  if (files.length) void upload(files);
                }}
              />
            </div>
          )}
          {busy ? (
            <p className="cxm-flow-busy" role="status">
              <Loader2 aria-hidden className="animate-spin" />
              {engine.photoProgress
                ? photoSetProgressLine(engine.photoProgress)
                : busy}
            </p>
          ) : null}
          {typing && !video ? (
            <form
              className="cxm-flow-typed"
              onSubmit={(event) => {
                event.preventDefault();
                if (!validTypedTopic(typed)) return;
                setMaterial({ kind: "text", topic: typed.trim() });
                setStep("summary");
              }}
            >
              <label htmlFor="cxm-flow-topic" className="cxm-flow-label">
                Konu
              </label>
              <input
                id="cxm-flow-topic"
                className="cxm-flow-input"
                value={typed}
                maxLength={500}
                placeholder="Örneğin: mitoz ve mayoz farkı"
                onChange={(event) => setTyped(event.target.value)}
                autoFocus
              />
              <button
                type="submit"
                className="cxm-flow-primary"
                disabled={!validTypedTopic(typed)}
              >
                Devam
              </button>
            </form>
          ) : null}

          <h2 className="cxm-flow-subtitle">Hazırlıkların</h2>
          {preps.length ? (
            <>
              <ul className="cxm-flow-list">
                {visiblePreps.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="cxm-flow-row"
                      onClick={() => pickPrep(item.id)}
                      disabled={Boolean(busy)}
                    >
                      <span className="cxm-flow-row-text">
                        <strong>{item.title}</strong>
                        <span>{prepLine(item)}</span>
                      </span>
                      <ChevronRight aria-hidden className="cxm-flow-chev" />
                    </button>
                  </li>
                ))}
              </ul>
              {preps.length > PREPS_SHOWN && !allPreps ? (
                <button
                  type="button"
                  className="cxm-flow-more"
                  onClick={() => setAllPreps(true)}
                >
                  Tüm hazırlıklar ({preps.length})
                </button>
              ) : null}
            </>
          ) : (
            <p className="cxm-flow-note">
              Henüz bir hazırlığın yok.{" "}
              <Link href="/deneme-sinavlari/olustur" className="cxm-flow-link">
                Hazırlık kur
              </Link>
            </p>
          )}
        </section>
      ) : null}

      {step === "topics" && prep ? (
        <section className="cxm-flow-body" aria-labelledby="cxm-flow-title">
          <h1
            id="cxm-flow-title"
            ref={headingRef}
            tabIndex={-1}
            className="cxm-flow-title"
          >
            Hangi konu?
          </h1>
          <TopicGauge count={picked.length} limit={multi ? FLOW_MAX_TOPICS : 1} />
          <p className="cxm-flow-note">{prep.title}</p>
          {filters.length > 1 ? (
            <div className="cxm-flow-filters" role="group" aria-label="Süzgeç">
              {filters.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={cn("cxm-flow-filter", filter === key && "is-on")}
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {FLOW_FILTER_LABEL[key]}
                </button>
              ))}
            </div>
          ) : null}
          {topics.length ? (
            <ul
              className="cxm-flow-list"
              role={multi ? "group" : "radiogroup"}
              aria-label="Konular"
            >
              {topics.map((topic) => {
                const on = picked.includes(topic.id);
                const full = multi && !on && picked.length >= FLOW_MAX_TOPICS;
                return (
                  <li role="none" key={topic.id}>
                    <button
                      type="button"
                      role={multi ? "checkbox" : "radio"}
                      aria-checked={on}
                      disabled={full}
                      className={cn(
                        "cxm-flow-row cxm-flow-topic",
                        on && "is-on",
                      )}
                      onClick={() =>
                        setPicked((current) =>
                          on
                            ? current.filter((id) => id !== topic.id)
                            : multi
                              ? [...current, topic.id]
                              : [topic.id],
                        )
                      }
                    >
                      <span className="cxm-flow-check" aria-hidden>
                        {on ? <Check /> : null}
                      </span>
                      <span className="cxm-flow-row-text">
                        <strong>{topic.label}</strong>
                        {topic.subtopics.length ? (
                          <span>{topic.subtopics.join(" · ")}</span>
                        ) : null}
                      </span>
                      {topic.status ? (
                        <span
                          className="cxm-flow-status"
                          data-status={topic.status}
                        >
                          {FLOW_TOPIC_STATUS_LABEL[topic.status]}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="cxm-flow-note">Bu süzgeçte konu yok.</p>
          )}
          {multi && picked.length >= FLOW_MAX_TOPICS ? (
            <p className="cxm-flow-note" role="status">
              Bir seferde en çok {FLOW_MAX_TOPICS} konu seçebilirsin.
            </p>
          ) : null}
          <div className="cxm-flow-dock">
            <button
              type="button"
              className="cxm-flow-primary"
              onClick={useTopics}
              disabled={!multi && picked.length === 0}
            >
              {topicsButtonLabel(job, picked.length)}
            </button>
          </div>
        </section>
      ) : null}

      {step === "summary" ? (
        <section className="cxm-flow-body" aria-labelledby="cxm-flow-title">
          <h1
            id="cxm-flow-title"
            ref={headingRef}
            tabIndex={-1}
            className="cxm-flow-title"
          >
            Materyal
          </h1>
          {card && (video || job === "podcast") ? <ProductionArt video={video} /> : null}
          {cards.length ? (
            <ol className="cxm-flow-materials">
              {cards.map((item, index) => (
                <li key={item.key} className="cxm-flow-material">
                  <span className="cxm-flow-material-num" aria-hidden>
                    {index + 1}
                  </span>
                  <span className="cxm-flow-row-text">
                    {job === "kartlar" && index === 0 ? <small className="st-face">Ön yüz · Örnek kart</small> : null}
                    <strong>{item.title}</strong>
                    <span>{item.detail}</span>
                  </span>
                  <button
                    type="button"
                    className="cxm-flow-remove"
                    aria-label={`${item.title} materyalini çıkar`}
                    onClick={() => setMaterial(material ? withoutMaterialCard(material, item.key) : null)}
                  >
                    <X aria-hidden />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="cxm-flow-note">Materyal seçmedin.</p>
          )}
          {!card ? (
            <button
              type="button"
              className="cxm-flow-more"
              onClick={() => setStep("source")}
            >
              Materyal ekle
            </button>
          ) : null}
          <p className="cxm-flow-note">
            {video
              ? "Çizimli video için bir konu seçebilirsin."
              : material?.kind === "prep-topics"
                ? `${cards.length} konu birlikte kullanılacak.`
                : `Bir seferde bir hazırlıktan en çok ${FLOW_MAX_TOPICS} konu, hazırlığın tamamı ya da bir belge.`}
          </p>
          <div className="cxm-flow-dock">
            <button
              type="button"
              className="cxm-flow-primary"
              onClick={launch}
              disabled={!material || launching}
            >
              {launching ? "Açılıyor…" : flowCreateLabel(job)}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
