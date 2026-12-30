"use client";

import { studioScreen } from "@/lib/studio-screen";
import { joinAudio } from "@/lib/audio/concat-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlignLeft, ChevronLeft, ChevronRight, Download, Ellipsis, ListMusic, Pause, Play, SkipBack, X } from "lucide-react";
import {
  SPEAKER_LABEL,
  buildTimeline,
  formatClock,
  lineAt,
  normalizeChapters,
  speakerLiveBadge,
  totalDurationMs,
  karaokeWordIndex,
  type SpeakerId,
  type TimedLine,
} from "@/lib/learning/podcast-script";
import { prepRecordingKey, recordingDigest, type PrepRecording, type PrepMark } from "@/lib/learning/prep-podcast-position";
import { positionFailure, studyPosition } from "@/lib/learning/study-position";
import { startPodcastLine, podcastPosition, podcastPositionKey, savePodcastPosition } from "@/lib/learning/podcast-position";
import { PodcastMount, usePodcastTransport } from "@/components/parity/podcast-continuity";
import { PodcastQuestion } from "@/components/parity/podcast-question";
import { PodcastKaraokeLine } from "@/components/parity/podcast-karaoke";
import { cn } from "@/lib/utils";
import { studentSafeText } from "@/lib/learning/student-safe-text";
import { validatePodcastAudio } from "@/lib/learning/podcast-audio-contract";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { mapWithConcurrency, type PodcastLength } from "@/lib/learning/podcast-formats";
import { visibleSpeakers } from "@/lib/learning/podcast-speakers";
import { useNativeMediaControls } from "@/lib/platform/native-media";
import {
  PodcastSeekButton,
  PodcastSpeedButton,
  SinavRadyosuLink,
  prepIdFromPath,
} from "@/components/parity/podcast-transport";
import { useDismiss } from "@/lib/ui/use-dismiss";
import "@/styles/podcast-player.css";

type AudioLine = {
  chapterIndex: number;
  speaker: SpeakerId;
  text: string;
  url: string;
  durationMs: number;
};

// kıyas ürünü oynatıcısı 15 sn atlıyor ve düğmenin üstünde 15 yazıyor.
// Etiket ile atlama aynı olsun; 10 sn'lik eski adım chrome'da 15 gibi duruyordu.
const SKIP_MS = 15_000;
const SPEEDS = [1, 1.25, 1.5, 2] as const;
// 15 sn düğmeleri ve hız düğmesi Araçlar'daki stüdyo ve Sınav Radyosu ile ortak (`podcast-transport.tsx`,
// 30 Kasım 2026 canlı test): önceden üç yüzeyde üç ayrı çizim ve yazım vardı, buradaki düğmeler 36-40 px'ti.

/** Bir bölümün ses isteği düşünce kendiliğinden yeniden deneme sayısı ve ilk bekleme (ikincide iki katı). */
const AUDIO_AUTO_RETRIES = 2;
const AUDIO_RETRY_MS = 2_500;
/**
 * Ses bölüm bölüm istenir (28 Ekim 2026, Paket A): önce ilk bölüm (oynatma hemen başlasın), sonra kalanlar ikişer.
 * Tek istek bütün podcast'i taşıyordu; 7 dakikalık seste rota sınırına takıldı, gelen kadarı "bitti" sayıldı.
 */
const AUDIO_CHAPTER_PARALLEL = 2;
/**
 * Takılan ses parçası (19 Kasım 2026, Faz 1-A §4.2): bölüm akışı bu süre hiç satır getirmezse istek bırakılır ve
 * bir kez kendiliğinden yeniden istenir. Sunucuda bir satırın sağlayıcı sınırı 30 sn (`TTS_LINE_TIMEOUT_MS`); süre
 * onun üstünde, yavaş ama ilerleyen akış kesilmez. Yeniden istek aynı satırlar için aynı anahtarla gider: biten
 * satırlar `lesson_audio` önbelleğinden anında gelir, süren satır beklenir, kredi ikinci kez yazılmaz.
 */
export const AUDIO_STALL_MS = 40_000;
export const AUDIO_STALL_RETRIES = 1;
/** Henüz gelmemiş satırın süresi karakterden tahmin edilir (~900 karakter/dk); gelen satırlar oranı düzeltir. */
const ESTIMATED_MS_PER_CHAR = 60_000 / 900;

function padClock(ms: number): string {
  const [minutes, seconds] = formatClock(ms).split(":");
  return `${(minutes ?? "0").padStart(2, "0")}:${seconds ?? "00"}`;
}

/** Satır süreleri: gelen satır ölçülen süresiyle, gelmeyen satır gelenlerin karakter oranıyla tahmin. */
export function estimatedDurations(
  chapters: { lines: { text: string }[] }[],
  audio: readonly ({ durationMs: number } | null | undefined)[],
): number[] {
  const texts = chapters.flatMap((chapter) => chapter.lines.map((line) => line.text));
  let knownMs = 0;
  let knownChars = 0;
  texts.forEach((text, index) => {
    const ms = audio[index]?.durationMs ?? 0;
    if (ms > 0) {
      knownMs += ms;
      knownChars += text.length;
    }
  });
  const perChar = knownChars >= 200 ? knownMs / knownChars : ESTIMATED_MS_PER_CHAR;
  return texts.map((text, index) => {
    const ms = audio[index]?.durationMs ?? 0;
    return ms > 0 ? ms : Math.round(text.length * perChar);
  });
}

function scriptHeading(title: string, chapterTitle: string): string {
  const generic = /^(podcast|podcast dinle)$/i.test(title.trim());
  return generic && chapterTitle ? chapterTitle : title;
}

export function ExamPodcastPlayer(props: Parameters<typeof PodcastBody>[0]) {
  return (
    <PodcastMount sessionKey={props.embed ? undefined : props.resumeKey}>
      <PodcastBody {...props} />
    </PodcastMount>
  );
}

