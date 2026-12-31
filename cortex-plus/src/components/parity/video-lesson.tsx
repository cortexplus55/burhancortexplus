"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useRunningJobs } from "@/components/learning/use-running-jobs";
import { askPushInContext } from "@/lib/platform/native-push";
import { CREDIT_COSTS, creditLabel, estimateLabel } from "@/lib/credits/config";
import { announceInsufficientCredits, insufficientCreditsDetail, isInsufficientCreditsCode } from "@/lib/learning/path-step-access";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Expand, Loader2, Pause, Play, RotateCcw, RotateCw, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { postJsonWithRetry } from "@/lib/learning/generation-retry";
import {
  VIDEO_POLL_MS,
  VIDEO_WAIT_COPY,
  videoJobStages,
  type VideoJobStageView,
  type VideoJobView,
} from "@/lib/learning/video-job-view";
import { announceStarsEarned } from "@/lib/stars/events";
import { DiagramCard } from "@/components/parity/diagram-card";
// Çizimli videoda formül adımı içeriğin kendisi: KaTeX eşzamanlı kalır, biçimi de burada (6 Kasım 2026).
import "katex/dist/katex.min.css";
import { formulaStepHtml } from "@/lib/learning/math-text";
import { studentOutputText } from "@/lib/learning/student-output-firewall";
import {
  VIDEO_STYLES,
  captionChunks,
  sketchFormulaSteps,
  speechText,
  type SketchDiagram,
  type VideoStyle,
} from "@/lib/learning/video-lesson";
import "@/styles/video-lesson.css";
import { ReelSceneRenderer } from "@/components/learning/visual-scenes";
import type { AcademicDomain } from "@/lib/learning/visual-scenes/archetype";
import { CreditTag } from "@/components/credits/credit-tag";
import type { ReelBeat, ReelVisual } from "@/lib/learning/visual-scenes/schema";

type Topic = { id: string; label: string };

/** Köşe göstergesindeki işin kimliği: konu + tarz. */
function videoRunningJobId(topicId: string, chosen: string): string {
  return `video:${topicId}:${chosen}`;
}

/**
 * Video kurulumu (kıyas ürünü: "Video — 1 dakikalık video dersi izle — Hızlı ve görsel —
 * Videoyu ayarla" → "Video stili" → "Konu seç" → hazırlanıyor). Yalnız Plus.
 */
