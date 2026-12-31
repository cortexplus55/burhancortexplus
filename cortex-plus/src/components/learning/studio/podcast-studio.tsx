"use client";

import { recallBreaks } from "@/lib/learning/podcast-script";
import { startPodcastLine } from "@/lib/learning/podcast-position";
import { positionFailure, studyPosition } from "@/lib/learning/study-position";
import Link from "next/link";
import { podcastQuote, podcastRetryPrice, PODCAST_REVIEW, PODCAST_UNCONFIRMED, PODCAST_UPDATE } from "@/lib/learning/podcast-retry";
import { PodcastOffer, usePodcastSession } from "@/components/chat/realtime/podcast-offer";
import { CREDIT_COSTS, creditLabel } from "@/lib/credits/config";
import { studioTopicsForRequest } from "@/lib/learning/studio-topics";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ledgerDeltaLabel, ledgerTimeLabel, type LedgerEntryView } from "@/lib/credits/wallet-view";
import { Pause, Play } from "lucide-react";
import { toast } from "sonner";
import {
  postStudio,
  StudioEntry,
  StudioFrame,
  StudioLoading,
  StudioResults,
} from "@/components/learning/studio/studio-shared";
import { CreditGate } from "@/components/paywall/credit-gate";
import { PodcastKaraokeLine } from "@/components/parity/podcast-karaoke";
import { PodcastSeekButton, PodcastSpeedButton, SinavRadyosuLink } from "@/components/parity/podcast-transport";
import {
  SPEAKER_LABEL,
  SPEAKERS,
  flattenLines,
  formatClock,
  normalizeChapters,
  speakerLiveBadge,
  type PodcastChapter,
} from "@/lib/learning/podcast-script";
import {
  autoStartReady,
  documentSuggestions,
  sourceNotice,
  StudioChoices,
  StudioSetup,
  StudioSourcePicker,
  type StudioDocument,
  type StudioSourceMode,
  useStudioAutoStart,
} from "@/components/learning/studio/studio-setup";
import {
  DEFAULT_PODCAST_LENGTH,
  podcastSuggestion,
  PODCAST_FORMAT_OPTIONS,
  estimatedPodcastMinutes,
  podcastMinutesLabel,
  type PodcastLength,
} from "@/lib/learning/podcast-formats";
import { cn } from "@/lib/utils";
import { podcastBufferEnd, validatePodcastAudio, validatePodcastPrefix } from "@/lib/learning/podcast-audio-contract";
import { EmojiIcon } from "@/components/ui/emoji-label";

/**
 * Podcast stüdyosu.
 *
 * 18 Eylül 2026'da iki şey birden değişti ve ikisi aynı sorunun iki yüzüydü.
 *
 * Bu sayfa hiç GERÇEK ses çalmıyordu: senaryoyu üretip tarayıcının robot
 * sesine okutuyordu — ücretsiz kullanıcıya da, 599 TL ödeyen Plus abonesine
 * de. İki sesli stüdyo anlatımı yalnızca sınav hazırlığı oynatıcısında vardı.
 * Yani ürünün en cazip özelliğinin kendi sayfası, o özelliği kullanmıyordu.
 *
 * Şimdi: podcast kayıtlı her kademede açık ve stüdyo gerçek sesi çalıyor.
 * Robot ses yolu kalktı. Hak bitince yükseltme duvarı çıkar; özellik
 * kilitli değildir. `/ornek` hazır bölümü girişsiz ve maliyetsiz duruyor.
 *
 * 24 Eylül 2026: üretimden önce ne alınacağı yazılıyor (konu, kaynak, süre,
 * kredi), oynatıcıya 10 sn geri/ileri ve hız geldi, üretilen bölüm
 * kütüphanede kalıyor. Kütüphaneden açılan bölüm için ses satırları
 * önbellekte olduğundan yeniden dinlemek kredi düşürmüyor.
 */

type Track = { chapterIndex: number; url: string; durationMs: number };

export type PodcastLibraryItem = {
  id: string;
  title: string;
  topic: string;
  createdAt: string;
};

export type SavedEpisode = {
  id: string;
  title: string;
  tagline: string;
  topic: string;
  chapters: PodcastChapter[];
};

const SPEEDS = [1, 1.25, 1.5, 2] as const;
/** Tür = süre (19 Ekim 2026'dan beri Araçlar'da da seçilir; önce hep 5 dakikalık diyalogdu). */
const FORMAT_CHOICES = PODCAST_FORMAT_OPTIONS.map((option) => ({
  value: option.id,
  label: `${option.label} · ${podcastMinutesLabel(option.id)}`,
}));

const movementMessages = {
  reserved: "Bölüm için kredi ayrıldı. İşlem sürüyor.",
  checking: "Teslim ve iade henüz doğrulanamadı. Tekrar ücretli işlem başlatma.",
  unconfirmed: "Bölümün teslimi doğrulanamadı. Bu işlem için tekrar ödeme yapma.",
  refunded: "Kredin iade edildi. Yeni bir podcast başlatılmadı.",
  review: PODCAST_REVIEW,
  delivered: "Bölümün hazır. Yeniden dinlemek ücretsiz.",
};

export function PodcastTransaction({ entry, savedAccess }: {
  entry: LedgerEntryView | null;
  savedAccess?: "review" | "unconfirmed";
}) {
  const router = useRouter();
  const [checking, refresh] = useTransition();
  const movement = entry?.podcast;
  const state = movement?.state ?? savedAccess;
  return (
    <StudioFrame tool="podcast" screen={83} kicker="Podcast">
      <div className="ls-player">
        <h2 className="ls-entry-title">Podcast</h2>
        {entry && <p className="ls-credit">{ledgerTimeLabel(entry.at)} · {ledgerDeltaLabel(entry.delta)}</p>}
        <p className="ls-source-notice" role="status" aria-live="polite" aria-atomic="true">
          {checking ? "İşlem kontrol ediliyor…" : state ? movementMessages[state] : "İşlem doğrulanamadı."}
        </p>
        {movement?.state === "delivered" ? (
          <Link className="ls-chapter min-h-11" prefetch={false}
            href={`/studio/podcast?podcastId=${movement.episodeId}`}>Kayıtlı bölümü aç</Link>
        ) : state !== "refunded" && (
          <button className="ls-chapter min-h-11" type="button" disabled={checking}
            onClick={() => refresh(() => router.refresh())}>Durumu kontrol et</button>
        )}
        <Link className="ls-chapter min-h-11" href="/krediler" prefetch={false}>Kredi hareketleri</Link>
      </div>
    </StudioFrame>
  );
}