function PodcastBody({
  title,
  chapters,
  onFinish,
  onClose,
  finishing,
  embed = false,
  resumeKey,
  legacyResumeKey,
  scriptNote,
  onCreditsSpent,
  onAudioReady,
}: {
  title: string;
  chapters: unknown[];
  onFinish: () => void;
  /** Sağ üst X. Verilmezse kapatma düğmesi çizilmez. */
  onClose?: () => void;
  finishing?: boolean;
  /** Sonuç ekranındaki "Şimdi dinle" — tam sayfa yüksekliği zorlamasın. */
  embed?: boolean;
  /** Aynı hazırlık ve konuda kaldığı yerden devam. */
  resumeKey?: string;
  legacyResumeKey?: string;
  /** Senaryo kredisinin ne zaman düştüğü. */
  scriptNote?: string;
  /** Ses üretimi bitince düşen kredi. 0 önbellektir. */
  onCreditsSpent?: (credits: number) => void;
  /** İlk bölümün sesi çalmaya hazır (Faz 1-A §4.2: durum adımlarının "Dinlemeye hazır" adımı). */
  onAudioReady?: () => void;
  /** Podcast türü. Ses bölüm bölüm istendiğinden süre günlüğü sunucuda tür başına tutulmaz. */
  length?: PodcastLength;
}) {
  // İçerik anahtarı: üst bileşen aynı bölümleri yeni bir diziyle verince (kayıt tazelendi,
  // ekran yeniden çizildi) ses isteği baştan başlamasın. 19 Ekim 2026'da canlıda aynı sese
  // 5 sn arayla iki istek gitti; ikincisi krediyi "işlem sürüyor" diye alamayıp "ses
  // üretilemedi" dedi, ilki sesi üretip krediyi düştü — öğrenci ödediği sesi duymadı.
  const chaptersKey = JSON.stringify(Array.isArray(chapters) ? chapters : []);
  const normalized = useMemo(() => normalizeChapters(JSON.parse(chaptersKey) as unknown), [chaptersKey]);
  // Kaldığı yer anahtarı ses isteğini yeniden başlatmaz; yalnız okunur.
  const account = useStudentShellAccount();
  const scope = account?.draftScope ?? "";
  const resumeKeyRef = useRef({scope,resumeKey,legacyResumeKey});
  resumeKeyRef.current = {scope,resumeKey,legacyResumeKey};
  const [audio, setAudio] = useState<(AudioLine | null)[] | null>(null);
  const [progress, setProgress] = useState({ ready: 0, total: 0 });
  /*
    Üç "ses yok" hâli ayrı tutuluyor; hepsinde senaryo okunabilir kalıyor ama
    öğrenciye söylenen cümle farklı. Herkese "sunucu sesi şu an yok" demek
    premium özelliğini arıza gibi gösterirdi; kredisi biten bir PLUS
    ABONESİNE "Plus'a bak" demek de olmazdı.

    18 Eylül 2026: tarayıcı sesi yedeği KALKTI. Podcast ya iki sesli gerçek
    anlatımıyla vardır ya yoktur — telefonun robot sesi, ürünün en cazip
    özelliğini ucuz gösteriyordu ve onu hiç duymamış öğrenci duyduğunu ürün
    sanıyordu. Ses gelmediğinde artık senaryo okunuyor, sebebi yazıyor.
  */
  const [status, setStatus] = useState<
    "loading" | "ready" | "fallback" | "premium" | "credits"
  >("loading");
  /*
    "premium" iki hesapta farklı söylenir (24 Ekim 2026). Ücretsiz hesapta ses Plus'ta
    (`premium_required`; v3 öncesi açılmış bir podcast denemesi düğümün Plus kapısından önce
    sürdürülebiliyor): "hakkın yetmedi" deyip /krediler'e göndermek yanlıştı, orada ses sayacı yok.
    Abone yine kendi hakkına bakar. Kabuk bağlamı yoksa abone sayılmaz.
  */
  const { report, slot } = usePodcastTransport();
  const subscriber = account?.isPremium === true;
  /**
   * Ses isteği düşerse (ağ, sağlayıcı) oynatıcı kendiliğinden yeniden dener; "üretilemedi"
   * ancak iki denemeden sonra ve bir "yeniden dene" düğmesiyle görünür (19 Ekim 2026,
   * ürün sahibi: "podcast istendiyse üretilsin").
   */
  const [recording,setRecording] = useState<{key:PrepRecording;mark:PrepMark}|null>(null);
  const [saving,setSaving] = useState(false);
  const [markNote,setMarkNote] = useState("");
  const [audioAttempt, setAudioAttempt] = useState(0);
  /** Bir bölümün sesi üç denemede de gelmedi; gelen kısım çalar, düğme eksik bölümü yeniden ister. */
  const [audioGap, setAudioGap] = useState(false);
  /** Eksik bölüm yeniden istenince oynatma baştan değil, kalınan satırdan sürer (önbellekteki satırlar anında gelir). */
  const retryFromRef = useRef<number | null>(null);
  const onCreditsSpentRef = useRef(onCreditsSpent);
  onCreditsSpentRef.current = onCreditsSpent;
  const onAudioReadyRef = useRef(onAudioReady);
  onAudioReadyRef.current = onAudioReady;
  /** Takılan parça yeniden isteniyor: oynatıcı bunu söyler (sessiz bekleme değil). */
  const [stallRetrying, setStallRetrying] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [heard, setHeard] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [panel, setPanel] = useState<"chapters" | "transcript" | "tools" | "bilge" | null>(null);
  const [checkpoint, setCheckpoint] = useState<(TimedLine & {offsetMs:number}) | null>(null);
  const transcript = panel === "transcript";
  const panelBack = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLSpanElement>(null);
  const [following, setFollowing] = useState(true);
  const stopFollowing = () => { if (transcript) setFollowing(false); };
  useDismiss(panel !== null, () => setPanel(null), { initialFocus: panelBack });

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    setFollowing(true);
  }, [panel]);
  // Sınav Radyosu bağlantısı hazırlığın adresinden: oynatıcı hazırlık sayfalarında çizilir, kimlik oradan okunur.
  const radioPrepId = prepIdFromPath(usePathname());
  /*
    Alt çubuğun ölçülen yüksekliği (`--cp-pod-dock-h`, 30 Kasım 2026 canlı test): döküm açıkken şimdiki satır
    kendiliğinden kaydırılır; satır çubuğun altında kalmasın diye kaydırma payı bu yükseklik (`podcast-player.css`).
  */
  const sectionRef = useRef<HTMLElement | null>(null);
  const hasChapters = normalized.length > 0;
  useEffect(() => {
    const section = sectionRef.current;
    const dock = section?.querySelector<HTMLElement>(":scope > .cp-pod-dock");
    if (!section || !dock) return;
    const measure = () => {
      section.style.setProperty("--cp-pod-dock-h", `${Math.ceil(dock.getBoundingClientRect().height)}px`);
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    return () => observer.disconnect();
  }, [hasChapters]);

  const elementRef = useRef<HTMLAudioElement | null>(null);
  const preloadRef = useRef<HTMLAudioElement | null>(null);
  const indexRef = useRef(0);
  const tokenRef = useRef(0);
  const scriptRef = useRef<HTMLElement | null>(null);
  const linesRef = useRef<(AudioLine | null)[]>([]);
  const expectedRef = useRef(0);
  const completeRef = useRef(false);
  const waitingRef = useRef(false);
  const waitingOffsetRef = useRef(0);
  const playRef = useRef<(index: number, offsetMs?: number) => void>(() => {});
  const timelineRef = useRef<TimedLine[]>([]);
  const totalRef = useRef(0);

  // Gelmemiş satırın süresi tahmin: toplam süre 0:50 diye görünüp ses geldikçe büyümesin.
  const timeline: TimedLine[] = useMemo(
    () => buildTimeline(normalized, estimatedDurations(normalized, audio ?? [])),
    [normalized, audio],
  );
  const totalMs = totalDurationMs(timeline);
  const located = playing || positionMs > 0 ? lineAt(timeline, positionMs) : 0;
  const activeIndex = located < 0 ? Math.max(0, timeline.length - 1) : located;

  // Kelime vurgusu çalan satırın kendi süresiyle: currentTime / duration.
  const activeLine = timeline[activeIndex];
  const lineDurationMs = activeLine ? Math.max(1, activeLine.endMs - activeLine.startMs) : 0;
  const lineOffsetMs = activeLine ? Math.max(0, positionMs - activeLine.startMs) : 0;
  const activeWordIndex = activeLine ? karaokeWordIndex(activeLine.text, lineOffsetMs, lineDurationMs) : -1;
  timelineRef.current = timeline;
  totalRef.current = totalMs;

  // Ses üretimi bir defalık: aynı cümleler sunucuda önbellekli olduğu için
  // ikinci açılışta anında geliyor.
  useEffect(() => {
    tokenRef.current += 1;
    elementRef.current?.pause();
    setRecording(null);
    setMarkNote("");
    resumedRef.current = false;
    savedSecondRef.current = -1;
    setAudio(null);
    setCheckpoint(null);
    setPanel(null);
    setProgress({ ready: 0, total: 0 });
    linesRef.current = [];
    expectedRef.current = 0;
    completeRef.current = false;
    waitingRef.current = false;
    waitingOffsetRef.current = 0;
    setPlaying(false);
    setPositionMs(0);
    setHeard(false);
    setAudioGap(false);
    setStallRetrying(false);
    setStatus("loading");
    if (!normalized.length) {
      setStatus("fallback");
      return;
    }
    let alive = true;
    let started = false;
    // A late alias from the parent must not restart audio (or its charge).
    const openingKey = resumeKeyRef.current.resumeKey;
    let restored = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const controller = new AbortController();
    const place = (index: number, line: AudioLine, total: number) => {
      if (!alive || index < 0) return;
      const next = linesRef.current.slice();
      if (next.length < total) next.length = total;
      next[index] = line;
      linesRef.current = next;
      expectedRef.current = total;
      const ready = next.filter(Boolean).length;
      setAudio(next);
      setProgress({ ready, total });
      if (!started && index === 0) {
        started = true;
        setStatus("ready");
        const retryFrom = retryFromRef.current;
        retryFromRef.current = null;
        const key = resumeKeyRef.current;
        const saved = podcastPosition(key.scope,key.resumeKey,key.legacyResumeKey);
        if (restored) return;
        if (retryFrom != null) playRef.current(retryFrom);
        else if (!(Number.isFinite(saved) && saved > 800)) playRef.current(0);
      } else if (waitingRef.current && index === indexRef.current) {
        waitingRef.current = false;
        playRef.current(index, Math.min(waitingOffsetRef.current, Math.max(0, line.durationMs - 1)));
      }
    };
    const total = normalized.reduce((sum, chapter) => sum + chapter.lines.length, 0);
    const offsets = normalized.map((_, chapterIndex) =>
      normalized.slice(0, chapterIndex).reduce((sum, chapter) => sum + chapter.lines.length, 0),
    );
    expectedRef.current = total;
    let creditsSpent = 0;

    // Bir bölümün sesi. Akış "done" yazmadan biterse (rota sınırı, ağ) bölüm eksik sayılır ve yeniden istenir;
    // gelen kadarını "bitti" saymak sesi ortada kesiyordu. Önbellekteki satır ikinci istekte bedava ve anında gelir.
    const fetchChapter = async (chapterIndex: number): Promise<void> => {
      const chapter = normalized[chapterIndex]!;
      const offset = offsets[chapterIndex]!;
      // Bölümün kendi iptali: oynatıcı kapanınca (üst iptal) ya da akış AUDIO_STALL_MS hiç satır getirmeyince.
      const local = new AbortController();
      const forward = () => local.abort();
      controller.signal.addEventListener("abort", forward);
      let lastProgress = Date.now();
      let stalled = false;
      const watchdog = setInterval(() => {
        if (Date.now() - lastProgress < AUDIO_STALL_MS) return;
        stalled = true;
        local.abort();
      }, 1_000);
      try {
        const res = await fetch("/api/learning/podcast/audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chapters: [chapter], stream: true }),
          signal: local.signal,
        });
        // 402 iki ayrı sebeple geliyor ve ikisi de arıza değil: aboneliği
        // olmayan öğrenci ile kredisi biten abone. Ayrım yanıttaki `code`
        // alanından; Türkçe metni karşılaştırmak, metni değiştiren ilk
        // kişide sessizce kırılırdı.
        if (res.status === 402) {
          const body = (await res.json().catch(() => null)) as { code?: string } | null;
          throw new Error(body?.code === "insufficient_credits" ? "credits" : "premium");
        }
        if (!res.ok) throw new Error("unavailable");
        const reader = res.body?.getReader();
        if (!reader) throw new Error("unavailable");
        const decoder = new TextDecoder();
        let buffer = "";
        while (alive) {
          const chunk = await reader.read();
          if (chunk.done) break;
          lastProgress = Date.now();
          buffer += decoder.decode(chunk.value, { stream: true });
          const parts = buffer.split("\n");
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            if (!part.trim()) continue;
            const event = JSON.parse(part) as {
              type?: string;
              code?: string;
              index?: number;
              speaker?: AudioLine["speaker"];
              text?: string;
              url?: string;
              durationMs?: number;
              lines?: AudioLine[];
              creditsSpent?: number;
            };
            if (event.type === "error") {
              throw new Error(
                event.code === "insufficient_credits" ? "credits" : event.code === "premium_required" ? "premium" : "unavailable",
              );
            }
            if (event.type === "line" && event.url && event.durationMs && event.speaker && event.text != null && event.index != null) {
              place(offset + event.index, {
                chapterIndex,
                speaker: event.speaker,
                text: event.text,
                url: event.url,
                durationMs: event.durationMs,
              }, total);
            }
            if (event.type === "done" && event.lines) {
              const verified = validatePodcastAudio([chapter], event.lines);
              if (!verified) throw new Error("unavailable");
              if (typeof event.creditsSpent === "number") creditsSpent += event.creditsSpent;
              verified.forEach((line, index) => place(offset + index, { ...line, chapterIndex }, total));
              return;
            }
          }
        }
        throw new Error("incomplete");
      } catch (error) {
        if (stalled && alive) throw new Error("stalled");
        throw error;
      } finally {
        clearInterval(watchdog);
        controller.signal.removeEventListener("abort", forward);
      }
    };

    const runChapter = async (chapterIndex: number): Promise<void> => {
      let stallRetries = 0;
      for (let attempt = 0; ; attempt += 1) {
        try {
          await fetchChapter(chapterIndex);
          if (alive && stallRetries > 0) setStallRetrying(false);
          return;
        } catch (error) {
          const code = error instanceof Error ? error.message : "unavailable";
          // Takılan parça: beklemeden tek otomatik yeniden istek; ikinci takılmada bölüm eksik sayılır.
          if (code === "stalled") {
            if (!alive || stallRetries >= AUDIO_STALL_RETRIES) {
              if (alive) setStallRetrying(false);
              throw error;
            }
            stallRetries += 1;
            attempt -= 1;
            setStallRetrying(true);
            continue;
          }
          if (!alive || code === "credits" || code === "premium" || attempt >= AUDIO_AUTO_RETRIES) throw error;
          await new Promise<void>((resolve) => {
            retryTimer = setTimeout(resolve, AUDIO_RETRY_MS * (attempt + 1));
          });
          if (!alive) throw error;
        }
      }
    };

    void (async () => {
      const identity = prepRecordingKey(openingKey);
      if (scope && identity) {
        const key = {...identity,script:await recordingDigest(normalized)};
        if (!alive) return;
        const mark = await studyPosition<PrepMark & {local?:boolean;lines?:unknown}>(scope,
          {action:"openRecording",recording:key});
        if (!alive) return;
        if (!mark.local) {
          if (!mark.id) throw new Error("delivery_unconfirmed");
          setRecording({key,mark:{id:mark.id,revision:mark.revision,step:mark.step}});
          if (mark.step!==undefined) {
            const cached = validatePodcastAudio(normalized,mark.lines);
            if (!cached || !cached[mark.step] || mark.offsetMs===undefined ||
              mark.offsetMs>=cached[mark.step].durationMs) throw new Error("position_changed");
            restored = true;
            resumedRef.current = true;
            const ms = cached.slice(0,mark.step).reduce((sum,line)=>sum+line.durationMs,0)+mark.offsetMs;
            setSpeed(SPEEDS.find(rate=>rate===mark.speed) ?? 1);
            setPositionMs(ms);
            setMarkNote("Hesabındaki konum açıldı. Ses başlatılmadı.");
            cached.forEach((line,i)=>place(i,line,cached.length));
            return;
          }
        }
      }
      await runChapter(0);
      await mapWithConcurrency(
        normalized.slice(1).map((_, index) => index + 1),
        AUDIO_CHAPTER_PARALLEL,
        (chapterIndex) => runChapter(chapterIndex),
      );
    })()
      .then(() => {
        if (!alive) return;
        completeRef.current = true;
        onCreditsSpentRef.current?.(creditsSpent);
      })
      .catch((error: Error) => {
        // Hangi sebep olursa olsun ders sessiz kalmasın diye senaryo açık kalıyor.
        if (!alive) return;
        if (creditsSpent > 0) onCreditsSpentRef.current?.(creditsSpent);
        if (error.message === "premium" || error.message === "credits") {
          setStatus(error.message);
          return;
        }
        if (linesRef.current.some(Boolean)) {
          // Bir bölüm üç denemede de gelmedi: gelen kadarı çalar, eksik bölüm için yeniden deneme düğmesi görünür.
          completeRef.current = true;
          setAudioGap(true);
          setStatus("ready");
          if (waitingRef.current) playRef.current(indexRef.current);
          return;
        }
        if (prepRecordingKey(openingKey) && scope) setMarkNote(positionFailure(error));
        setStatus("fallback");
      });
    return () => {
      alive = false;
      if (retryTimer) clearTimeout(retryTimer);
      controller.abort();
      tokenRef.current += 1;
      elementRef.current?.pause();
    };
  }, [normalized, audioAttempt, scope]);

  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      elementRef.current?.pause();
    };
  }, []);

  // Tam metin sadece kendi alanında hareket eder. Öğrenci başka bir satırı okurken onu geri çekme.
  useEffect(() => {
    if (!transcript || !following) return;
    const box = bodyRef.current;
    const line = scriptRef.current?.querySelector(".cp-pod-line-jump.is-now");
    if (!line || !box) return;
    const bounds = box.getBoundingClientRect();
    const rect = line.getBoundingClientRect();
    if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
      box.scrollTop += rect.top - bounds.top - 8;
    }
  }, [transcript, activeIndex, status, following]);

  // Uzun cümleler için ikinci bir kaydırma alanı açmadan o an okunan kelimeyi göster.
  useEffect(() => {
    const box = captionRef.current;
    if (!box) return;
    const word = box.querySelector<HTMLElement>(".is-current-word");
    if (!word || activeWordIndex <= 0) {
      box.scrollTop = 0;
      return;
    }
    if (word.offsetTop < box.scrollTop || word.offsetTop + word.offsetHeight > box.scrollTop + box.clientHeight) {
      const line = parseFloat(getComputedStyle(box).lineHeight);
      box.scrollTop = Math.floor(word.offsetTop / line) * line;
    }
  }, [activeIndex, activeWordIndex, panel, status]);

  const playFromLine = useCallback(
    (index: number, offsetMs = 0) => {
      const line = linesRef.current[index];
      if (!line) {
        // Öğrenci henüz yüklenmeyen bölüme atladı. Önceki cümlenin
        // sesi ve gecikmiş olayları yeni konumu değiştirmesin.
        tokenRef.current += 1;
        waitingRef.current = true;
        waitingOffsetRef.current = offsetMs;
        indexRef.current = index;
        elementRef.current?.pause();
        if (completeRef.current) {
          // Gelmeyen bölüm atlanır: sesin kalanı yine çalar.
          const later = linesRef.current.findIndex((item, at) => at > index && Boolean(item));
          if (later >= 0) {
            playRef.current(later);
            return;
          }
          waitingRef.current = false;
          setPlaying(false);
          setHeard(true);
        } else {
          // Beklerken sistem duraklatması ve Bilge sorusu isteği iptal edebilsin.
          setPlaying(true);
        }
        return;
      }

      const token = ++tokenRef.current;
      indexRef.current = index;
      waitingRef.current = false;
      waitingOffsetRef.current = 0;

      let element = elementRef.current;
      if (!element) {
        element = new Audio();
        elementRef.current = element;
      }
      element.pause();
      element.src = line.url;
      element.playbackRate = speed;
      element.preload = "auto";
      element.setAttribute("playsinline", "true");
      const startAt = Math.max(0, offsetMs) / 1000;
      const current = () => token === tokenRef.current;
      setMarkNote("");
      element.ontimeupdate = () => {
        if (token !== tokenRef.current) return;
        const start = timelineRef.current[index]?.startMs ?? 0;
        setPositionMs(start + element!.currentTime * 1000);
      };
      element.onpause = () => {
        if (token !== tokenRef.current || element!.ended || !element!.paused || waitingRef.current) return;
        // Audio may pause without a Media Session action (e.g. an incoming call).
        const row = timelineRef.current[index];
        if (row && Number.isFinite(element!.currentTime)) {
          const ms = Math.max(row.startMs,Math.min(row.endMs,row.startMs+element!.currentTime*1000));
          setPositionMs(ms);
          const key = resumeKeyRef.current;
          if (key.resumeKey) savePodcastPosition(key.scope,key.resumeKey,ms);
        }
        setPlaying(false);
      };
      element.onended = () => {
        if (token !== tokenRef.current) return;
        const total = expectedRef.current || linesRef.current.length;
        const nextLine = linesRef.current[index + 1];
        if (index + 1 >= total && completeRef.current) {
          setPlaying(false);
          setHeard(true);
          setPositionMs(totalRef.current);
          return;
        }
        const hold = timelineRef.current[index]?.beat === "ask" ? 4_000 : 0;
        const advance = () => {
          if (token !== tokenRef.current) return;
          if (!linesRef.current[index + 1]) {
            if (completeRef.current) {
              playRef.current(index + 1);
              return;
            }
            waitingRef.current = true;
            waitingOffsetRef.current = 0;
            indexRef.current = index + 1;
            return;
          }
          playRef.current(index + 1);
        };
        if (hold) {
          window.setTimeout(advance, hold);
          return;
        }
        if (!nextLine) {
          advance();
          return;
        }
        playRef.current(index + 1);
      };

      startPodcastLine(element,startAt,current,()=>{
        element.playbackRate = speed;
        void element.play().then(
          () => { if (current()) setPlaying(true); },
          () => { if (current()) setPlaying(false); },
        );
      },()=>{
        setMarkNote("Bu saniye seste bulunamadı. Transkriptten bir satır seç.");
        setPlaying(false);
      });

      const next = linesRef.current[index + 1];
      if (next) {
        const pre = preloadRef.current ?? new Audio();
        pre.preload = "auto";
        pre.src = next.url;
        preloadRef.current = pre;
      }
    },
    [speed],
  );
  playRef.current = playFromLine;

  useEffect(() => {
    if (elementRef.current) elementRef.current.playbackRate = speed;
  }, [speed]);

  const resumeStorageKey = resumeKey ? podcastPositionKey(scope,resumeKey) : null;
  useEffect(()=>{
    if (!resumeStorageKey) return;
    try {
      const previous = Number(localStorage.getItem(resumeStorageKey+":speed"));
      const selected = SPEEDS.find(rate=>rate===previous);
      if (selected) setSpeed(selected);
    } catch { /* Browser storage is optional. */ }
  },[resumeStorageKey]);
  const resumedRef = useRef(false);
  const savedSecondRef = useRef(-1);

  useEffect(() => {
    if (!resumeStorageKey || status !== "ready" || progress.total === 0 || progress.ready < progress.total || resumedRef.current) return;
    resumedRef.current = true;
    const saved = podcastPosition(scope,resumeKey,legacyResumeKey);
    if (Number.isFinite(saved) && saved > 800 && saved < totalMs - 800) {
      setPositionMs(saved);
    }
  }, [resumeStorageKey, scope, resumeKey, legacyResumeKey, status, totalMs, progress.ready, progress.total]);

  useEffect(() => {
    if (!resumeKey || status!=="ready") return;
    if (heard && positionMs>=totalMs-80) {
      savePodcastPosition(scope,resumeKey,0);
      return;
    }
    if (positionMs<800) return;
    const second = Math.floor(positionMs / 1000);
    if (savedSecondRef.current === second) return;
    savedSecondRef.current = second;
    savePodcastPosition(scope,resumeKey,positionMs);
  }, [resumeKey, scope, positionMs, heard, status, totalMs]);

  // timeupdate can trail the actual audio when the system interrupts a
  // sentence. Capture the media cursor before invalidating its callbacks.
  function pauseAtCursor() {
    const element = elementRef.current;
    const row = timelineRef.current[indexRef.current];
    let cursor = activeLine && {...activeLine,offsetMs:lineOffsetMs};
    if (row && waitingRef.current) {
      cursor = {...row,offsetMs:waitingOffsetRef.current};
    } else if (playing && element && row && Number.isFinite(element.currentTime)) {
      const ms = Math.max(row.startMs, Math.min(row.endMs, row.startMs + element.currentTime*1000));
      cursor = {...row,offsetMs:ms-row.startMs};
      setPositionMs(ms);
      if (resumeKey) savePodcastPosition(scope,resumeKey,ms);
    }
    tokenRef.current++;
    waitingRef.current=false;
    element?.pause();
    setPlaying(false);
    return cursor;
  }

  const matchesRecording = recording && [recording.key.prepId,recording.key.topicId,recording.key.length].join(":")===resumeKey;
  async function markRecording(remove = false) {
    if (!scope || !recording || !matchesRecording || saving || !activeLine || playing) return;
    const {key,mark} = recording;
    const target = {id:mark.id,revision:mark.revision,recording:key};
    setSaving(true);
    try {
      const result = await studyPosition<{revision:string}>(scope,remove ?
        {...target,action:"removeRecording"} :
        {...target,action:"saveRecording",step:activeIndex,offsetMs:Math.round(lineOffsetMs),speed});
      if (!result.revision) throw new Error("position_unavailable");
      if (resumeKeyRef.current.scope!==scope || resumeKeyRef.current.resumeKey!==resumeKey) return;
      setRecording(current=>current===recording ?
        {key,mark:{id:mark.id,revision:result.revision,step:remove ? undefined : activeIndex}} : current);
      setMarkNote(remove ? "Hesaptaki konum silindi." : "Dinleme konumun hesabına kaydedildi.");
    } catch(error) { setMarkNote(positionFailure(error)); }
    finally { setSaving(false); }
  }

  function askBilge() {
    if (!activeLine) return;
    // Keep the sentence in the question and the media offset in the player.
    const cursor = pauseAtCursor();
    if (!cursor) return;
    setCheckpoint(cursor);
    setPanel("bilge");
  }

  function resumeAfterQuestion() {
    if (!checkpoint) return;
    setFollowing(true);
    setPanel(null);
    seekTo((timeline[checkpoint.index]?.startMs ?? checkpoint.startMs) + checkpoint.offsetMs);
  }

  function seekTo(ms: number) {
    if (!audio) return;
    const clamped = Math.max(0, Math.min(ms, Math.max(0, totalMs - 1)));
    const index = Math.max(0, lineAt(timeline, clamped));
    const start = timeline[index]?.startMs ?? 0;
    setPositionMs(clamped);
    if (resumeKey && clamped<800) savePodcastPosition(scope,resumeKey,0);
    setHeard(false);
    playFromLine(index, clamped - start);
  }

  function toggle() {
    // Ses yoksa oynatacak bir şey de yok; düğme zaten kapalı.
    if (!audio) return;
    if (playing) {
      pauseAtCursor();
      return;
    }
    if (totalMs > 0 && positionMs >= totalMs - 80) {
      seekTo(0);
      return;
    }
    const index = Math.max(0, lineAt(timeline, positionMs));
    const start = timeline[index]?.startMs ?? 0;
    playFromLine(index, positionMs - start);
  }

  function skipPrevious() {
    if (!audio || !timeline.length) return;
    const index = Math.max(0, located < 0 ? timeline.length - 1 : located);
    const chapter = timeline[index]?.chapterIndex ?? 0;
    const chapterStart =
      timeline.find((line) => line.chapterIndex === chapter)?.startMs ?? 0;
    if (positionMs - chapterStart > 2000) {
      seekTo(chapterStart);
      return;
    }
    const prev = timeline.find((line) => line.chapterIndex === chapter - 1);
    seekTo(prev?.startMs ?? 0);
  }

  const nextChapter = timeline.find(row=>row.chapterIndex>(activeLine?.chapterIndex ?? 0));
  function skipNext() {
    if (nextChapter) seekTo(nextChapter.startMs);
  }
  function cycleSpeed() {
    const index = SPEEDS.indexOf(speed);
    const next = SPEEDS[(index + 1) % SPEEDS.length];
    setSpeed(next);
    if (resumeStorageKey) {
      try { localStorage.setItem(resumeStorageKey+":speed",String(next)); } catch { /* Optional. */ }
    }
  }

  const controlsRef = useRef({ toggle, seekTo, cycleSpeed, skipPrevious, skipNext });
  controlsRef.current = panel === "bilge"
    ? { toggle: () => {}, seekTo: () => {}, cycleSpeed, skipPrevious:()=>{}, skipNext:()=>{} }
    : { toggle, seekTo, cycleSpeed, skipPrevious, skipNext };
  useEffect(() => {
    if (status === "ready" && (slot || !report)) onAudioReadyRef.current?.();
  }, [slot, report, status]);

  const currentTitle = normalized[activeLine?.chapterIndex ?? 0]?.title || title;
  useEffect(() => {
    if (!report || status !== "ready") return;
    report({ title: studentSafeText(currentTitle), playing, toggle: () => controlsRef.current.toggle() });
    return () => report(null);
  }, [currentTitle, playing, report, status]);
  const positionRef = useRef(0);
  positionRef.current = positionMs;
  const playingRef = useRef(false);
  playingRef.current = playing;

  useEffect(() => {
    if (status !== "ready" || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    if (!session) return;
    if (typeof MediaMetadata !== "undefined") session.metadata = new MediaMetadata({
      title:studentSafeText(currentTitle),
      artist: "Cortex Plus",
      album: "Podcast",
    });
    const bind = (action: MediaSessionAction, run: MediaSessionActionHandler | null) => {
      try {
        session.setActionHandler(action, run);
      } catch {
        // Bu tarayıcı eylemi tanımıyor.
      }
    };
    bind("play", () => {
      if (!playingRef.current) controlsRef.current.toggle();
    });
    bind("pause", () => {
      if (playingRef.current) controlsRef.current.toggle();
    });
    bind("previoustrack", normalized.length>1 ? ()=>controlsRef.current.skipPrevious() : null);
    bind("nexttrack", nextChapter ? ()=>controlsRef.current.skipNext() : null);
    bind("seekto", detail=>{
      if (typeof detail.seekTime==="number" && Number.isFinite(detail.seekTime)) controlsRef.current.seekTo(detail.seekTime*1000);
    });
    bind("seekbackward", () => controlsRef.current.seekTo(positionRef.current - SKIP_MS));
    bind("seekforward", () => controlsRef.current.seekTo(positionRef.current + SKIP_MS));
    return () => {
      bind("play", null);
      bind("pause", null);
      bind("seekbackward", null);
      bind("seekforward", null);
      bind("seekto", null);
      bind("previoustrack", null);
      bind("nexttrack", null);
    };
  }, [status, currentTitle, normalized.length, nextChapter]);

  useEffect(()=>{
    const session = navigator.mediaSession;
    if (status!=="ready" || !session || totalMs<=0) return;
    try {
      session.playbackState = playing ? "playing" : "paused";
      session.setPositionState?.({duration:totalMs/1000,position:Math.min(totalMs,Math.max(0,positionMs))/1000,playbackRate:speed});
    } catch { /* Some embedded browsers expose only play and pause. */ }
  },[status,playing,totalMs,positionMs,speed]);

  // Mobil uygulama (26 Kasım 2026): Android'de kilit ekranı ve bildirim alanındaki denetimler; iOS'ta arka plan sesi.
  useNativeMediaControls(
    {
      active: status === "ready" && Boolean(audio),
      title:studentSafeText(currentTitle),
      album: "Podcast",
      playing,
      positionMs,
      durationMs: totalMs,
      rate: speed,
      canPrevious: panel!=="bilge" && normalized.length>1,
      canNext: panel!=="bilge" && !!nextChapter,
    },
    {
      play: () => {
        if (!playingRef.current) controlsRef.current.toggle();
      },
      pause: () => {
        if (playingRef.current) controlsRef.current.toggle();
      },
      previoustrack: ()=>controlsRef.current.skipPrevious(),
      nexttrack: ()=>controlsRef.current.skipNext(),
      seekbackward: () => controlsRef.current.seekTo(positionRef.current - SKIP_MS),
      seekforward: () => controlsRef.current.seekTo(positionRef.current + SKIP_MS),
      seekto: (ms) => {
        if (typeof ms === "number") controlsRef.current.seekTo(ms);
      },
    },
  );

  async function downloadEpisode() {
    const transcriptText = normalized
      .map((chapter) => `${studentSafeText(chapter.title)}\n${chapter.lines.map((line) => studentSafeText(line.text)).join("\n")}`)
      .join("\n\n");
    const save = (blob: Blob, name: string) => {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      anchor.click();
      URL.revokeObjectURL(url);
    };
    const safeName = title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "podcast";
    if (audio?.length && audio.every((line) => line?.url)) {
      try {
        const parts = await Promise.all(
          audio.map(async (line) => {
            const res = await fetch(line!.url);
            if (!res.ok) throw new Error("audio");
            return new Uint8Array(await res.arrayBuffer());
          }),
        );
        // 10 Aralık 2026'dan beri satırlar WAV: tek başlık altında birleşir (mp3 bölümler eskisi gibi uç uca).
        const joined = joinAudio(parts);
        if (!joined) throw new Error("audio_format");
        save(new Blob([joined.bytes as BlobPart], { type: joined.mime }), `${safeName}.${joined.ext}`);
        return;
      } catch {
        // Ses dosyası tarayıcıdan birleşmezse transkript iner.
      }
    }
    save(new Blob([transcriptText], { type: "text/plain;charset=utf-8" }), `${safeName}.txt`);
  }

  if (!normalized.length) {
    // Bölüm yoksa kıyas ürünü oynatıcısı çizilmez. Kapatma yine durur;
    // oturum da bu durumda çalışma çubuğunu açık bırakır.
    return (
      <section {...studioScreen(90)} className="cp-pod cp-pod--empty">
        <header className="cp-pod-top">
          <span aria-hidden />
          <p className="cp-pod-kicker">Podcast</p>
          {onClose ? (
            <button type="button" className="cp-pod-x" onClick={onClose} aria-label="Kapat">
              <X className="h-4 w-4" />
            </button>
          ) : (
            <span aria-hidden />
          )}
        </header>
        <p className="cp-pod-state">Podcast metni bu sefer gelmedi; kapatıp yeniden açınca yeniden yazılır.</p>
      </section>
    );
  }

  const chapterTitle =
    normalized[timeline[activeIndex]?.chapterIndex ?? 0]?.title ?? "";
  const heading = scriptHeading(title, chapterTitle);
  const currentChapter = activeLine?.chapterIndex ?? 0;
  const excerpt = activeLine?.text || normalized[0]?.lines[0]?.text || "";
  const progressPct = totalMs > 0 ? (positionMs / totalMs) * 100 : 0;
  const ready = status === "ready";

  const chaptersInOrder = normalized.map((chapter, chapterIndex) => ({
    chapter,
    lines: timeline
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => line.chapterIndex === chapterIndex),
  }));

  return (
    <section {...studioScreen(transcript ? 91 : 90)} ref={sectionRef} className={cn("cp-pod cx-pod", transcript && "cp-pod--script", embed && "cp-pod--embed")}>
      <header className="cp-pod-top">
        {panel ? (
          <button type="button" ref={panelBack} className="cp-pod-back" onClick={() => setPanel(null)} aria-label="Oynatıcıya dön">
            <ChevronLeft size={20} aria-hidden />
          </button>
        ) : (
          <button type="button" className="cp-pod-back" aria-label="Podcast seçenekleri" onClick={() => setPanel("tools")}>
            <Ellipsis size={20} aria-hidden />
          </button>
        )}
        {transcript && ready && !following ? (
          <button type="button" className="cp-pod-rejoin" onClick={() => setFollowing(true)}>
            Dinlediğim satıra dön
          </button>
        ) : panel ? (
          <p className="cp-pod-kicker">{transcript ? "Transkript" : panel === "chapters" ? "Bölümler" : panel === "bilge" ? "Bilge" : "Seçenekler"}</p>
        ) : <p className="cp-pod-kicker">Podcast</p>}
        {onClose ? (
          <button type="button" className="cp-pod-x" onClick={onClose} aria-label="Kapat">
            <X size={19} aria-hidden />
          </button>
        ) : <span aria-hidden />}
      </header>
      <div className="cp-pod-body" ref={bodyRef} data-view={panel ?? "player"}
        tabIndex={panel === "transcript" ? 0 : undefined}
        onWheel={stopFollowing}
        onTouchMove={stopFollowing}
        onKeyDown={(event) => {
          if (["PageDown", "PageUp", "ArrowUp", "ArrowDown", "End", "Home", "Tab"].includes(event.key)) stopFollowing();
        }}
      >
        <div className="cp-pod-tools" hidden={panel !== "tools"}>
          <h2>{studentSafeText(heading)}</h2>
          {scriptNote && <p>{scriptNote}</p>}
          <button type="button" className="cp-pod-script-btn" onClick={() => void downloadEpisode()}>
            <Download size={18} aria-hidden />
            {ready && !audioGap && progress.ready === progress.total ? "İndir" : "Transkripti indir"}
          </button>
          {report && ready ? (
            <Link href="/dokumanlar" className="cp-pod-script-btn" onClick={() => setPanel(null)}>
              Kütüphanede dinle
            </Link>
          ) : null}
          <SinavRadyosuLink prepId={radioPrepId} />
        </div>
        {checkpoint ? (
          <div className="cp-pod-question-wrap" hidden={panel !== "bilge"}>
            <PodcastQuestion key={checkpoint.index} sentence={checkpoint.text} chapter={chapterTitle} />
          </div>
        ) : null}
        {panel === "chapters" ? (
          <nav className="cp-pod-chapters" aria-label="Bölümler">
            {chaptersInOrder.map(({ chapter, lines }, chapterIndex) => {
              const start = lines[0]?.line.startMs ?? 0;
              const current = chapterIndex === currentChapter;
              return (
                <button key={chapterIndex} type="button" className={cn("cp-pod-chapter", current && "is-on")}
                  aria-current={current ? "step" : undefined} disabled={!ready}
                  onClick={() => { seekTo(start); setPanel(null); }}>
                  <span>{String(chapterIndex + 1).padStart(2, "0")}</span>
                  <strong>{studentSafeText(chapter.title)}</strong>
                  <time>{padClock(start)}</time>
                </button>
              );
            })}
          </nav>
        ) : transcript ? (
          <article className="cp-pod-script-col">
            <h1 className="cp-pod-script-title">{heading}</h1>
            <div className="cp-pod-script" ref={(node) => { scriptRef.current = node; }}>
              {(() => {
                return chaptersInOrder.map(({ chapter, lines }, chapterIndex) => {
                const chapterMs = lines.length
                  ? (lines[lines.length - 1]?.line.endMs ?? 0) - (lines[0]?.line.startMs ?? 0)
                  : 0;
                return (
                <section key={chapterIndex}>
                  <h2>
                    <button
                      type="button"
                      className="cp-pod-chapter-jump"
                      disabled={!ready}
                      onClick={() => seekTo(lines[0]?.line.startMs ?? 0)}
                    >
                      {studentSafeText(chapter.title)}
                      {chapterMs > 0 ? <span className="cp-pod-chapter-clock"> {padClock(chapterMs)}</span> : null}
                    </button>
                  </h2>
                  <div className="cp-pod-script-lines">
                  {lines.map(({ line, index }) => (
                    <span key={index}>
                      <button
                        type="button"
                        className={cn(
                          "cp-pod-line-jump",
                          `is-${line.speaker}`,
                          ready && index === activeIndex && "is-now",
                        )}
                        disabled={!ready}
                        onClick={() => seekTo(line.startMs)}
                      >
                      <span className="cp-pod-line-who">
                        {SPEAKER_LABEL[line.speaker]}
                      </span>
                      {ready && index === activeIndex ? (
                        <PodcastKaraokeLine text={studentSafeText(line.text)} currentTime={lineOffsetMs} duration={lineDurationMs} />
                      ) : (
                        <span
                          className={cn(
                            "cp-pod-said",
                            ready && index === activeIndex && "is-line",
                          )}
                        >
                          {studentSafeText(line.text)}{" "}
                        </span>
                      )}
                      </button>
                    </span>
                  ))}
                  </div>
                </section>
                );
              });
              })()}
            </div>
          </article>
        ) : panel === null ? (
          <>
            <button type="button" className="cp-pod-current" aria-label={`Bölümler, ${currentChapter + 1} / ${normalized.length}, ${studentSafeText(chapterTitle)}`}
              onClick={() => setPanel("chapters")}>
              <span><ListMusic size={16} aria-hidden /> Bölüm {currentChapter + 1} / {normalized.length}</span>
              <strong>{studentSafeText(chapterTitle || heading)}</strong>
              <ChevronRight size={20} aria-hidden />
            </button>
            <div className="cp-pod-speakers">
              <div
                className={cn("cp-pod-orbs", `is-${activeLine?.speaker ?? "ada"}`, playing && "is-on")}
                aria-hidden
              >
                {/* Tek sesli özet: konuşmayan sesin görseli çizilmez (`visibleSpeakers`). */}
                {visibleSpeakers(timeline).map((speaker) => {
                  const live = (activeLine?.speaker ?? "ada") === speaker;
                  return (
                    <div
                      key={speaker}
                      className={cn("cp-pod-orb", `is-${speaker}`, live && "is-live", live && playing && "is-on", !live && "is-dim")}
                    >
                      <span className="cp-pod-orb-ring" />
                      <span className="cp-pod-orb-core" />
                      <span className="cp-pod-orb-name">{SPEAKER_LABEL[speaker]}</span>
                    </div>
                  );
                })}
              </div>
              {activeLine ? (
                <p className={cn("cp-pod-who", `is-${activeLine.speaker}`)} aria-live="polite">
                  {speakerLiveBadge(activeLine.speaker, activeLine.beat, activeLine.text)}
                </p>
              ) : null}
            </div>
            <div className="cp-pod-excerpt">
              {activeLine?.beat === "ask" ? <p className="cp-pod-beat">Dur ve düşün</p> : null}
              <span className="cp-pod-live-script" ref={captionRef}>
                {ready ? (
                  <PodcastKaraokeLine text={studentSafeText(excerpt)} currentTime={lineOffsetMs} duration={lineDurationMs} />
                ) : studentSafeText(excerpt)}
              </span>
            </div>
            <div className="cp-pod-actions">
              <button type="button" className="cp-pod-script-btn cp-pod-show-script" onClick={() => setPanel("transcript")}>
                <AlignLeft size={17} aria-hidden /> Tam transkript
                <span className="cp-pod-line-meter" aria-hidden>{activeIndex + 1} / {timeline.length}</span>
              </button>
              {ready ? (
                <button type="button" className="cp-pod-ask" onClick={askBilge}>Bilge’ye sor</button>
              ) : null}
            </div>
            {recording && matchesRecording && !playing && ready && !heard && !audioGap && progress.ready===progress.total && (
              <div className="cp-pod-actions">
                <button type="button" className="cp-pod-script-btn min-h-11" disabled={saving}
                  onClick={()=>void markRecording()}>Konumu hesabıma kaydet</button>
                {recording.mark.step!==undefined && <button type="button" className="cp-pod-script-btn min-h-11"
                  disabled={saving} onClick={()=>void markRecording(true)}>Hesaptaki konumu sil</button>}
              </div>
            )}
            {markNote && <p role="status" className="cp-pod-state">{markNote}</p>}
          </>
        ) : null}
      </div>

      <footer className="cp-pod-dock">
        {panel === "bilge" ? (
          <button type="button" className="cp-pod-resume" onClick={resumeAfterQuestion}>
            <Play size={17} aria-hidden /> Devam et
          </button>
        ) : <>
        {status === "loading" || (status === "ready" && progress.total > progress.ready) ? (
          // Çubuğun kendi satırında, opak zeminde (30 Kasım 2026: yarı saydam üst kenarda dökümün yazısına biniyordu).
          <p className="cp-pod-state cp-pod-state--loading" role="status">
            Ses hazırlanıyor…{progress.total > 0 ? ` ${progress.ready}/${progress.total}` : ""}
            {stallRetrying ? " Yavaş gelen bir parça yeniden isteniyor." : ""}
          </p>
        ) : status === "premium" && subscriber ? (
          <p className="cp-pod-state">
            Bu seslendirme için hakkın yetmedi. Bölümleri transkriptten
            okuyabilirsin.{" "}
            <Link href="/krediler" className="cp-pod-upsell">
              Hakkını gör
            </Link>
          </p>
        ) : status === "premium" ? (
          <p className="cp-pod-state">
            Sesli dinleme Plus&apos;ta; bölümleri metinden okuyabilirsin.{" "}
            <Link href="/pay" className="cp-pod-upsell">
              Plus&apos;a geç
            </Link>
          </p>
        ) : status === "credits" ? (
          <p className="cp-pod-state">
            Bu ayki seslendirme hakkın doldu. Bölümleri transkriptten
            okuyabilirsin.{" "}
            <Link href="/pay" className="cp-pod-upsell">
              Ek paket al
            </Link>
          </p>
        ) : status === "fallback" ? (
          <p className="cp-pod-state">
            Ses bu sefer gelmedi; bölümleri transkriptten okuyabilirsin.{" "}
            <button
              type="button"
              className="cp-pod-upsell cp-pod-retry"
              onClick={() => setAudioAttempt((value) => value + 1)}
            >
              Sesi yeniden dene
            </button>
          </p>
        ) : status === "ready" && audioGap ? (
          <p className="cp-pod-state">
            Bir bölümün sesi bu sefer gelmedi; o bölüm atlanıyor.{" "}
            <button
              type="button"
              className="cp-pod-upsell cp-pod-retry"
              onClick={() => {
                retryFromRef.current = indexRef.current;
                setAudioAttempt((value) => value + 1);
              }}
            >
              Sesi yeniden dene
            </button>
          </p>
        ) : null}

        <div className="cp-pod-controls">
          <button
            type="button"
            className="cp-pod-prev"
            onClick={skipPrevious}
            disabled={!ready}
            aria-label="Önceki bölüm"
          >
            <SkipBack className="h-5 w-5" aria-hidden />
          </button>
          <PodcastSeekButton
            direction="back"
            onClick={() => seekTo(positionMs - SKIP_MS)}
            disabled={!ready}
            aria-label="15 saniye geri"
          />
          <button
            type="button"
            className={cn("cp-pod-play", playing && "is-on")}
            onClick={toggle}
            disabled={status !== "ready"}
            aria-label={playing ? "Duraklat" : "Oynat"}
          >
            {playing ? (
              <Pause className="h-6 w-6" fill="currentColor" />
            ) : (
              <Play className="h-6 w-6 translate-x-0.5" fill="currentColor" />
            )}
          </button>
          <PodcastSeekButton
            direction="forward"
            onClick={() => seekTo(positionMs + SKIP_MS)}
            disabled={!ready}
            aria-label="15 saniye ileri"
          />
          <PodcastSpeedButton speed={speed} onClick={cycleSpeed} disabled={!ready} />
        </div>

        <div className="cp-pod-track">
          <input
            type="range"
            min={0}
            max={Math.max(1, totalMs)}
            value={Math.min(Math.round(positionMs), Math.max(1, totalMs))}
            onChange={(event) => seekTo(Number(event.target.value))}
            disabled={!ready}
            aria-label="Ses konumu"
            style={{ ["--cp-pod-pos" as string]: `${progressPct}%` }}
          />
          <div className="cp-pod-time">
            <span>{padClock(positionMs)}</span>
            <span>{padClock(totalMs)}</span>
          </div>
        </div>

        <button
          type="button"
          className={cn("cp-pod-finish", heard && "is-heard")}
          disabled={finishing}
          onClick={onFinish}
        >
          {finishing ? "Kaydediliyor…" : heard ? "Dinledim, devam" : "Devam et"}
          {!finishing && <ChevronRight size={17} aria-hidden />}
        </button>
        </>}
      </footer>
    </section>
  );
}