export function VideoLessonSetup({
  prepId,
  entitled,
  topics,
  initialTopicId,
  initialMode = "image",
  previous,
}: {
  prepId: string;
  entitled: boolean;
  topics: Topic[];
  initialTopicId: string | null;
  initialMode?: "image" | "sketch_reel";
  previous: { id: string; title: string; topicLabel: string; styleLabel: string }[];
}) {
  const { dropRunningJob, settleRunningJob, trackRunningJob } = useRunningJobs();
  const router = useRouter();
  const sketchEntry = initialMode === "sketch_reel";
  const [step, setStep] = useState<"intro" | "style" | "topic" | "making" | "failed">(
    sketchEntry && entitled && initialTopicId ? "making" : sketchEntry && entitled ? "topic" : "intro",
  );
  const [style, setStyle] = useState<VideoStyle>("cinematic");
  /** Takip edilen iş: konu ve tarz (durum sorusu bunlarla), sunucunun gerçek aşaması ve başlangıcı. */
  const [job, setJob] = useState<{ topicId: string; chosen: VideoStyle | "sketch_reel"; stage: VideoJobStageView; startedAt: number } | null>(
    sketchEntry && entitled && initialTopicId
      ? { topicId: initialTopicId, chosen: "sketch_reel", stage: "queued", startedAt: Date.now() }
      : null,
  );
  const [now, setNow] = useState(() => Date.now());
  const sketchStarted = useRef(false);
  const sketchJob = job?.chosen === "sketch_reel";

  useEffect(() => {
    if (!sketchEntry || !entitled || !initialTopicId || sketchStarted.current) return;
    sketchStarted.current = true;
    void make(initialTopicId, "sketch_reel");
    // Konu bağlantısı üretimi bir kez açar; çalışan iş varsa yenisi başlamaz, ona bağlanılır (sunucu da korur).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sketchEntry, entitled, initialTopicId, prepId]);

  const openVideo = useCallback(
    (videoId: string) => router.replace(`/deneme-sinavlari/${prepId}/video?v=${videoId}`),
    [router, prepId],
  );

  /** Sunucudaki iş: çalışıyor / bitti / düştü / yok. Salt okur. */
  const readJob = useCallback(
    async (topicId: string, chosen: VideoStyle | "sketch_reel"): Promise<VideoJobView | null | "error"> => {
      const sketch = chosen === "sketch_reel";
      const params = new URLSearchParams({ prepId, topicId, mode: sketch ? "sketch_reel" : "image", style: chosen });
      try {
        const res = await fetch(`/api/learning/exam-prep/video?${params.toString()}`, { cache: "no-store" });
        if (!res.ok) return "error";
        const body = (await res.json()) as { job?: VideoJobView | null };
        return body.job ?? null;
      } catch {
        return "error";
      }
    },
    [prepId],
  );

  // Kalıcı işi izle (1 Aralık 2026): sayfa açık kaldıkça birkaç saniyede bir sorar; bitince oynatıcı açılır.
  useEffect(() => {
    if (step !== "making" || !job) return;
    let alive = true;
    let misses = 0;
    const tick = async () => {
      const state = await readJob(job.topicId, job.chosen);
      if (!alive) return;
      if (state === "error") return;
      if (state?.status === "done") {
        dropRunningJob(videoRunningJobId(job.topicId, job.chosen));
        openVideo(state.videoId);
        return;
      }
      if (state?.status === "failed") {
        settleRunningJob(videoRunningJobId(job.topicId, job.chosen), "failed");
        setStep("failed");
        return;
      }
      if (state?.status === "running") {
        misses = 0;
        setJob((prev) => (prev ? { ...prev, stage: state.stage, startedAt: state.startedAt || prev.startedAt } : prev));
        return;
      }
      // İş kaydı yok: süresi doldu ya da işlev çöktü. Birkaç kez üst üste görülmezse hata ekranı ("Tekrar dene").
      misses += 1;
      if (misses >= 3) setStep("failed");
    };
    const timer = window.setInterval(() => void tick(), VIDEO_POLL_MS);
    const clock = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.clearInterval(clock);
    };
  }, [step, job?.topicId, job?.chosen, readJob, openVideo]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Köşedeki "devam eden iş" göstergesi (3 Aralık 2026): öğrenci sayfadan çıksa da iş izlenir. */
  function trackVideoJob(topicId: string, chosen: VideoStyle | "sketch_reel", startedAt: number) {
    const sketch = chosen === "sketch_reel";
    trackRunningJob({
      id: videoRunningJobId(topicId, chosen),
      label: sketch ? "1 Dk Çizimli Video" : "Video ders",
      href: `/deneme-sinavlari/${prepId}/video?topicId=${encodeURIComponent(topicId)}${sketch ? "&mode=sketch_reel" : ""}`,
      estimate: estimateLabel(sketch ? "sketch_video" : "video_lesson"),
      poll: { type: "video", prepId, topicId, mode: sketch ? "sketch_reel" : "image", style: chosen },
      startedAt,
    });
  }

  async function make(topicId: string, chosen: VideoStyle | "sketch_reel" = style) {
    const sketch = chosen === "sketch_reel";
    setJob({ topicId, chosen, stage: "queued", startedAt: Date.now() });
    setStep("making");
    // Önce sor: çalışan ya da biten iş varsa yeniden başlatma (sayfadan çıkıp dönen öğrenci aynı işe bağlanır).
    const existing = await readJob(topicId, chosen);
    if (existing !== "error" && existing?.status === "done") {
      openVideo(existing.videoId);
      return;
    }
    if (existing !== "error" && existing?.status === "running") {
      setJob({ topicId, chosen, stage: existing.stage, startedAt: existing.startedAt });
      trackVideoJob(topicId, chosen, existing.startedAt);
      return;
    }
    // Uygulamada: video arka planda hazırlanırken "hazır olunca haber verelim" izni (bir kez, yalnız sorulmadıysa).
    void askPushInContext();
    try {
      const { res, data: body } = await postJsonWithRetry<{
        videoId?: string;
        error?: string;
        code?: string;
        pending?: boolean;
        job?: VideoJobView;
      }>("/api/learning/exam-prep/video", () => ({
        prepId,
        topicId,
        style: chosen,
        mode: sketch ? "sketch_reel" : "image",
        clientRequestId: crypto.randomUUID(),
        async: true,
      }));
      // Koruma modu (Faz 13): günlük yapay zekâ bütçesi aşıldı; yeni video şimdilik üretilmiyor, hak düşmedi.
      if (res.status === 503 && body.code === "ai_budget_protection") {
        toast.error("Video üretimi şu an geçici olarak kapalı. Ders, test ve sohbet çalışıyor; biraz sonra yeniden dene. Hakkından düşülmedi.");
        setStep("topic");
        return;
      }
      if (res.status === 402) {
        if (isInsufficientCreditsCode((body as { code?: unknown }).code ?? body.error)) {
          announceInsufficientCredits(insufficientCreditsDetail(body as Record<string, unknown>, CREDIT_COSTS[sketch ? "sketch_video" : "video_lesson"]));
        }
        toast.error("Video için kredin yetmiyor.");
        setStep("intro");
        return;
      }
      if (res.ok && body.videoId) {
        openVideo(body.videoId);
        return;
      }
      if (res.status === 202 && body.job?.status === "running") {
        setJob({ topicId, chosen, stage: body.job.stage, startedAt: body.job.startedAt });
        trackVideoJob(topicId, chosen, body.job.startedAt);
        return;
      }
      throw new Error();
    } catch {
      setStep("failed");
    }
  }

  if (step === "making" && job) {
    const stages = videoJobStages(sketchJob);
    const active = Math.max(0, stages.findIndex((item) => item.stage === job.stage));
    const elapsed = Math.max(0, Math.round((now - job.startedAt) / 1000));
    return (
      <section className="cp-video-setup cp-video-making" role="status" aria-live="polite">
        <Loader2 className="h-8 w-8 animate-spin" aria-hidden />
        <h1>Videon hazırlanıyor…</h1>
        <ul>
          {stages.map((item, index) => (
            <li key={item.stage} className={cn(index < active && "is-done", index === active && "is-now")}>
              {item.label}
            </li>
          ))}
        </ul>
        <p>
          {estimateLabel(sketchJob ? "sketch_video" : "video_lesson") ?? (sketchJob ? VIDEO_WAIT_COPY.sketchTime : VIDEO_WAIT_COPY.imageTime)} · {elapsed} sn
        </p>
        <p className="cp-video-note">{VIDEO_WAIT_COPY.leaveOk}</p>
      </section>
    );
  }

  if (step === "failed") {
    return (
      <section className="cp-video-setup cp-video-making" role="alert">
        <h1>{VIDEO_WAIT_COPY.failedTitle}</h1>
        <p>{VIDEO_WAIT_COPY.failedBody}</p>
        <div className="cp-video-actions">
          {job ? (
            <button type="button" className="cp-video-primary" onClick={() => void make(job.topicId, job.chosen)}>
              <RotateCcw className="h-4 w-4" aria-hidden />
              Tekrar dene
            </button>
          ) : null}
          <button type="button" className="cp-video-secondary" onClick={() => setStep(topics.length ? "topic" : "intro")}>
            Başka konu seç
          </button>
        </div>
      </section>
    );
  }

  if (step === "style") {
    // Konudan gelindiyse (hazırlık yolu, araç seçici) konu sorulmaz: düğme bunu söylesin
    // (19 Ekim 2026; "Konu seç" yazıp doğrudan üretime geçiyordu).
    const presetTopic = initialTopicId ? topics.find((topic) => topic.id === initialTopicId) ?? null : null;
    return (
      <section {...studioScreen(88)} className="cp-video-setup" aria-labelledby="video-style-title">
        <h1 id="video-style-title">Video stili</h1>
        <p className="cp-video-lead">Dersinin görünümünü seç</p>
        <ul className="cp-video-styles">
          {VIDEO_STYLES.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={style === item.id}
                className={cn("cp-video-style", style === item.id && "is-on")}
                onClick={() => setStyle(item.id)}
              >
                <span className="cp-video-style-emoji" aria-hidden>
                  {item.emoji}
                </span>
                <span>
                  <strong>{item.label}</strong>
                  <em>{item.blurb}</em>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="cp-video-primary"
          onClick={() => {
            if (presetTopic) void make(presetTopic.id, style);
            else setStep("topic");
          }}
        >
          {presetTopic ? "Videoyu oluştur" : "Konu seç"}
          {/* K2 (bayrak ui.v2.kullanim): resimli video dersin kredi etiketi. */}
          {presetTopic ? <CreditTag feature="video_lesson" /> : null}
        </button>
        {presetTopic ? <p className="cp-video-note">Konu: {presetTopic.label}</p> : null}
      </section>
    );
  }

  if (step === "topic") {
    return (
      <section {...studioScreen(86)} className="cp-video-setup" aria-labelledby="video-topic-title">
        <h1 id="video-topic-title">Konu seç</h1>
        <ol className="cp-video-topics">
          {topics.map((topic, index) => (
            <li key={topic.id}>
              <button type="button" onClick={() => void make(topic.id, sketchEntry ? "sketch_reel" : style)}>
                <span className="cp-video-topic-n">{index + 1}</span>
                {topic.label}
              </button>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <section {...studioScreen(85)} className="cp-video-setup" aria-labelledby="video-intro-title">
      <div className="cp-video-hero">
        <span className="cp-video-hero-icon" aria-hidden>
          <Smartphone className="h-8 w-8" />
        </span>
        <h1 id="video-intro-title">Video</h1>
        <p className="cp-video-lead">1 dakikalık video dersi izle</p>
        <p className="cp-video-sub">Hızlı ve görsel</p>
      </div>
      {entitled ? (
        <>
          <button type="button" className="cp-video-primary" onClick={() => setStep("style")}>
            Videoyu ayarla
          </button>
          <p className="cp-video-note">
            1 Dk Çizimli Video {creditLabel(CREDIT_COSTS.sketch_video)} · resimli video ders {creditLabel(CREDIT_COSTS.video_lesson)}.
            İzlediğin videoyu yeniden açmak 0 Kredi.
          </p>
        </>
      ) : (
        // Merkezi Kredi (3 Aralık 2026): paket kilidi yok; video sayfası herkese açık (`entitled` sayfada sabit).
        <div className="cp-video-locked">
          <strong>Video için kredi gerekli</strong>
          <span>Konunu 1 dakikalık, çizimli ve anlatımlı bir videoyla özetle.</span>
          <Link href="/krediler" className="cp-video-primary">
            Kredi & Kullanım
          </Link>
        </div>
      )}
      {previous.length ? (
        <section className="cp-video-previous" aria-label="Önceki videoların">
          <h2>Önceki videoların</h2>
          <ul>
            {previous.map((item) => (
              <li key={item.id}>
                <Link href={`/deneme-sinavlari/${prepId}/video?v=${item.id}`}>
                  <strong>{item.title}</strong>
                  <span>
                    {item.topicLabel} · {item.styleLabel}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}

type PlayerScene = {
  narration: string;
  durationMs: number;
  imageUrl: string;
  audioUrl: string;
  keyFact?: string;
  sceneTitle?: string;
  formula?: string;
  diagram?: SketchDiagram;
  /** Faz 1-B: 5 sahneli akışta branşa özel SVG sahnesi (eski kayıtlarda yok; onlar `diagram` tahtasını açar). */
  beat?: ReelBeat;
  reel?: ReelVisual;
  academicDomain?: AcademicDomain;
};

type FrameRatio = "9:16" | "16:9";

const SPEEDS = [1, 1.25, 1.5, 2] as const;

function mmss(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Dikey video oynatıcı (kıyas ürünündeki gibi): üstte başlık, "1 kaynak", "Dersi tamamla";
 * ortada ±15 sn ve oynat; altta ilerleme, süre, hız, tam ekran. Sahne resmi yavaşça
 * yakınlaşır, alt yazı 2-4 kelimelik parçalarla akar, ses sahne sahne çalar.
 */
export function VideoLessonPlayer({
  prepId,
  videoId,
  title,
  topicLabel,
  styleLabel,
  completed,
  scenes: rawScenes,
}: {
  prepId: string;
  videoId: string;
  title: string;
  topicLabel: string;
  styleLabel: string;
  completed: boolean;
  scenes: PlayerScene[];
}) {
  // Öğrenciye giden metnin tek süzgeci (30 Ekim 2026, Paket I #5): video alt yazısı ve kilit bilgi de geçer.
  const scenes = useMemo(
    () =>
      rawScenes.map((item) => ({
        ...item,
        narration: studentOutputText(item.narration),
        ...(item.keyFact ? { keyFact: studentOutputText(item.keyFact) } : {}),
      })),
    [rawScenes],
  );
  const router = useRouter();
  const frame = useRef<HTMLDivElement | null>(null);
  const topBar = useRef<HTMLDivElement | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [scene, setScene] = useState(0);
  const [offset, setOffset] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [finishing, setFinishing] = useState(false);
  const [outgoingUrl, setOutgoingUrl] = useState<string | null>(null);
  const [ratio, setRatio] = useState<FrameRatio>("9:16");
  const pendingSeek = useRef<number | null>(null);
  const prevSceneRef = useRef(0);

  const starts = useMemo(() => {
    const list: number[] = [];
    let sum = 0;
    for (const item of scenes) {
      list.push(sum);
      sum += item.durationMs;
    }
    return { list, total: sum };
  }, [scenes]);
  const chunks = useMemo(() => scenes.map((item) => captionChunks(item.narration, item.durationMs)), [scenes]);
  const current = scenes[scene];
  const elapsed = (starts.list[scene] ?? 0) + offset;
  const captionChunk = chunks[scene]?.find((chunk) => offset >= chunk.startMs && offset < chunk.endMs) ?? chunks[scene]?.at(-1);
  const caption = captionChunk?.text ?? "";
  const reel = current?.reel && !current.imageUrl ? current.reel : null;
  const sketch = !reel && Boolean(current?.diagram) && !current?.imageUrl;
  // İlk oynatmadan önce sahne tam çizili durur (kapak); oynatınca çizim sesle birlikte akar, duraklayınca durur.
  const [reelStarted, setReelStarted] = useState(false);
  useEffect(() => {
    if (playing) setReelStarted(true);
  }, [playing]);
  const draw = current && current.durationMs > 0 ? Math.max(0, Math.min(1, offset / current.durationMs)) : 0;
  const formulaSteps = current?.formula ? sketchFormulaSteps(current.formula) : [];
  const formulaShown = formulaSteps.length ? Math.max(1, Math.ceil(draw * formulaSteps.length)) : 0;

  // Üst çubuğun gerçek yüksekliği tahtaya verilir (30 Ekim 2026, canlı ölçüm): konu satırı iki satıra sarınca
  // çubuk 137 px oluyor, sabit 7,2 rem boşlukla sahne başlığı "Dersi tamamla"nın altına giriyordu.
  useEffect(() => {
    const bar = topBar.current;
    const box = frame.current;
    if (!bar || !box || typeof ResizeObserver === "undefined") return;
    const apply = () => box.style.setProperty("--cp-top-h", `${Math.ceil(bar.getBoundingClientRect().height)}px`);
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (prevSceneRef.current === scene) return;
    const previous = scenes[prevSceneRef.current];
    prevSceneRef.current = scene;
    if (!previous?.imageUrl) return;
    setOutgoingUrl(previous.imageUrl);
    const timer = window.setTimeout(() => setOutgoingUrl(null), 700);
    return () => window.clearTimeout(timer);
  }, [scene, scenes]);

  useEffect(() => {
    const el = audio.current;
    if (!el || !current) return;
    el.src = current.audioUrl;
    el.playbackRate = speed;
    el.currentTime = (pendingSeek.current ?? 0) / 1000;
    pendingSeek.current = null;
    if (playing) void el.play().catch(() => setPlaying(false));
    // Sahne değişince yalnız kaynak değişir; oynatma durumu korunur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, current?.audioUrl]);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed;
  }, [speed]);

  const toggle = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    if (ended) {
      setEnded(false);
      pendingSeek.current = 0;
      setScene(0);
      setOffset(0);
      setPlaying(true);
      if (scene === 0) {
        el.currentTime = 0;
        void el.play().catch(() => setPlaying(false));
      }
      return;
    }
    if (el.paused) {
      // Ses yüklenirken düğme hemen "Duraklat" olsun; yoksa yavaş bağlantıda ikinci dokunuş durdurur.
      setPlaying(true);
      void el.play().catch(() => setPlaying(false));
    } else {
      el.pause();
      setPlaying(false);
    }
  }, [ended, scene]);

  const seekTo = useCallback(
    (globalMs: number) => {
      const target = Math.max(0, Math.min(starts.total - 1, globalMs));
      let index = starts.list.findIndex((start, i) => target >= start && target < start + (scenes[i]?.durationMs ?? 0));
      if (index < 0) index = scenes.length - 1;
      const within = target - (starts.list[index] ?? 0);
      setEnded(false);
      setOffset(within);
      if (index === scene && audio.current) {
        audio.current.currentTime = within / 1000;
      } else {
        pendingSeek.current = within;
        setScene(index);
      }
    },
    [scene, scenes, starts],
  );

  function fullscreen() {
    const el = frame.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void el.requestFullscreen?.().catch(() => undefined);
  }

  async function finish() {
    setFinishing(true);
    try {
      const res = await fetch("/api/learning/exam-prep/video/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId }),
      });
      const body = (await res.json().catch(() => ({}))) as { stars?: number };
      if ((body.stars ?? 0) > 0) {
        toast.success(`+${body.stars} yıldız`);
        announceStarsEarned(body.stars ?? 0);
      }
    } catch {
      // Tamamlama kaydı düşse de öğrenci yoluna döner.
    } finally {
      router.push(`/deneme-sinavlari/${prepId}`);
    }
  }

  return (
    <div {...studioScreen(93)} className="cp-video-page">
      <Link href={`/deneme-sinavlari/${prepId}`} className="cp-video-close" aria-label="Kapat">
        <X className="h-5 w-5" aria-hidden />
      </Link>
      <div className="cp-video-ratio" role="group" aria-label="Görünüm oranı">
        <button type="button" aria-pressed={ratio === "9:16"} onClick={() => setRatio("9:16")}>
          📱 Dikey (9:16)
        </button>
        <button type="button" aria-pressed={ratio === "16:9"} onClick={() => setRatio("16:9")}>
          🖥️ Yatay (16:9)
        </button>
      </div>
      <div
        ref={frame}
        className={cn("cp-video-frame", ratio === "16:9" ? "is-landscape" : "is-portrait", sketch && "is-sketch", reel && "is-reel")}
        data-ratio={ratio}
      >
        {reel ? (
          <div className="cp-video-reel" data-beat={current?.beat}>
            <ReelSceneRenderer
              key={`${scene}-${ratio}`}
              visual={reel}
              mode={ratio}
              domain={current?.academicDomain}
              animate={reelStarted ? "sync" : "none"}
              playing={playing}
            />
          </div>
        ) : sketch && current?.diagram ? (
          <SketchBoard
            key={scene}
            title={current.sceneTitle || title}
            diagram={current.diagram}
            sceneKey={scene}
            draw={draw}
            playing={playing}
            formulaSteps={formulaSteps}
            formulaShown={formulaShown}
            keyFact={current.keyFact}
          />
        ) : (
          <>
            {outgoingUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- imzalı depo adresi
              <img src={outgoingUrl} alt="" className="cp-video-image is-fade-out" />
            ) : null}
            {current?.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- imzalı depo adresi
              <img
                key={scene}
                src={current.imageUrl}
                alt=""
                className={cn("cp-video-image", `is-kb-${scene % 4}`, playing && "is-moving")}
              />
            ) : null}
          </>
        )}
        <div ref={topBar} className="cp-video-top">
          {/* Başlık koyu cam şeridin üstünde (6 Kasım 2026, Paket 4): telefonda açık renkli resmin üstünde beyaz
              yazı okunmuyordu. Şerit çubuğun içinde; `--cp-top-h` ölçümü onu da sayar. */}
          <div className="cp-video-heading">
            <p className="cp-video-title">{title}</p>
            <p className="cp-video-meta">
              {topicLabel} · {styleLabel} · 1 kaynak
            </p>
          </div>
          <button type="button" className="cp-video-finish" disabled={finishing} onClick={() => void finish()}>
            {completed ? "Yola dön" : "Dersi tamamla"}
          </button>
        </div>
        {/* Kilit bilgi (18 Ekim 2026): sınavda sorulacak sayı ya da kural resmin üstünde büyük ve renkli;
            resim yazısız kalır, yazıyı oynatıcı çizer. */}
        {/* Çizimli sahnede kilit bilgi tahtanın akışında (SketchBoard): üstte durunca "Dersi tamamla" düğmesine ve
            sahne başlığına biniyordu (30 Ekim 2026, canlı tur). */}
        {current?.keyFact && !sketch && !reel ? (
          <p key={`fact-${scene}`} className="cp-video-fact">
            {current.keyFact}
          </p>
        ) : null}
        {caption ? (
          <p className="cp-video-caption" aria-live="off">
            {captionChunk?.words.map((item, index) => (
              <span key={index} className={item.key ? "cp-video-key" : undefined}>
                {index ? " " : ""}
                {item.word}
              </span>
            )) ?? caption}
          </p>
        ) : null}
        <div className={cn("cp-video-center", playing && "is-hidden")}>
          <button type="button" aria-label="15 saniye geri" onClick={() => seekTo(elapsed - 15000)}>
            <RotateCcw className="h-5 w-5" aria-hidden />
            <span>15</span>
          </button>
          <button type="button" className="cp-video-play" aria-label={playing ? "Duraklat" : "Oynat"} onClick={toggle}>
            {playing ? <Pause className="h-7 w-7" aria-hidden /> : <Play className="h-7 w-7" aria-hidden />}
          </button>
          <button type="button" aria-label="15 saniye ileri" onClick={() => seekTo(elapsed + 15000)}>
            <RotateCw className="h-5 w-5" aria-hidden />
            <span>15</span>
          </button>
        </div>
        <button type="button" className="cp-video-tap" aria-hidden tabIndex={-1} onClick={toggle} />
      </div>
      <div className="cp-video-bar">
        <span className="cp-video-time">{mmss(elapsed)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(1, starts.total)}
          value={Math.min(elapsed, starts.total)}
          aria-label="İlerleme"
          onChange={(event) => seekTo(Number(event.target.value))}
        />
        <span className="cp-video-time">{mmss(starts.total)}</span>
        <button
          type="button"
          className="cp-video-speed"
          aria-label="Hız"
          onClick={() => setSpeed((value) => SPEEDS[(SPEEDS.indexOf(value) + 1) % SPEEDS.length]!)}
        >
          {speed}x
        </button>
        <button type="button" className="cp-video-icon" aria-label="Tam ekran" onClick={fullscreen}>
          <Expand className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <details className="cp-video-script">
        <summary>Anlatımın metni</summary>
        <ol>
          {scenes.map((item, index) => (
            <li key={index}>{speechText(item.narration)}</li>
          ))}
        </ol>
      </details>
      <audio
        ref={audio}
        preload="auto"
        onTimeUpdate={(event) => setOffset(event.currentTarget.currentTime * 1000)}
        onEnded={() => {
          if (scene + 1 < scenes.length) {
            pendingSeek.current = 0;
            setOffset(0);
            setScene(scene + 1);
          } else {
            setPlaying(false);
            setEnded(true);
          }
        }}
      />
    </div>
  );
}

/**
 * Çizimli sahnenin tahtası: şema `--draw` ile çizilir, formül adımları sırayla belirir. Oynatıcı sesin süresinden,
 * ana sayfadaki sessiz önizleme (`landing/tour/plus-previews.tsx`) bir sayaçtan besler; tahta aynı tahtadır.
 */
export function SketchBoard({
  title,
  diagram,
  sceneKey,
  draw,
  playing,
  formulaSteps,
  formulaShown,
  keyFact,
}: {
  title: string;
  diagram: SketchDiagram;
  sceneKey: number;
  draw: number;
  playing: boolean;
  formulaSteps: string[];
  formulaShown: number;
  keyFact?: string;
}) {
  return (
    <div
      className={cn("cp-video-board", playing && "is-playing")}
      style={{ ["--draw" as string]: String(draw) }}
      data-sketch="reel"
    >
      <div className="cp-video-board-body">
        <motion.h2 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
          {title}
        </motion.h2>
        {keyFact ? <p className="cp-video-fact cp-sketch-fact">{keyFact}</p> : null}
        <motion.div
          className="cp-sketch-stage"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.45, delay: 0.08 }}
        >
          <DiagramCard
            id={`sketch-${sceneKey}`}
            card={{
              type: "diagram_card",
              diagramKind: diagram.diagramKind,
              title: diagram.title,
              ...(diagram.caption ? { caption: diagram.caption } : {}),
              items: diagram.items,
            }}
          />
        </motion.div>
        {formulaSteps.length ? (
          <div className="cp-sketch-formulas">
            {formulaSteps.map((step, index) => (
              <motion.p
                key={`${sceneKey}-${index}`}
                className={cn("cp-sketch-formula", index < formulaShown ? "is-on" : "is-wait")}
                initial={{ opacity: 0 }}
                animate={{ opacity: index < formulaShown ? 1 : 0.18 }}
                transition={{ duration: 0.3 }}
                dangerouslySetInnerHTML={{ __html: formulaStepHtml(step) }}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