export function PodcastStudio({
  creditCost,
  initialTopic = "",
  initialTopics = [],
  documents = [],
  initialDocumentId = null,
  library = [],
  savedEpisode = null,
  account, verifiedEpisode = false,
  savedAccess = "ready",
  autoStart = false,
}: {
  creditCost: number | null;
  initialTopic?: string;
  /** Birden çok konu (10 Aralık 2026): `?topics=` ile açılınca liste; konu kutusu değişmediyse uca gider. */
  initialTopics?: string[];
  /** Hazır belgeler; seçilirse senaryo yalnızca o belgeden. */
  documents?: StudioDocument[];
  initialDocumentId?: string | null;
  /** Daha önce üretilen bölümler — yeniden açılabilir. */
  library?: PodcastLibraryItem[];
  /** `?podcastId=` ile açılan kayıtlı bölüm; sese doğrudan geçer. */
  savedEpisode?: SavedEpisode | null;
  account?:string;
  verifiedEpisode?:boolean;
  savedAccess?: "ready" | "review" | "unconfirmed";
  /** `?baslat=1`: "Ne hakkında olsun?" akışından konu ve belgeyle bir kez kendiliğinden başlar. */
  autoStart?: boolean;
}) {
  const [sourceMode, setSourceMode] = useState<StudioSourceMode>(initialDocumentId ? "document" : "topic");
  const [documentId, setDocumentId] = useState<string | null>(initialDocumentId ?? documents[0]?.id ?? null);
  const [chosen, setChosen] = useState<PodcastLength>();
  const [purpose, setPurpose] = useState(initialTopic);
  const [editing,setEditing] = useState(false);
  const [bookmark,setBookmark] = useState<{id:string;revision:string|null;saved:boolean}|null>(null);
  const [bookmarkNote,setBookmarkNote] = useState("");
  const [deferred,setDeferred] = useState(false);
  const [accessNote,setAccessNote] = useState("");
  const [syncing,setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const sourceDocument = sourceMode === "document" ? documents.find((doc) => doc.id === documentId) ?? null : null;
  const pdf = account && !savedEpisode && sourceDocument?.fileName.toLowerCase().endsWith(".pdf")
    ? sourceDocument : null;
  const [focusOffer,setFocusOffer] = useState<{id:string;length:PodcastLength}>();
  const session = usePodcastSession(focusOffer?.id);
  const [quote,setQuote] = useState<{id:string;price?:number;weakTopics?:string[]}>();
  const pdfId = pdf?.id;
  // The prepaid shortcut keeps its previously accepted format. No new
  // suggestion or additional quote changes an operation already in flight.
  const recommend = Boolean(account && !savedEpisode && !autoStart);
  const quoteId = recommend ? account+":"+(pdfId ?? "topic") : null;
  useEffect(()=>{
    if (!quoteId) return;
    let alive = true;
    void podcastQuote(pdfId).then(result=>{ if (alive) setQuote({id:quoteId,...result}); });
    return ()=>{alive=false;};
  },[pdfId,quoteId]);
  const preview = quote?.id===quoteId ? quote : undefined;
  const suggested = podcastSuggestion(purpose,Boolean(preview?.weakTopics?.length));
  const length = chosen ?? (recommend ? suggested.length : DEFAULT_PODCAST_LENGTH);
  const format = PODCAST_FORMAT_OPTIONS.find((option) => option.id === length) ?? PODCAST_FORMAT_OPTIONS[0];
  const [phase, setPhase] = useState<"entry" | "loading" | "play" | "results">("entry");
  const [topic, setTopic] = useState(initialTopic);
  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [chapters, setChapters] = useState<PodcastChapter[]>([]);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  /** Ses gelmediğinde öğrenciye söylenen tek cümle; robot sese düşmüyoruz. */
  const [audioNote, setAudioNote] = useState<string | null>(null);
  const [canRetryAudio, setCanRetryAudio] = useState(false);
  const [index, setIndex] = useState(0);
  const [lineCursor, setLineCursor] = useState(0);
  const [lineClock, setLineClock] = useState({ offsetMs: 0, durationMs: 0 });
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [paywall, setPaywall] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Bölüm değiştirince eski zincir susmalı; her oynatma kendi jetonunu taşıyor.
  const tokenRef = useRef(0);
  const cursorRef = useRef(0);
  const speedRef = useRef<number>(1);
  const openedSavedRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  // Until a seek finishes, currentTime may belong to the preceding audio file.
  const pendingOffset = useRef<number | null>(null);
  const [resumeMs,setResumeMs] = useState(0);
  const [recall,setRecall] = useState(false);
  const recallEnabled = useRef(false);
  const [recalling,setRecalling] = useState(false);
  const recallTimer = useRef<number|undefined>(undefined);
  const [invalidSeek,setInvalidSeek] = useState(false);
  const [refundReview, setRefundReview] = useState(false);
  const [deliveryUnknown, setDeliveryUnknown] = useState(false);
  const [retryPrice, setRetryPrice] = useState<number>();
  const pendingScript = useRef<{ spec: string; id: string; checkOnly?: boolean } | null>(null);
  /*
    Ses akışla gelir (19 Ekim 2026): önce bütün sesi bekliyordu, 5 dakikalık diyalogda senaryo 37 sn
    sürerken oynatıcı ~3,5 dk sonra açıldı. Şimdi ilk satırın sesi gelince açılır; çalarken sıradaki
    satır henüz yoksa oynatıcı onu bekler (waitingRef), gelince kaldığı yerden sürer.
  */
  const linesRef = useRef<(Track | undefined)[]>([]);
  const completeRef = useRef(true);
  const playbackRef = useRef<{
    cancel: () => void;
    pause: () => void;
    retry: () => void;
    advance: (position: number, elapsedMs: number) => void;
  } | null>(null);
  const waitingRef = useRef<(() => void) | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [onDemandAudio, setOnDemandAudio] = useState(false);
  const scriptBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      window.clearTimeout(recallTimer.current);
      mountedRef.current = false;
      tokenRef.current += 1;
      playbackRef.current?.cancel();
      openedSavedRef.current = null;
      audioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    const node = scriptBoxRef.current?.querySelector(".ls-pod-line.is-now");
    if (node && "scrollIntoView" in node) {
      node.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [lineCursor, index]);

  // Kayıtlı bölüm: senaryo hazır, yalnızca ses isteniyor (önbellekteyse bedava).
  useEffect(() => {
    const key = account + ":" + savedEpisode?.id;
    if (!savedEpisode || openedSavedRef.current === key) return;
    openedSavedRef.current = key;
    void openEpisode(savedEpisode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedEpisode,account]);

  function openPaywall() {
    setPaywall(true);
  }

  const knownMs = tracks?.reduce((sum, t) => sum + t.durationMs, 0) ?? 0;
  // Ses gelirken toplam süre senaryodan tahmin; bitince gerçek süre.
  const totalMs = audioLoading ? Math.max(knownMs, estimateEpisodeMinutes(chapters) * 60_000) : knownMs;

  /** Satırın bölüm içindeki başlangıcı — her an gelen satırlardan hesaplanır. */
  function offsetOf(cursor: number): number {
    let sum = 0;
    for (let i = 0; i < cursor; i += 1) sum += linesRef.current[i]?.durationMs ?? 0;
    return sum;
  }

  /** İlk satırla açılır. Uzun kaydın devamı yalnız oynatma sırasında istenir. */
  async function fetchAudio(normalized: PodcastChapter[], savedPodcastId?: string, cachedOnly = false): Promise<boolean> {
    if (!mountedRef.current) return false;
    playbackRef.current?.cancel();
    const expected = flattenLines(normalized);
    const buffered = Boolean(savedPodcastId) && podcastBufferEnd(expected.length, 0) !== expected.length;
    pendingOffset.current = null;
    setCanRetryAudio(false);
    let stalled = false;
    let closed = false;
    let finished = false;
    let from = 0;
    let pending: AbortController | null = null;
    let demand: { position: number; elapsedMs: number } | null = null;
    linesRef.current = [];
    completeRef.current = false;
    waitingRef.current = null;
    setOnDemandAudio(buffered);
    setAudioLoading(true);
    let resolveFirst: () => void = () => {};
    const first = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const publish = () => {
      const prefix: Track[] = [];
      for (const item of linesRef.current) {
        if (!item) break;
        prefix.push(item);
      }
      setTracks(prefix.length ? prefix : null);
      if (!prefix.length) return;
      resolveFirst();
      const resume = waitingRef.current;
      if (resume && prefix.length > cursorRef.current) {
        waitingRef.current = null;
        resume();
      }
    };
    const finish = (note?: string) => {
      if (buffered && (!cachedOnly || from > 0) && note && note !== noCredits) {
        // Eksik parçayı bölüm sonu sayma. Aynı kayıt ve son doğrulanmış aralık üzerinden devam edilebilir.
        stalled = true;
        setAudioNote("Ses yüklenemedi. Kaydın duruyor.");
        setCanRetryAudio(true);
        setAudioLoading(false);
        resolveFirst();
        return;
      }
      finished = true;
      completeRef.current = true;
      setAudioLoading(false);
      if (note && !linesRef.current.some(Boolean)) setAudioNote(note);
      // Çalarken satır beklenip ses bittiyse oynatıcı sona gelmiş sayılır.
      const resume = waitingRef.current;
      waitingRef.current = null;
      resume?.();
      resolveFirst();
    };
    const failed = cachedOnly ? "Kayıtlı ses yüklenemedi. Yeni ses üretmedim. Konumun duruyor." : "Ses bu sefer gelmedi. Senaryoyu aşağıdan okuyabilirsin.";
    const noCredits = "Bu bölümün sesi için kullanım hakkın yetmedi. Senaryoyu aşağıdan okuyabilirsin.";

    async function pump(retry = false) {
      if (closed || finished || stalled || pending) return;
      if (from > 0 && !retry) {
        if (!demand) return;
        let ahead = -demand.elapsedMs;
        for (let i = demand.position; i < from; i++) ahead += linesRef.current[i]?.durationMs ?? 0;
        if (ahead > 20_000 * speedRef.current) return;
      }
      const controller = new AbortController();
      const { signal } = controller;
      pending = controller;
      try {
        const res = await fetch("/api/learning/podcast/audio", {
          signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(savedPodcastId
            ? { savedPodcastId, stream: true, ...(cachedOnly ? {cachedOnly:true} : {}), ...(buffered ? { bufferFrom: from } : {}) }
            : { chapters: normalized, stream: true }),
        });
        if (signal.aborted) return;
        if (res.status === 402) {
          openPaywall();
          finish(noCredits);
          return;
        }
        if (!res.ok || !res.body) {
          finish(failed);
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const chunk = await reader.read();
          if (signal.aborted) return;
          if (chunk.done) break;
          buffer += decoder.decode(chunk.value, { stream: true });
          const parts = buffer.split("\n");
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            if (!part.trim()) continue;
            const event = JSON.parse(part) as {
              type?: string;
              code?: string;
              index?: number;
              speaker?: string;
              text?: string;
              url?: string;
              durationMs?: number;
              lines?: unknown;
            };
            if (event.type === "error") {
              const refused = event.code === "insufficient_credits" || event.code === "premium_required";
              if (refused) openPaywall();
              finish(refused ? noCredits : failed);
              return;
            }
            if (event.type === "line" && typeof event.index === "number") {
              // Her satır senaryodaki yerine karşı denetlenir (bütün ses gelince bir kez daha).
              const end = buffered ? podcastBufferEnd(expected.length, from) : expected.length;
              if (!Number.isInteger(event.index) || event.index < from || !end || event.index >= end) continue;
              const source = expected[event.index];
              if (
                source &&
                event.text === source.text &&
                event.speaker === source.speaker &&
                typeof event.url === "string" &&
                event.url.startsWith("https:") &&
                typeof event.durationMs === "number" && Number.isFinite(event.durationMs) &&
                event.durationMs > 0
              ) {
                linesRef.current[event.index] = {
                  chapterIndex: source.chapterIndex,
                  url: event.url,
                  durationMs: event.durationMs,
                };
                publish();
              }
            }
            if (event.type === "buffer" && buffered) {
              const end = podcastBufferEnd(expected.length, from);
              const verified = end && end < expected.length ? validatePodcastPrefix(normalized, event.lines, end) : null;
              if (!end || !verified) return finish(failed);
              from = end;
              linesRef.current = verified;
              publish();
              return;
            }
            if (event.type === "done") {
              const verified = validatePodcastAudio(normalized, event.lines);
              if (verified) {
                linesRef.current = verified;
                publish();
              }
              finish(verified ? undefined : "Sesin tamamı doğrulanamadı. Senaryoyu aşağıdan okuyabilirsin.");
              return;
            }
          }
        }
        finish(failed);
      } catch {
        if (!signal.aborted) finish(failed);
      } finally {
        pending = null;
        if (demand && !finished && !closed && !stalled) void pump();
      }
    }
    playbackRef.current = {
      cancel() {
        closed = true;
        pending?.abort();
        resolveFirst();
      },
      pause() {
        demand = null;
        if (from > 0) pending?.abort();
      },
      retry() {
        if (!stalled || closed || pending) return;
        stalled = false;
        setCanRetryAudio(false);
        setAudioNote(null);
        setAudioLoading(true);
        void pump(true);
      },
      advance(position, elapsedMs) {
        if (!buffered || closed || finished) return;
        demand = { position, elapsedMs };
        void pump();
      },
    };
    void pump();
    await first;
    return !closed;
  }

  async function mark(remove=false) {
    if (!account || !bookmark || syncing) return;
    const {id,revision} = bookmark;
    const currentMs = deferred ? resumeMs : pendingOffset.current ?? (audioRef.current?.currentTime ?? 0)*1000;
    if (!remove && (invalidSeek || !Number.isFinite(currentMs) || currentMs<0)) {
      setBookmarkNote("Ses konumu doğrulanamadı. Bir satır seçebilirsin.");
      return;
    }
    const offsetMs = Math.round(currentMs);
    setSyncing(true);
    try {
      const result = await studyPosition<{revision:string}>(account,remove ?
        {action:"remove",kind:"podcast",id,revision} : {action:"savePodcast",id,revision,step:lineCursor,offsetMs,speed});
      if (!mountedRef.current || openedSavedRef.current!==account+":"+id) return;
      if (!result.revision) throw new Error("unconfirmed");
      setBookmark({id,revision:result.revision,saved:!remove});
      setBookmarkNote(remove ? "Hesaptaki konum silindi." : (lineCursor+1)+". satır, "+formatClock(offsetMs)+" hesabına kaydedildi.");
    } catch (error) {
      if (openedSavedRef.current===account+":"+id) setBookmarkNote(positionFailure(error));
    }
    finally { setSyncing(false); }
  }

  function selectSilentLine(step:number) {
    setLineCursor(step);
    setResumeMs(0);
    setBookmarkNote("");
    setAudioNote((step+1)+". satırın başı seçildi. Ses başlatılmadı.");
  }

  async function openEpisode(episode: SavedEpisode) {
    stop();
    playbackRef.current?.cancel();
    audioRef.current = null;
    setRecall(false);
    recallEnabled.current=false;
    setBookmark(null);
    setBookmarkNote("");
    setDeferred(false);
    setInvalidSeek(false);
    setResumeMs(0);
    setLineCursor(0);
    setLineClock({offsetMs:0,durationMs:0});
    cursorRef.current=0;
    changeSpeed(1);
    setPhase("loading");
    setAudioNote(null);
    setAccessNote("");
    setTracks(null);
    setTopic(episode.topic);
    setTitle(episode.title);
    setTagline(episode.tagline || "Kütüphaneden yeniden açıldı.");
    setChapters(episode.chapters);
    setIndex(0);
    setElapsedMs(0);
    setPlaying(false);
    if (account && verifiedEpisode) {
      const token = tokenRef.current;
      try {
        const {revision,step,offsetMs,speed:rate} = await studyPosition<{
          revision:string|null;step:number|null;offsetMs?:number;speed?:number;
        }>(
          account,{action:"openPodcast",id:episode.id});
        if (!mountedRef.current || token!==tokenRef.current) return;
        const line = step===null ? null : flattenLines(episode.chapters)[step];
        if (step!==null && !line) throw new Error("unconfirmed");
        setBookmark({id:episode.id,revision,saved:step!==null});
        if (line && step!==null) {
          setResumeMs(offsetMs ?? 0);
          changeSpeed(SPEEDS.find(v=>v===rate) ?? 1);
          setLineCursor(step);
          setIndex(line.chapterIndex);
          setDeferred(true);
          setAudioNote((step+1)+". satır · "+(offsetMs===undefined ?
            "Eski kayıtta saniye yok. Satırın başından dinleyebilirsin." :
            formatClock(offsetMs)+" · "+(rate ?? 1)+"×. Ses başlatılmadı."));
          setPhase("play");
          return;
        }
      } catch (error) {
        if (!mountedRef.current || token!==tokenRef.current) return;
        // The existing audio route checks the receipt again. Never start it on an uncertain read.
        if (error instanceof Error && error.message==="position_unavailable") {
          setAudioNote("Kayıtlı konuma ulaşamadım. İstersen bir satır seçip dinleyebilirsin.");
          setDeferred(true);
          setPhase("play");
        } else {
          setAccessNote(positionFailure(error));
        }
        return;
      }
    }
    if (await fetchAudio(episode.chapters, episode.id)) setPhase("play");
  }

  // `?baslat=1` (10 Aralık 2026, "Ne hakkında olsun?" akışı): konu ve belgeyle bir kez kendiliğinden başlar.
  useStudioAutoStart(
    autoStart,
    initialTopic,
    autoStartReady({ conversation: false, sourceMode, hasDocument: Boolean(sourceDocument), topic: initialTopic }),
    (next) => void start(next,true),
  );

  const withTopics = (text: string) => {
    const topics = studioTopicsForRequest(text, initialTopic, initialTopics);
    return topics ? { topics } : {};
  };

  const quotedPrice = preview?.price;
  async function start(nextTopic: string, previouslyApproved = false) {
    const approvedCredits = retryPrice ?? (previouslyApproved ? undefined : quotedPrice);
    if (!previouslyApproved && quoteId && approvedCredits===undefined && !pendingScript.current?.checkOnly) {
      const price = await podcastRetryPrice();
      setQuote({...preview,id:quoteId,price});
      setNotice(price===undefined ? "Ücret doğrulanamadı. Yayın başlatılmadı." : "Ücreti kontrol edip yayını onaylayabilirsin.");
      return;
    }
    setPhase("loading");
    setAudioNote(null);
    setTracks(null);
    setElapsedMs(0);

    const request = {
      topic: nextTopic,
      length,
      ...withTopics(nextTopic),
      ...(sourceDocument ? { documentId: sourceDocument.id } : {}),
    };
    const spec = JSON.stringify(request);
    if (quoteId && !previouslyApproved && approvedCredits===undefined && pendingScript.current?.spec!==spec) return;
    if (pendingScript.current?.spec !== spec) pendingScript.current = { spec, id: crypto.randomUUID() };
    const attempt = pendingScript.current;
    const { id: clientRequestId, checkOnly } = attempt;
    attempt.checkOnly = true;
    setDeliveryUnknown(false);
    const script = await postStudio<{
      title?: string;
      tagline?: string;
      chapters?: unknown[];
      podcastId?: string | null;
      source?: { kind?: string; wholeDocument?: boolean; matched?: boolean; fileName?: string | null };
    }>("/api/learning/podcast/generate", { ...request, clientRequestId, approvedCredits }, { checkOnly });

    if ("paywall" in script) {
      attempt.checkOnly = false;
      openPaywall();
      setPhase("entry");
      return;
    }
    if (!script.ok && script.refundReview && pendingScript.current?.id === clientRequestId) {
      setRefundReview(true);
      setPhase("entry");
      return;
    }
    if (!script.ok && pendingScript.current?.id === clientRequestId &&
        ((script.refunded && script.code === "operation_refunded") || (approvedCredits !== undefined && script.code === "price_changed"))) {
      const price = await podcastRetryPrice();
      if (price !== undefined && pendingScript.current?.id === clientRequestId) {
        if (script.refunded) pendingScript.current = null;
        else {
          attempt.checkOnly = false;
          if (quoteId) setQuote({...preview,id:quoteId,price});
        }
        setRetryPrice(price);
      }
    }
    if (!script.ok || !script.data.chapters?.length) {
      setDeliveryUnknown(script.ok || (!script.refunded && script.code !== "document_not_ready" &&
        script.code !== "missing_operation" && script.code !== "price_changed"));
      toast.error(
        !script.ok && script.code === "missing_operation" ? PODCAST_UPDATE
          : !script.ok && script.code === "document_not_ready" ? "Belge henüz hazır değil ya da içi boş."
            : !script.ok && script.refunded ? "Podcast hazırlanamadı. Kredin iade edildi."
              : PODCAST_UNCONFIRMED,
      );
      setPhase("entry");
      return;
    }
    if (pendingScript.current?.id === clientRequestId) pendingScript.current = null;

    setRetryPrice(undefined);
    setNotice(sourceNotice(script.data.source));
    const normalized = normalizeChapters(script.data.chapters);
    if (!normalized.length) {
      toast.error("Podcast bu sefer gelmedi. Yeniden dene.");
      setPhase("entry");
      return;
    }

    openedSavedRef.current = account && script.data.podcastId ? account+":"+script.data.podcastId : null;
    audioRef.current?.pause();
    audioRef.current = null;
    cursorRef.current = 0;
    setInvalidSeek(false);
    setBookmark(account && script.data.podcastId ? {id:script.data.podcastId,revision:null,saved:false} : null);
    setBookmarkNote("");
    setDeferred(false);
    setLineCursor(0);
    setTopic(nextTopic);
    setTitle(script.data.title ?? nextTopic);
    setTagline(script.data.tagline ?? "Kısa, konuşma dilinde bir tekrar.");
    setChapters(normalized);
    setIndex(0);
    setPlaying(false);

    // Podcast bedeli sesi de içerir. Açılış ve ilk dinleme aynı kaydı kullanır.
    if (await fetchAudio(normalized, script.data.podcastId ?? undefined)) setPhase("play");
  }

  function applySpeed(element: HTMLAudioElement) {
    element.playbackRate = speedRef.current;
  }

  function playFrom(trackIndex: number, offsetSec = 0, paused = false) {
    if (!linesRef.current[trackIndex] && completeRef.current) return;
    waitingRef.current = null;
    setInvalidSeek(false);
    window.clearTimeout(recallTimer.current);
    setRecalling(false);
    setBookmarkNote("");

    const token = ++tokenRef.current;
    if (!audioRef.current) audioRef.current = new Audio();
    const element = audioRef.current;

    const step = (cursor: number, startAt: number, stayPaused = false) => {
      if (token !== tokenRef.current) return;
      pendingOffset.current = startAt*1000;
      if (!stayPaused) playbackRef.current?.advance(cursor, startAt * 1000);
      const track = linesRef.current[cursor];
      if (!track) {
        // Ses hâlâ geliyorsa sıradaki satır beklenir; gelince buradan sürer.
        if (!completeRef.current) {
          element.onended = null;
          element.ontimeupdate = null;
          element.pause();
          cursorRef.current = cursor;
          setLineCursor(cursor);
          waitingRef.current = () => step(cursor, startAt, stayPaused);
          return;
        }
        setPlaying(false);
        setPhase("results");
        return;
      }
      cursorRef.current = cursor;
      setLineCursor(cursor);
      setLineClock({ offsetMs: startAt * 1000, durationMs: track.durationMs });
      setIndex(track.chapterIndex);
      element.pause();
      element.src = track.url;
      setElapsedMs(offsetOf(cursor)+startAt*1000);
      applySpeed(element);
      element.ontimeupdate = () => {
        if (token !== tokenRef.current || pendingOffset.current !== null) return;
        if (!element.paused) playbackRef.current?.advance(cursor, element.currentTime * 1000);
        setLineClock({ offsetMs: element.currentTime * 1000, durationMs: track.durationMs });
        setElapsedMs(offsetOf(cursor) + element.currentTime * 1000);
      };
      element.onended = () => {
        if (token!==tokenRef.current) return;
        if (!recallEnabled.current || !breaks.has(cursor)) return step(cursor+1,0);
        setRecalling(true);
        pendingOffset.current=0;
        cursorRef.current=cursor+1;
        recallTimer.current=window.setTimeout(()=>{
          if (token!==tokenRef.current) return;
          setRecalling(false);
          step(cursor+1,0);
        },4000);
      };
      element.onerror = () => {
        if (token !== tokenRef.current) return;
        playbackRef.current?.pause();
        setPlaying(false);
        toast.error("Ses çalınamadı", {
          description: "Bağlantını kontrol edip tekrar dener misin?",
        });
      };
      const current = () => token === tokenRef.current && cursorRef.current === cursor;
      startPodcastLine(element,startAt,current,()=>{
        pendingOffset.current = null;
        applySpeed(element);
        if (!stayPaused) void element.play().catch(() => {
          if (!current()) return;
          playbackRef.current?.pause();
          setPlaying(false);
        });
      },()=>{
        playbackRef.current?.pause();
        setPlaying(false);
        setInvalidSeek(true);
        setBookmarkNote("Bu saniye seste bulunamadı. Dinlemek için bir satır seç.");
      });
    };

    setPlaying(!paused);
    step(trackIndex, offsetSec, paused);
  }

  /** Bölümün ilk satırı — bölüm düğmeleri buraya atlıyor. */
  function firstTrackOf(chapterIndex: number) {
    const at = flatLines.findIndex((track) => track.chapterIndex === chapterIndex);
    return at === undefined || at < 0 ? 0 : at;
  }

  function toggle() {
    if (!tracks?.length) return;
    const element = audioRef.current;
    if (playing) {
      // Sıradaki satırı bekliyorduysa o satır gelince kendiliğinden çalmasın.
      if (pendingOffset.current !== null) tokenRef.current += 1;
      if (recalling) {
        window.clearTimeout(recallTimer.current);
        setRecalling(false);
        setLineCursor(cursorRef.current);
      }
      waitingRef.current = null;
      playbackRef.current?.pause();
      element?.pause();
      setPlaying(false);
      return;
    }
    if (invalidSeek) return;
    if (pendingOffset.current !== null) {
      playFrom(cursorRef.current,pendingOffset.current/1000);
      return;
    }
    if (element?.src && !element.ended) {
      const token = tokenRef.current;
      setPlaying(true);
      applySpeed(element);
      playbackRef.current?.advance(cursorRef.current,element.currentTime*1000);
      void element.play().catch(()=>{
        if (token !== tokenRef.current) return;
        playbackRef.current?.pause();
        setPlaying(false);
      });
      return;
    }
    playFrom(firstTrackOf(index));
  }

  /**
   * 15 saniye ileri/geri. Satırlar ayrı ses dosyaları olduğu için sıçrama
   * dosya sınırını aşarsa komşu satıra taşınır; zaman çizelgesi öğrenci için
   * tek bir bölüm gibi akar.
   */
  function seek(deltaSec: number) {
    const list = tracks;
    if (!list?.length) return;
    const cursor = cursorRef.current;
    const element = audioRef.current;
    const withinMs = pendingOffset.current ?? (element?.src ? element.currentTime * 1000 : 0);
    let targetMs = offsetOf(cursor) + withinMs + deltaSec * 1000;
    // Yalnız gelmiş sese sıçranır.
    targetMs = Math.max(0, Math.min(targetMs, Math.max(0, knownMs - 500)));

    let target = 0;
    for (let i = 0; i < list.length; i += 1) {
      if (targetMs < offsetOf(i) + list[i].durationMs) {
        target = i;
        break;
      }
      target = i;
    }
    const offsetSec = (targetMs - offsetOf(target)) / 1000;
    const wasPlaying = playing;
    playFrom(target, offsetSec, !wasPlaying);
    if (!wasPlaying) {
      // Duraklatılmışken sıçrama: konumu al, çalmaya başlama.
      const el = audioRef.current;
      el?.pause();
      playbackRef.current?.pause();
      setPlaying(false);
      setElapsedMs(targetMs);
    }
  }

  function changeSpeed(next: (typeof SPEEDS)[number]) {
    setSpeed(next);
    speedRef.current = next;
    if (audioRef.current) applySpeed(audioRef.current);
  }

  /** Hız düğmesi (ortak tasarım): dokununca sıradaki hız, 2×'ten sonra 1×. */
  function cycleSpeed() {
    changeSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!);
  }

  function stop() {
    window.clearTimeout(recallTimer.current);
    setRecalling(false);
    tokenRef.current += 1;
    waitingRef.current = null;
    playbackRef.current?.pause();
    audioRef.current?.pause();
    setPlaying(false);
  }

  const chapter = chapters[index];
  const progressPct = totalMs > 0 ? Math.min(100, (elapsedMs / totalMs) * 100) : 0;
  const flatLines = flattenLines(chapters);
  const activeFlat = flatLines[lineCursor];
  const breaks = recallBreaks(chapters);
  const liveSpeaker = activeFlat?.speaker ?? chapter?.lines[0]?.speaker ?? "ada";
  // Yalnız konuşan sesler gösterilir (30 Ekim 2026, canlı tur): tek sesli özette de "ADA / KEREM" çiziliyordu.
  const voices = SPEAKERS.filter((speaker) => flatLines.some((line) => line.speaker === speaker));
  const shownVoices = voices.length ? voices : SPEAKERS;
  const soloVoice = shownVoices.length === 1;

  if (accessNote || refundReview || savedAccess !== "ready") {
    return (
      <StudioFrame tool="podcast" screen={83} kicker="Podcast">
        <div className="ls-player">
          <h2 className="ls-entry-title">Podcast</h2>
          <p className="ls-source-notice" role="status">
            {accessNote || (refundReview || savedAccess === "review" ? PODCAST_REVIEW : PODCAST_UNCONFIRMED)}
          </p>
          <Link href="/studio/podcast" className="ls-chapter" onClick={() => setRefundReview(false)}>
            Podcast stüdyosuna dön
          </Link>
        </div>
      </StudioFrame>
    );
  }

  return (
    <StudioFrame tool="podcast" screen={phase === "entry" ? 83 : 90} kicker="Podcast">
      {phase === "entry" ? (
        <>
          {deliveryUnknown && <div role="status" className="ls-source-notice">
            {PODCAST_UNCONFIRMED}
            <Link href="/krediler" className="ls-chapter min-h-11" prefetch={false}>Kredi hareketleri</Link>
          </div>}
          {focusOffer && pdf && focusOffer.length!=="standart" ? (
            <div className="ls-player">
              <p className="ls-credit">{pdf.fileName}</p>
              <PodcastOffer session={session} actionClass="ls-cta"
                request={{operationId:focusOffer.id,documentId:pdf.id,message:"",history:[]}}
                command={{kind:"podcast",length:focusOffer.length,topic:null,pdf:true,weakFocus:true}}
                close={()=>setFocusOffer(undefined)} onStart={()=>setNotice(null)} />
            </div>
          ) : null}
          <div hidden={Boolean(focusOffer)} className={focusOffer ? "hidden" : "contents"}>
          <StudioEntry
            tool="podcast"
            title="Podcast"
            belowHero={
              // 8 Kasım 2026: tam genişlik şerit yerine başlığın altında küçük bir düğme (ürün sahibinin onayı).
              // 30 Kasım 2026: yanında Sınav Radyosu (hazırlıklarındaki hazır podcast'ler sırayla, 0 kredi).
              <p className="ls-pod-sample-row ls-pod-sample-row--radio">
                <a href="/ornek" className="ls-pod-lock-link ls-pod-sample">
                  <EmojiIcon emoji="🎧" /> Örnek bölümü dinle
                </a>
                <SinavRadyosuLink />
              </p>
            }
            placeholder={recommend ? "Örn. Fotosentez için hızlı tekrar" : sourceDocument ? "Örn. Belgenin tamamı ya da bir bölüm" : "Örn. Hücre bölünmesi"}
            submitLabel={retryPrice === undefined ? "Yayını hazırla" : "Yeni yayın hazırla · " + creditLabel(retryPrice)}
            creditCost={creditCost}
            initialTopic={purpose}
            onTopicChange={recommend ? setPurpose : undefined}
            suggestions={documentSuggestions(sourceDocument)}
            setup={
              <StudioSetup>
                <StudioSourcePicker
                  idPrefix="podcast"
                  documents={documents}
                  mode={sourceMode}
                  onModeChange={setSourceMode}
                  documentId={documentId}
                  onDocumentChange={setDocumentId}
                />
                {recommend && <>
                  <p className="ls-credit" role="status">
                    {chosen ? "Seçimin" : suggested.reason+" önerim"} · {format.label} · {podcastMinutesLabel(length)}
                    {" · "}{length==="ozet" || length==="basit" ? "Ada" : "Ada ve Kerem"}
                    {" · "}{retryPrice!==undefined || quotedPrice!==undefined ? creditLabel(retryPrice ?? quotedPrice!) :
                      preview ? "Ücret doğrulanamadı" : "Ücret kontrol ediliyor…"}
                    {" · "}Tekrar dinleme {creditLabel(CREDIT_COSTS.reopen)}
                  </p>
                  <button type="button" className="ls-chapter min-h-11" aria-expanded={editing}
                    onClick={()=>setEditing(!editing)}>{editing ? "Ayarları kapat" : "Ayarları değiştir"}</button>
                </>}
                {(!recommend || editing) && <>
                  <StudioChoices label="Tür ve süre" options={FORMAT_CHOICES} value={length} onChange={setChosen} />
                  {recommend && chosen && <button type="button" className="ls-chip min-h-11"
                    onClick={()=>setChosen(undefined)}>Öneriye dön</button>}
                  {pdf && <button type="button" className="ls-chapter min-h-11"
                    onClick={()=>setFocusOffer({id:crypto.randomUUID(),length})}>Bu PDF’deki eksiklerim</button>}
                </>}
              </StudioSetup>
            }
            onSubmit={(next) => void start(next)}
          />

          {recommend && notice && <p role="status" className="ls-credit">{notice}</p>}
          </div>
          {!focusOffer && <dl className="ls-pod-preflight" aria-label="Yayın özeti">
            <div>
              <dt>Kaynak</dt>
              <dd>{sourceDocument ? sourceDocument.fileName : "Konu (genel bilgi)"}</dd>
            </div>
            <div>
              <dt>Tahmini süre</dt>
              <dd>{podcastMinutesLabel(format.id)} · {format.blurb}
                {format.id==="soru_cevap" && " · Hafıza için uygun sorularda 4 saniye düşünme arası açabilirsin."}
              </dd>
            </div>
          </dl>}

          {library.length ? (
            <section className="ls-pod-library" aria-labelledby="pod-library-heading">
              <h2 id="pod-library-heading" className="ls-credit">
                Yayınların
              </h2>
              <ul>
                {library.map((item) => (
                  <li key={item.id}>
                    <Link href={`/studio/podcast?podcastId=${item.id}`} className="ls-chapter">
                      <span>{item.title}</span>
                      <em className="ls-credit" style={{ fontStyle: "normal" }}>
                        Dinle · {creditLabel(CREDIT_COSTS.reopen)}
                      </em>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}

      {phase === "loading" ? (
        <StudioLoading
          title="Stüdyo ısınıyor"
          lead={savedEpisode && !title ? "Bölüm kütüphaneden açılıyor." : "Anlatım yazılıyor, sesler kaydediliyor."}
        />
      ) : null}

      {phase === "play" && chapter ? (
        <div className="ls-player">
          <p className="ls-studio-kicker">{tagline}</p>
          <h2 className="ls-entry-title">{title}</h2>
          {notice ? <p className="ls-source-notice">{notice}</p> : null}

          {tracks?.length ? (
            <>
              <div className={cn("ls-duo", soloVoice && "is-solo")} aria-hidden>
                {shownVoices.map((speaker) => {
                  const live = liveSpeaker === speaker;
                  return (
                    <div
                      key={speaker}
                      className={cn("ls-duo-orb", `is-${speaker}`, live && "is-live", live && playing && "is-on", !live && "is-dim")}
                    >
                      <span>{SPEAKER_LABEL[speaker]}</span>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                className="ls-play-orb"
                disabled={invalidSeek}
                onClick={toggle}
                aria-label={playing ? "Duraklat" : "Oynat"}
              >
                {playing ? <Pause className="h-7 w-7" /> : <Play className="h-7 w-7" />}
              </button>
              {activeFlat ? (
                <p className={cn("ls-pod-who", `is-${liveSpeaker}`)} aria-live="polite">
                  {speakerLiveBadge(liveSpeaker, activeFlat.beat, activeFlat.text)}
                </p>
              ) : null}

              {/* 15 sn düğmeleri ve hız hazırlık oynatıcısı ve Sınav Radyosu ile ortak (30 Kasım 2026). */}
              <div className="ls-pod-transport">
                <PodcastSeekButton direction="back" onClick={() => seek(-15)} aria-label="15 saniye geri" />
                <div
                  className="ls-pod-progress"
                  role="progressbar"
                  aria-label="Yayın ilerlemesi"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(totalMs / 1000)}
                  aria-valuenow={Math.round(elapsedMs / 1000)}
                  aria-valuetext={`${formatClock(elapsedMs)} / ${formatClock(totalMs)}`}
                >
                  <span style={{ width: `${progressPct}%` }} />
                </div>
                <PodcastSeekButton direction="forward" onClick={() => seek(15)} aria-label="15 saniye ileri" />
                <PodcastSpeedButton speed={speed} onClick={cycleSpeed} />
              </div>
              <p className="ls-credit ls-pod-clock">
                {formatClock(elapsedMs)} / {audioLoading ? "~" : ""}
                {formatClock(totalMs)}
              </p>
              {audioLoading ? (
                <p className="ls-credit" role="status">
                  {onDemandAudio
                    ? "Dinlemeye başlayabilirsin. Ses, dinledikçe hazırlanır."
                    : "Dinlemeye başlayabilirsin; sesin geri kalanı hazırlanıyor."}
                </p>
              ) : null}

              <div className={cn("ls-wave", playing && "is-on")} aria-hidden>
                {Array.from({ length: 8 }, (_, i) => (
                  <span key={i} style={{ height: `${30 + ((i * 17) % 70)}%` }} />
                ))}
              </div>
            </>
          ) : (
            <p className="ls-flash-text" role="status">
              {audioNote}
            </p>
          )}

          {deferred && savedEpisode && !tracks?.length && <button type="button" className="ls-chapter min-h-11"
            disabled={audioLoading} onClick={async()=>{
              const step = lineCursor;
              const offset = resumeMs;
              const token = tokenRef.current;
              if (await fetchAudio(chapters,savedEpisode.id,true) && token===tokenRef.current && linesRef.current.length) {
                setDeferred(false);
                playFrom(step,offset/1000);
              }
            }}>{resumeMs ? "Kaldığım yerden dinle" : "Bu satırdan dinle"}</button>}
          {canRetryAudio ? (
            <div role="status">
              {tracks?.length ? <p>{audioNote}</p> : null}
              <button type="button" className="ls-chapter" onClick={() => playbackRef.current?.retry()}>
                Sesi tekrar yükle
              </button>
            </div>
          ) : null}
          {breaks.size>0 && tracks?.length ? (
            <button type="button" className={cn("ls-chapter min-h-11",recall && "is-on")}
              aria-pressed={recall} disabled={recalling}
              onClick={()=>{recallEnabled.current=!recall;setRecall(!recall);}}>
              {recalling ? "Önce sen hatırla…" : "Hafıza · 4 saniye düşünme arası"}
            </button>
          ) : null}
          <p className="ls-flash-text">{chapter.title}</p>
          <div className="ls-explain ls-pod-script" style={{ textAlign: "left" }} ref={scriptBoxRef}>
            {chapter.lines.map((line, i) => {
              const chapterStart = flatLines.findIndex((item) => item.chapterIndex === index);
              const global = (chapterStart < 0 ? 0 : chapterStart) + i;
              const current = global === lineCursor;
              if (recall && global>lineCursor && breaks.has(global-1)) return null;
              return (
                <button
                  key={`${line.speaker}-${i}`}
                  type="button"
                  className={cn("ls-pod-line", `is-${line.speaker}`, current && "is-now")}
                  onClick={() => {
                    if (!tracks?.length) { if (deferred && !audioLoading) selectSilentLine(global); return; }
                    playFrom(global);
                  }}
                >
                  {soloVoice ? null : (
                    <>
                      <strong>{SPEAKER_LABEL[line.speaker]}</strong>{" "}
                    </>
                  )}
                  {current && lineClock.durationMs > 0 ? (
                    <PodcastKaraokeLine text={line.text} currentTime={lineClock.offsetMs} duration={lineClock.durationMs} />
                  ) : (
                    line.text
                  )}
                </button>
              );
            })}
          </div>

          {bookmark && !playing && <>
            <button type="button" disabled={syncing} className="ls-chapter min-h-11" onClick={()=>void mark()}>Satırı hesabıma kaydet</button>
            {bookmark.saved && <button type="button" disabled={syncing} className="ls-chapter min-h-11" onClick={()=>void mark(true)}>Hesaptaki konumu sil</button>}
            {bookmarkNote && <p className="ls-credit" role="status">{bookmarkNote}</p>}
          </>}
          <div className="ls-chapters">
            {chapters.map((item, i) => (
              <button
                key={`${item.title}-${i}`}
                type="button"
                className={cn("ls-chapter", i === index && "is-on")}
                aria-current={i === index ? "true" : undefined}
                onClick={() => {
                  if (!tracks?.length) {
                    if (audioLoading) return;
                    setIndex(i);
                    if (deferred) selectSilentLine(firstTrackOf(i));
                    return;
                  }
                  stop();
                  playFrom(firstTrackOf(i));
                }}
              >
                <span>
                  {i + 1}. {item.title}
                </span>
                <em className="ls-credit" style={{ fontStyle: "normal" }}>
                  {i === index && playing ? "çalıyor" : "bölüm"}
                </em>
              </button>
            ))}
          </div>
          <p className="ls-pod-sample-row ls-pod-sample-row--radio">
            <SinavRadyosuLink />
          </p>
        </div>
      ) : null}

      {phase === "results" ? (
        <StudioResults
          tool="podcast"
          topic={topic}
          title="Yayın bitti."
          lead={`Tekrar dinleme ${creditLabel(CREDIT_COSTS.reopen)}. Bu bölüm kütüphanende duruyor.`}
          onAgain={() => {
            setIndex(0);
            setPhase("play");
            playFrom(0);
          }}
          onNew={() => {
            stop();
            setPhase("entry");
          }}
        />
      ) : null}

      <CreditGate
        open={paywall}
        onOpenChange={setPaywall}
        message="Bu podcast için hakkın yetmiyor. Yenilenince ya da paketinle devam edebilirsin."
        action="PODCAST_GENERATE"
        actionLabel="Podcast"
        returnPath="/studio/podcast"
      />
    </StudioFrame>
  );
}

/**
 * Metin uzunluğundan dinleme süresi — kütüphane ve önizleme için; ölçülen okuma hızıyla (kelime/dk). 24 Ekim 2026
 * lansman testi: 5 dakikalık diyalog yüklenirken "~3:00" gösterdi, ses 4:24 çıktı — tahmin faturalamanın
 * 900 karakter/dk sabitini kullanıyordu (gerçek konuşma ~620 karakter/dk).
 */
export function estimateEpisodeMinutes(chapters: PodcastChapter[]): number {
  const lines = chapters.flatMap((chapter) => chapter.lines);
  const words = lines.reduce((sum, line) => sum + line.text.split(/\s+/).filter(Boolean).length, 0);
  return estimatedPodcastMinutes(words, new Set(lines.map((line) => line.speaker)).size > 1 ? "duo" : "single");
}
