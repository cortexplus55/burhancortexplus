"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { askPushInContext } from "@/lib/platform/native-push";
import type { PodcastLength } from "@/lib/learning/podcast-formats";
import { useEffect, useRef, useState } from "react";
import { ExamPodcastPlayer } from "@/components/parity/exam-podcast-player";
import { NodeGenerationProgress } from "@/components/parity/node-generation-progress";
import { PodcastStatusSteps, reportPodcastReady, usePodcastServerStatus } from "@/components/parity/podcast-status-steps";
import { furtherPodcastStatus } from "@/lib/learning/podcast-status";
import {
  describeGenerationFailure,
  generationFailureCode,
} from "@/lib/learning/generation-failure";
import { BUSY_NOTE, postJsonWithRetry } from "@/lib/learning/generation-retry";
import { CreditGate } from "@/components/paywall/credit-gate";
import { useIsFounder } from "@/lib/student/student-shell-context";
import { useRunningJobs } from "@/components/learning/use-running-jobs";
import {
  announceInsufficientCredits,
  insufficientCreditsDetail,
  isInsufficientCreditsCode,
  stepCreditCost,
  stepEstimateLabel,
} from "@/lib/learning/path-step-access";
import "@/styles/node-generation-progress.css";

export function PrepPodcastSession({
  prepId,
  topicId,
  topicLabel,
  cacheOnly: savedLink = false,
  length,
}: {
  prepId: string;
  topicId: string;
  topicLabel: string;
  cacheOnly?: boolean;
  length: PodcastLength;
}) {
  const { dropRunningJob, settleRunningJob, trackRunningJob } = useRunningJobs();
  const router = useRouter();
  const isAdmin = useIsFounder();
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "paywall" | "verifying">("loading");
  const [title, setTitle] = useState(topicLabel);
  const [chapters, setChapters] = useState<unknown[]>([]);
  const [message, setMessage] = useState("");
  const [refundPending, setRefundPending] = useState(false);
  /** Üretim yuvaları dolu: "sıradasın" notu (19 Ekim 2026, Faz 3.2). */
  const [queued, setQueued] = useState(false);
  /** Durum adımları (19 Kasım 2026, Faz 1-A §4.2): deneme başına bir kimlik; ilk bölümün sesi hazır olunca son adım. */
  const [statusId, setStatusId] = useState<string | null>(null);
  const [audioReady, setAudioReady] = useState(false);
  const serverStatus = usePodcastServerStatus(statusId, status === "loading");
  const stage = furtherPodcastStatus(
    serverStatus,
    audioReady ? "ready" : status === "ready" ? "synthesizing_audio" : null,
  );

  /** Kalıcı işin kimliği (3 Aralık 2026): podcast sunucuda `after()` ile yazılır; ekran ve köşe göstergesi yoklar. */
  const [jobId, setJobId] = useState<string | null>(null);
  const runningJobId = `podcast:${prepId}:${topicId}:${length}`;
  // Bitmiş veya durum kaydı kaybolmuş bir işte "Yeniden dene" yalnız
  // kayıtlı bölümü arar. Başka bir konuya bu durumu taşıma.
  const readOnlyRetry = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    const cacheOnly = savedLink || readOnlyRetry.current === runningJobId;
    setStatus("loading");
    const id = crypto.randomUUID();
    setStatusId(id);
    setJobId(null);
    setRefundPending(false);
    setAudioReady(false);
    // Üretim düşerse bir kez kendiliğinden, aynı istek kimliğiyle yeniden istenir (19 Ekim 2026):
    // öğrenci "üretilemedi" görmeden önce iki tam deneme yapılır.
    // Uygulamada: podcast arka planda hazırlanırken bildirim izni (bir kez, yalnız sorulmadıysa).
    if (!cacheOnly) void askPushInContext();
    void postJsonWithRetry<{
      title?: string;
      chapters?: unknown[];
      code?: string;
      error?: string;
      refunded?: boolean;
      reason?: string;
      pending?: boolean;
      required?: number;
      available?: number;
      deficit?: number;
    }>("/api/learning/exam-prep/podcast", () => ({ prepId, topicId, length, clientRequestId: id, statusId: id, ...(cacheOnly ? { cacheOnly: true } : { background: true }) }), {
      onBusy: () => {
        if (alive) setQueued(true);
      },
    })
      .then(({ res, data }) => {
        if (!alive) return;
        setQueued(false);
        // 19 Ekim 2026: hak yetmezse "Yeniden dene" anlamsız — kapı açılır (ücretsizde podcast
        // günlük haktan büyük; kapı bunu söyler, geri sayım göstermez).
        if (res.status === 402) {
          if (isInsufficientCreditsCode(data.code)) announceInsufficientCredits(insufficientCreditsDetail(data, stepCreditCost("podcast")));
          setStatus("paywall");
          return;
        }
        // Kalıcı iş başladı (202): ekran işi yoklar, öğrenci sayfadan ayrılabilir (köşedeki gösterge izler).
        if (!cacheOnly && res.status === 202 && data.pending) {
          setJobId(id);
          trackRunningJob({
            id: runningJobId,
            label: "Podcast",
            href: `/deneme-sinavlari/${prepId}/podcast?topicId=${encodeURIComponent(topicId)}&length=${encodeURIComponent(length)}&kayitli=1`,
            estimate: stepEstimateLabel("podcast"),
            poll: { type: "podcast", jobId: id },
          });
          return;
        }
        if (!res.ok || !Array.isArray(data.chapters)) {
          if (data.code === "podcast_delivery_unconfirmed") {
            readOnlyRetry.current = runningJobId;
            setMessage("Bölümün teslimi doğrulanamadı. Yeniden denediğinde yalnızca mevcut kayıt aranır.");
            setStatus("error");
            return;
          }
          if (cacheOnly) {
            setMessage("Kayıtlı bölüm açılamadı. Yeniden denediğinde yalnızca mevcut kayıt aranır.");
            setStatus("error");
            return;
          }
          const failure = describeGenerationFailure(
            generationFailureCode(data),
            undefined,
            "podcast",
            {
              isAdmin,
              refunded: data.refunded === true,
              reason: data.reason,
            },
          );
          setMessage(failure.message);
          setStatus("error");
          return;
        }
        setTitle(data.title || topicLabel);
        setChapters(data.chapters);
        setStatus("ready");
      })
      .catch(() => {
        if (!alive) return;
        if (!cacheOnly) {
          // 202 yanıtı kaybolduysa üretim sunucuda sürüyor olabilir.
          setJobId(id);
          setRefundPending(true);
        }
        setMessage(cacheOnly ? "Bağlantı koptu. Kayıtlı bölümü yeniden açabilirsin."
          : "Bağlantı koptu. Yeni bir podcast başlatmadan önce bu işlemin durumunu kontrol edebilirsin.");
        setStatus("error");
      });
    return () => {
      alive = false;
    };
  }, [attempt, prepId, topicId, topicLabel, length, isAdmin, router, runningJobId, savedLink, trackRunningJob]);

  // Kalıcı işin yoklaması: bitince aynı istek önbellekten 0 Kredi ile bölümü getirir; iade ancak cüzdanda doğrulanınca gösterilir.
  useEffect(() => {
    if (!jobId || (status !== "loading" && status !== "verifying")) return;
    const verifying = status === "verifying";
    let alive = true;
    let checking = false;
    const started = Date.now();
    const tick = async () => {
      if (!alive || checking) return;
      if (Date.now() - started > 360_000) {
        settleRunningJob(runningJobId, "failed");
        setRefundPending(true);
        setMessage("Podcast durumu doğrulanamadı. Kredi hareketlerini işlem geçmişinden kontrol edebilirsin.");
        setStatus("error");
        return;
      }
      checking = true;
      try {
        const res = await fetch(`/api/learning/exam-prep/podcast?job=${encodeURIComponent(jobId)}`, { cache: "no-store" });
        const body = (await res.json().catch(() => null)) as { job?: { status?: string; error?: string; settlement?: string } | null } | null;
        if (!alive || !res.ok) return;
        const state = body?.job?.status;
        if (verifying && body?.job === null) {
          readOnlyRetry.current = runningJobId;
          setRefundPending(false);
          setMessage("İş durumu doğrulanamadı. Yeniden denediğinde yalnızca kayıtlı bölüm aranır. Kredi hareketlerini kontrol edebilirsin.");
          setStatus("error");
          return;
        }
        if (verifying && (state === "running" || state === "done")) {
          setRefundPending(false);
          setStatus("loading");
          return;
        }
        if (state === "done") {
          const ready = await fetch("/api/learning/exam-prep/podcast", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ prepId, topicId, length, cacheOnly: true }),
          });
          const data = (await ready.json().catch(() => ({}))) as { title?: string; chapters?: unknown[] };
          if (!alive) return;
          dropRunningJob(runningJobId);
          if (!ready.ok || !Array.isArray(data.chapters)) {
            readOnlyRetry.current = runningJobId;
            setMessage("Kayıtlı bölüm açılamadı. Yeniden denediğinde yalnızca mevcut kayıt aranır.");
            setStatus("error");
            return;
          }
          setTitle(data.title || topicLabel);
          setChapters(data.chapters);
          setStatus("ready");
          return;
        }
        if (state === "failed") {
          if (!verifying) settleRunningJob(runningJobId, "failed");
          setRefundPending(body?.job?.settlement !== "refunded" && body?.job?.settlement !== "not_charged");
          setMessage(
            body?.job?.settlement === "refunded"
              ? "Podcast hazırlanamadı. Kredin iade edildi. Yeniden deneyebilirsin."
              : body?.job?.settlement === "not_charged"
                ? "Podcast hazırlanamadı. Kredi harcanmadı."
                : "Bölümün teslimi doğrulanamadı. İade durumu henüz doğrulanmadı. İşlem geçmişini kontrol edebilirsin.",
          );
          setStatus("error");
        }
      } catch {
        // ağ koptu: bir sonraki turda yeniden sorulur
      } finally {
        checking = false;
        if (alive && verifying) setStatus(current => current === "verifying" ? "error" : current);
      }
    };
    if (verifying) {
      void tick();
      return () => { alive = false; };
    }
    const timer = window.setInterval(() => void tick(), 2_500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [jobId, status, prepId, topicId, length, topicLabel, runningJobId, dropRunningJob, settleRunningJob]);

  // Bekleyen iade kontrolü hiçbir zaman yeni podcast üretimi başlatmaz.
  useEffect(() => {
    if (status !== "error" || !jobId || !refundPending) return;
    const timer = window.setTimeout(() => setStatus("verifying"), 30_000);
    return () => window.clearTimeout(timer);
  }, [status, jobId, refundPending]);

  const home = `/deneme-sinavlari/${prepId}`;

  if (status === "loading") {
    // Düğüm ekranındaki bekleme ekranının aynısı: boş bir "hazırlanıyor" yazısı 50 sn sürüyordu.
    return (
      <NodeGenerationProgress
        title="Podcast hazırlanıyor…"
        kind="podcast"
        topic={topicLabel}
        reviewPrepId={prepId}
        note={queued ? BUSY_NOTE : undefined}
        stepsSlot={<PodcastStatusSteps status={stage} announce={false} />}
        onClose={() => router.push(home)}
      />
    );
  }

  if (status === "paywall") {
    return (
      <section className="cp-pod">
        <CreditGate
          open
          onOpenChange={(open) => {
            if (!open) router.push(home);
          }}
          message="Bu podcast için kullanım hakkın yetmiyor."
          action="PODCAST_GENERATE"
          actionLabel="Podcast"
          returnPath={home}
        />
      </section>
    );
  }

  if (status === "error" || status === "verifying") {
    return (
      <section className="cp-pod">
        <p role="alert" className="cp-pod-state" style={{ color: "var(--cp-text)" }}>
          {message}
        </p>
        <button
          type="button"
          className="cp-exam-continue min-h-11"
          disabled={status === "verifying"}
          onClick={() => refundPending ? setStatus("verifying") : setAttempt((value) => value + 1)}
        >
          {status === "verifying" ? "Kontrol ediliyor…" : refundPending ? "İade durumunu kontrol et" : "Yeniden dene"}
        </button>
        <Link href="/krediler" className="cp-pod-leave" prefetch={false}>Kredi hareketleri</Link>
        {/* Oturum kabuğunda üst çubuk yok: hata ekranının da bir çıkışı olsun. */}
        <Link href={home} className="cp-pod-leave">
          Çalışma yoluna dön
        </Link>
      </section>
    );
  }

  return (
    <>
      {/* Senaryo geldi, ilk bölümün sesi hazırlanıyor: adımlar ses çalmaya hazır olana kadar görünür. */}
      {!audioReady ? (
        <div className="pss-session">
          <PodcastStatusSteps compact status={stage} />
        </div>
      ) : null}
      <ExamPodcastPlayer
        title={title}
        chapters={chapters}
        resumeKey={`${prepId}:${topicId}:${length}`}
        onAudioReady={() => {
          setAudioReady(true);
          reportPodcastReady(statusId);
        }}
        onClose={() => router.push(home)}
        onFinish={() => router.push(home)}
      />
    </>
  );
}
