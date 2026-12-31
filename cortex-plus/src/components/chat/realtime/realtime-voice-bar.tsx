"use client";

import { OfflineReview } from "@/components/chat/offline-review";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { Camera, Maximize2, Mic, MicOff, Plus, RotateCcw, SendHorizontal, Square, X } from "lucide-react";
import { receiveBoardCard } from "@/lib/tutor/realtime/board-pages";
import { RealtimeBoardCard } from "@/components/chat/realtime/realtime-board-card";
import type { DeckRequest } from "@/lib/tutor/deck-types";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { PushToTalk } from "./push-to-talk";
import { RealtimeCallScreen } from "@/components/chat/realtime/realtime-call-screen";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { CORTEX_DEVICE_PLUGIN, cortexDevice, nativePluginHasMethod } from "@/lib/platform/native-device";
import {
  CALL_COPY,
  CALL_FULLSCREEN_MAX_WIDTH,
  EMPTY_CALL_LINES,
  VOICE_BETA,
  VOICE_BETA_LABEL,
  applyCallUpdate,
  callClockLine,
  type CallLines,
} from "@/lib/tutor/realtime/call-screen";
import { VOICE_GIFT_BADGE, VOICE_GIFT_END_COPY, VOICE_GIFT_ENDING_NOTICE } from "@/lib/tutor/realtime/voice-gift-rules";
import { markVoiceGiftUsed } from "@/lib/tutor/realtime/voice-gift-client";
import { RealtimeVoiceSettings } from "@/components/chat/realtime/realtime-voice-settings";
import { getCreditState, subscribeCredits } from "@/lib/credits/wallet-store";
import {
  LOW_CREDIT_WARNING,
  REALTIME_IDLE_WARNING,
  REALTIME_IMAGE_MAX,
  REALTIME_MINUTE_CREDITS,
  REALTIME_RECONNECTING_TEXT,
  VOICE_RESEARCHING_TEXT,
  type BoardCard,
  type RealtimeVoiceId,
  type VoiceSourceMode,
} from "@/lib/tutor/realtime/config";
import type { TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";
import { languagePractice } from "@/lib/tutor/realtime/language-practice";
import { readVoicePrefs, VOICE_PREFS_KEY, writeVoicePrefs, type VoicePrefs } from "@/lib/tutor/realtime/voice-prefs";
import { lessonRecommendation } from "@/lib/teacher/lesson-recommendation";
import { loadTeacherCharacter, saveTeacherCharacter, TEACHER_CHARACTER_EVENT } from "@/lib/teacher/character-client";
import { teacherCharacter, teacherCharacterByVoice, type TeacherCharacterId } from "@/lib/teacher/characters";
import {
  SESSION_BADGE,
  formatElapsed,
  remainingTalk,
  remainingTalkLabel,
  type SessionBadgeStatus,
} from "@/lib/tutor/realtime/session-info";
import {
  MIC_POLICY_MESSAGE,
  useRealtimeTutor,
  type RealtimeClientDeps,
  type RealtimeEndResult,
  type RealtimeTutorProblem,
  type RealtimeTutorStatus,
} from "@/lib/tutor/realtime/use-realtime-tutor";
import "@/styles/realtime-voice.css";

/*
  Canlı sesli öğretmen çubuğu (21 Kasım 2026). Sohbetin yazma alanının yerine oturur: öğrenci ekrandan ayrılmadan
  öğretmenle konuşur, söylenenler `onTranscript` ile sohbetin akışına canlı düşer, oturum bitince konuşma sunucuda sohbet
  geçmişine yazılır.

  Dışa açık arayüz (entegrasyon bunu kullanır):
    conversationId / prepId   konuşmanın bağlamı (sunucu sahipliği doğrular)
    onTranscript(turn)        { role, text, final, id }: aynı `id` için metin büyür; `final` true olunca kesinleşir. Boş
                              metinle gelen final satır (söz yazıya dökülemedi) akıştan kaldırılır.
    onBoardCard(card)         { id, kind: "formula" | "concept", title, body }: tahta kartı; akışa eklenir.
    onEnded(result)           { conversationId, seconds, reason }: çubuğun işi bitti, yazma alanı geri gelebilir. Normal
                              bitişte konuşma kaydedilince; hata ya da kredi davetinde öğrenci paneli kapatınca (davet
                              ekranda kalsın diye) çağrılır. Bir kez.
    onUpgrade()               "Kredi al" (Merkezi Kredi, 3 Aralık 2026: yetersiz kredi penceresi); verilmezse ödeme
                              sayfasına gider.
  Kartları çubuk kendisi de çizer (`showBoard`, varsayılan: `onBoardCard` verilmemişse). Bakiye bir sonraki dakikaya
  yetmiyorsa dakikanın son 15 saniyesinde nazik uyarı görünür; dakika bitince görüşme temizce kapanır.

  Üst bilgi şeridi (3 Aralık 2026): geçen süre ("01:24"), kalan konuşma süresi ("Kalan ~4 dk"; kurucuda "Sınırsız") ve
  durum rozeti. `infoTarget` verilirse şerit oraya (sohbetin üstündeki yuvaya) çizilir; verilmezse çubuğun en üstünde.

  Pro kalite (4 Aralık 2026): şeritte "Ses ayarları" (Kadın / Erkek Hoca sonraki görüşmede, Yavaş / Normal / Hızlı hemen,
  Bas-Konuş); kopan bağlantıda "Yeniden bağlanılıyor..." (ek kredi yok); 45 sn sessizlikte "Hâlâ orada mısın?" + "Devam
  et", 60 sn'de temiz kapanış; görüşmede en çok 10 fotoğraf (dakikaya dahil). Kartlar: formül, kilit kavram, özet.
*/

export type RealtimeVoiceBarProps = {
  onDeckRequest?: (request: DeckRequest) => void;
  deckPanel?: ReactNode;
  deckShortcut?: ReactNode;
  /** Display the server-selected voice for an isolated lesson. Never write an account preference. */
  lessonVoice?: RealtimeVoiceId;
  /** Ekrandaki yazılı konuşma, yeniden modele yollanmaz. */
  previousMessages?: readonly { role: "assistant" | "user"; content: string }[];
  conversationId?: string | null;
  prepId?: string | null;
  lessonAttemptId?: string;
  documentId?: string | null;
  sourceMode?: VoiceSourceMode;
  sourceLabel?: string | null;
  gradeLevel?: string | null;
  contextSuggestion?: ReturnType<typeof lessonRecommendation>;
  onTeacherSaved?: (id: TeacherCharacterId) => void;
  onSessionTeacher?: (id: TeacherCharacterId) => void;
  teacherFace?: boolean;
  onTranscript: (turn: TranscriptUpdate) => void;
  onEnded: (result: RealtimeEndResult) => void;
  /** Yazma alanını geri getirebilen sohbetlerde önizleme veya bağlantı hatasından dönüş. */
  onContinueWriting?: (result: RealtimeEndResult) => void;
  onUpgrade?: () => void;
  onBoardCard?: (card: BoardCard) => void;
  showBoard?: boolean;
  /** Takılınca hemen bağlanır (varsayılan). */
  autoStart?: boolean;
  /** Öğrenci girişinde mikrofon ve ücretli oturum için ayrı bir onay gerekir. */
  confirmStart?: boolean;
  /** "bottom": ekranın altına yapışık (telefonda yazma alanının yerinde); varsayılan akışın içinde. */
  dock?: "inline" | "bottom";
  endpoint?: string;
  deps?: Partial<RealtimeClientDeps>;
  className?: string;
  /** Üst bilgi şeridinin çizileceği yuva (sohbet ekranının üstü); verilmezse çubuğun içinde. */
  infoTarget?: HTMLElement | null;
  /**
   * İlk 2 dakika hediye (11 Aralık 2026, T-3): true öğrenci hediye rozetini gördü (hak yoksa kredili açılmaz), false
   * hediye istenmiyor; verilmezse sunucu karar verir.
   */
  gift?: boolean | null;
  /**
   * Tam ekran görüşme (11 Aralık 2026, T-3). Verilmezse uygulamada ve 768 px'e kadar tam ekran, üstünde bugünkü çubuk.
   */
  fullscreen?: boolean;
};

const NARROW_QUERY = `(max-width: ${CALL_FULLSCREEN_MAX_WIDTH}px), (pointer: coarse) and (orientation: landscape) and (max-height: 540px)`;

function subscribeNarrow(listener: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => undefined;
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener?.("change", listener);
  return () => query.removeEventListener?.("change", listener);
}

/** Bu genişlikte tam ekran mı (sunucuda ve hidrasyonda false). */
function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(NARROW_QUERY).matches : false),
    () => false,
  );
}

export const STATUS_TEXT: Record<Exclude<RealtimeTutorStatus, "error">, string> = {
  idle: "Sesli derse hazır",
  connecting: "Eğitmene bağlanılıyor...",
  listening: "Eğitmen dinliyor",
  thinking: "Eğitmen düşünüyor...",
  speaking: "Eğitmen konuşuyor...",
  ended: "Sesli ders bitti",
};

export const MUTED_TEXT = "Mikrofonun kapalı";
export const PTT_IDLE_TEXT = "Konuşmak için basılı tut";
export { PTT_HOLD_LABEL } from "./push-to-talk";
export const PTT_HELD_TEXT = "Seni dinliyorum";
export const IDLE_CONTINUE_LABEL = "Devam et";
export const IMAGE_LIMIT_TEXT = `Bu görüşmede en çok ${REALTIME_IMAGE_MAX} fotoğraf gönderebilirsin.`;
export const IMAGE_FAILED_TEXT = "Görsel gönderilemedi. Daha küçük bir fotoğrafla yeniden dene.";
export const CREDIT_INVITE_TITLE = "Sesli ders için kredin yetmiyor";
export const CREDIT_INVITE_BODY = `Dakikası ${REALTIME_MINUTE_CREDITS} Kredi. Metin izninle saklanır.`;

const PAY_HREF = "/pay";

/** Üst bilgi şeridi: geçen süre, kalan süre, durum rozeti. Süre her saniye değişir: canlı bölge değil (ekran okuyucu durumu alttaki satırdan duyar). */
function SessionInfo({
  status,
  elapsed,
  remaining,
  muted,
  settings,
}: {
  status: SessionBadgeStatus;
  elapsed: number | null;
  remaining: string | null;
  muted: boolean;
  settings?: ReactNode;
}) {
  return (
    <div className="cx-rv-info" role="group" aria-label="Görüşme bilgisi" data-status={status}>
      <span className="cx-rv-info-time">
        <span className="sr-only">Geçen süre </span>
        {formatElapsed(elapsed ?? 0)}
      </span>
      {remaining ? <span className="cx-rv-info-left">{remaining}</span> : null}
      {VOICE_BETA ? <span className="cx-rv-info-beta">{VOICE_BETA_LABEL}</span> : null}
      <span className="cx-rv-info-badge" data-status={status}>
        <span className="cx-rv-info-dot" aria-hidden="true" />
        {muted && status === "listening" ? "Mikrofon kapalı" : SESSION_BADGE[status]}
      </span>
      {settings}
    </div>
  );
}

type OrbMode = "idle" | "connecting" | "listening" | "thinking" | "speaking";

function VoiceOrb({ mode, readLevels }: { mode: OrbMode; readLevels: () => { input: number; output: number } }) {
  const ref = useRef<HTMLDivElement>(null);
  const readRef = useRef(readLevels);
  readRef.current = readLevels;
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      node.style.setProperty("--lvl", "0");
      return;
    }
    let frame = 0;
    let smooth = 0;
    const loop = () => {
      const levels = readRef.current();
      const target = mode === "speaking" ? levels.output : mode === "listening" ? levels.input : 0;
      smooth += (target - smooth) * (target > smooth ? 0.35 : 0.12);
      node.style.setProperty("--lvl", smooth.toFixed(3));
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [mode]);
  return (
    <div ref={ref} className="cx-rv-orb" data-mode={mode} aria-hidden="true">
      <span className="cx-rv-orb-halo" />
      <span className="cx-rv-orb-core" />
    </div>
  );
}

const PROBLEM_ACTION: Record<RealtimeTutorProblem, "credits" | "retry"> = {
  credits: "credits",
  gift_unavailable: "credits",
  mic_denied: "retry",
  mic_missing: "retry",
  network: "retry",
  max_duration: "retry",
  failed: "retry",
};

export function RealtimeVoiceBar(props: RealtimeVoiceBarProps) {
  const { onEnded, onUpgrade, autoStart = true, dock = "inline" } = props;
  const showBoard = props.showBoard ?? !props.onBoardCard;
  const reportedRef = useRef(false);
  const lastResultRef = useRef<RealtimeEndResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Ses ayarları bu tarayıcıda (4 Aralık 2026); ses bir sonraki görüşmede, hız ve bas-konuş hemen geçerli.
  const [prefs, setPrefs] = useState<VoicePrefs>(() => readVoicePrefs());
  const [suggestion] = useState(() => {
    if (!props.confirmStart) return undefined;
    return props.contextSuggestion?.teacher ?? (props.sourceMode === "general" ? undefined
      : lessonRecommendation(props.sourceLabel, props.gradeLevel)?.teacher);
  });
  const choiceRequest = useRef(0);
  const [selection, setSelection] = useState<"pending" | "ready" | "failed">("pending");
  const [selectionNote, setSelectionNote] = useState<string | null>(null);
  const chosenVoice = props.lessonVoice ?? prefs.voice;
  const [sessionVoice, setSessionVoice] = useState<RealtimeVoiceId>(() => chosenVoice);
  const savePrefs = (next: VoicePrefs) => {
    setPrefs(next);
    writeVoicePrefs({ ...next, voice: readVoicePrefs().voice });
  };
  // Öğretmen karakteri (10 Aralık 2026): hesaptaki seçim tek kaynak; bu cihazdaki ses ayarı onun yansısı. Açılışta
  // hesaptan tazelenir; Ayarlar'dan ya da başka bir yerden değişince olayla gelir.
  useEffect(() => {
    if (props.lessonVoice) {
      setSelection("ready");
      return;
    }
    const onCharacter = (event: Event) => {
      const voice = teacherCharacter((event as CustomEvent<unknown>).detail).voice;
      setPrefs((current) => (current.voice === voice ? current : { ...current, voice }));
    };
    window.addEventListener(TEACHER_CHARACTER_EVENT, onCharacter);
    let active = true;
    const request = ++choiceRequest.current;
    void loadTeacherCharacter(suggestion).then((id) => {
      if (!active || request !== choiceRequest.current) return;
      if (id) setPrefs(current => ({ ...current, voice: teacherCharacter(id).voice }));
      setSelection(id ? "ready" : "failed");
    });
    return () => {
      active = false;
      window.removeEventListener(TEACHER_CHARACTER_EVENT, onCharacter);
    };
  }, [props.lessonVoice, suggestion]);

  const report = (result: RealtimeEndResult, finish = onEnded) => {
    if (reportedRef.current) return;
    reportedRef.current = true;
    finish(result);
  };

  // Tam ekran görüşmenin satırları (öğrencinin son sözleri, öğretmenin sözü); sohbetin akışına giden güncellemelerin aynısı.
  const [call, setCall] = useState<{ lines: CallLines; userIds: string[] }>({ lines: EMPTY_CALL_LINES, userIds: [] });
  // Hediye bittikten sonraki "Devam et" aynı sohbette sürer (kaydedilen konuşmanın kimliği).
  const [continuedConversation, setContinuedConversation] = useState<string | null>(null);
  const [maxPaidMinutes, setMaxPaidMinutes] = useState(2);
  const [paidContinuation, setPaidContinuation] = useState(false);
  const gift = paidContinuation ? false : (props.gift ?? null);

  const [pointedStep, setPointedStep] = useState<string | null>(null);
  const tutor = useRealtimeTutor({
    maxPaidMinutes: props.confirmStart && !props.lessonVoice ? maxPaidMinutes : undefined,
    pointedStep,
    onDeckRequest: props.onDeckRequest,
    conversationId: continuedConversation ?? props.conversationId ?? null,
    prepId: props.prepId ?? null,
    documentId: props.documentId,
    sourceMode: props.sourceMode,
    endpoint: props.endpoint,
    deps: props.deps,
    onSpeechCheck: check => {
      setSpeechReview(check);
      setExpanded(false);
      setTyping(false);
    },
    onTranscript: (turn) => {
      if (turn.final && turn.role === "user" && turn.text.trim()) {
        setSpeechReview(null);
        if (!turn.uncertain) setPointedStep(null);
      }
      setCall(current => applyCallUpdate(current.lines, turn, current.userIds, pointedStep));
      props.onTranscript(turn);
    },
    onBoardCard: (card) => {
      setCall((current) => ({ ...current, lines: receiveBoardCard(current.lines, card) }));
      props.onBoardCard?.(card);
    },
    voice: chosenVoice,
    onVoiceChanged: props.confirmStart && !props.lessonVoice ? (voice) => {
      // Sunucu, yeni tercihi oturum açmadan bildirdi. Hesaba geri yazma.
      setPrefs((current) => ({ ...current, voice }));
      setSelection("ready");
      setSelectionNote("Öğretmen seçimin değişti. Sesi kontrol edip tekrar başla. Kredi düşmedi.");
    } : undefined,
    onSessionVoice: (voice) => {
      setSessionVoice(voice);
      props.onSessionTeacher?.(teacherCharacterByVoice(voice).id);
    },
    speed: prefs.speed,
    pushToTalk: prefs.pushToTalk,
    gift,
    onEnded: (result) => {
      lastResultRef.current = result;
      if (result.reason === "gift") markVoiceGiftUsed();
      // Normal bitiş (öğrenci, yeni oturum, uzun sessizlik): çubuğun işi bitti. Hata, kredi daveti ve hediye bitişi:
      // öğrenci pencereyi kapatınca.
      if (result.reason === "user" || result.reason === "replaced" || result.reason === "idle") report(result);
    },
  });

  // Only adapt an unconfigured default. A stored normal speed is also a choice.
  // Keep this override local to the call and release it when the exercise ends.
  const automaticSpeed = useRef<number | null>(1);
  const slowPractice = useMemo(() => {
    if (process.env.NEXT_PUBLIC_BILGE_LABS !== "on") return false;
    const practice = languagePractice(call.lines.recent ?? []);
    return practice?.active && practice.level === "A1";
  }, [call.lines.recent]);
  const { speed, setSpeed } = tutor;
  useEffect(() => {
    const target = slowPractice ? 0.9 : 1;
    if (automaticSpeed.current === null || target === automaticSpeed.current) return;
    if (speed !== automaticSpeed.current) {
      automaticSpeed.current = null;
      return;
    }
    if (slowPractice) {
      try {
        if (window.localStorage.getItem(VOICE_PREFS_KEY) !== null) return;
      } catch { return; }
    }
    automaticSpeed.current = target;
    setSpeed(target);
  }, [slowPractice, speed, setSpeed]);
  const selectSpeed = (value: number) => {
    automaticSpeed.current = null;
    setSpeed(value);
  };

  const nativeApp = useNativeApp();
  const narrow = useNarrowScreen();
  const fullscreenCapable = props.fullscreen ?? (nativeApp || narrow);
  const [expanded, setExpanded] = useState(true);
  const [closedBoard, setClosedBoard] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [speechReview, setSpeechReview] = useState<import("@/lib/learning/speech-confirmation").SpeechCheck | null>(null);
  const [typed, setTyped] = useState("");
  const typeRef = useRef<HTMLInputElement>(null);

  // Kurulunca bağlanır. Geliştirme modunda React bileşeni kurup söküp yeniden kurar: söküm oturumu kapatır (kancanın
  // temizliği), yeniden kurulum yeniden başlatır; yarıda kalan ilk başlatma kendi sırasını bilip çekilir.
  useEffect(() => {
    if (!autoStart || props.confirmStart) return;
    void tutor.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, props.confirmStart]);

  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const live =
    !tutor.reconnecting && (tutor.status === "listening" || tutor.status === "thinking" || tutor.status === "speaking");
  const imagesDone = tutor.imagesLeft <= 0;

  const onPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const result = await tutor.sendImage(file);
    setNotice(result === "sent" ? null : result === "limit" ? IMAGE_LIMIT_TEXT : IMAGE_FAILED_TEXT);
  };

  const pickImage = (input: HTMLInputElement | null) => {
    if (imagesDone) {
      setNotice(IMAGE_LIMIT_TEXT);
      return;
    }
    input?.click();
  };

  const settings = props.lessonVoice ? null : (
    <RealtimeVoiceSettings
      gradeLevel={props.gradeLevel}
      contextSuggestion={props.contextSuggestion}
      lessonTitle={props.sourceMode === "general" ? null : props.sourceLabel}
      voice={prefs.voice}
      sessionVoice={tutor.status === "idle" ? prefs.voice : sessionVoice}
      speed={tutor.speed}
      pushToTalk={tutor.pushToTalk}
      onVoice={(voice) => {
        setSelectionNote(null);
        savePrefs({ ...prefs, voice });
        setSelection("pending");
        const request = ++choiceRequest.current;
        const teacher = teacherCharacterByVoice(voice).id;
        void saveTeacherCharacter(teacher).then((ok) => {
          if (request !== choiceRequest.current) return;
          if (ok) props.onTeacherSaved?.(teacher);
          setSelection(ok ? "ready" : "failed");
        });
      }}
      onSpeed={(speed) => {
        selectSpeed(speed);
        savePrefs({ ...prefs, speed });
      }}
      onPushToTalk={(on) => {
        tutor.setPushToTalk(on);
        savePrefs({ ...prefs, pushToTalk: on });
      }}
    />
  );

  const close = () => {
    report(
      lastResultRef.current ?? {
        conversationId: props.conversationId ?? null,
        seconds: 0,
        reason: tutor.problem ?? "closed",
      },
    );
  };

  const write = props.onContinueWriting ? () => report(lastResultRef.current ?? {
    conversationId: continuedConversation ?? props.conversationId ?? null,
    seconds: 0,
    reason: tutor.problem ?? "closed",
  }, props.onContinueWriting) : undefined;

  const restart = (startOptions?: { gift?: boolean | null; conversationId?: string }) => {
    setSpeechReview(null);
    reportedRef.current = false;
    lastResultRef.current = null;
    setNotice(null);
    setSelectionNote(null);
    setTyping(false);
    setExpanded(true);
    setClosedBoard(null);
    setPointedStep(null);
    setCall({ lines: EMPTY_CALL_LINES, userIds: [] });
    // Yeni görüşme: seçilen ses artık bu görüşmenin sesi.
    setSessionVoice(chosenVoice);
    void tutor.start(startOptions);
  };

  /** Hediye bitti: kredili devam (öğrenci onayladı); aynı sohbette sürer. */
  const continuePaid = () => {
    const savedId = lastResultRef.current?.conversationId ?? null;
    if (savedId) setContinuedConversation(savedId);
    setPaidContinuation(true);
    restart({ gift: false, conversationId: savedId ?? undefined });
  };

  const sendTyped = () => {
    const text = typed.trim();
    if (!text) return;
    if (tutor.sendText(text)) {
      setTyped("");
      setTyping(false);
      if (fullscreenCapable) setExpanded(true);
    }
  };

  const openTyping = () => {
    // iOS klavyeyi yalnızca "Yazı" dokunuşunun içinde odaklanınca açar.
    flushSync(() => {
      setExpanded(false);
      setTyping(true);
    });
    typeRef.current?.focus();
  };

  const upgrade = () => {
    onUpgrade?.();
    close();
  };

  const orbMode: OrbMode =
    tutor.status === "error" || tutor.status === "ended" || (tutor.status === "listening" && tutor.pushToTalk && !tutor.talkHeld)
      ? "idle" : tutor.reconnecting ? "connecting" : tutor.status;
  const statusText =
    tutor.status === "error"
      ? (tutor.message ?? "")
      : tutor.status === "ended" && tutor.message
        ? tutor.message
        : tutor.reconnecting
          ? REALTIME_RECONNECTING_TEXT
          : tutor.researching && tutor.status === "thinking"
            ? VOICE_RESEARCHING_TEXT
            : tutor.pushToTalk && tutor.status === "listening"
              ? tutor.talkHeld
                ? tutor.hearingPreview?.trim() || PTT_HELD_TEXT
                : PTT_IDLE_TEXT
              : tutor.muted && tutor.status === "listening"
                ? MUTED_TEXT
                : STATUS_TEXT[tutor.status];

  // Hediye hakkı yoksa (gift_unavailable) kendi penceresi çizilir; çubuğun hata satırı ve düğmeleri çizilmez.
  const problem = tutor.status === "error" && tutor.problem !== "gift_unavailable" ? tutor.problem : null;
  const showSettings = nativeApp && problem === "mic_denied" && tutor.message !== MIC_POLICY_MESSAGE &&
    nativePluginHasMethod("openAppSettings", CORTEX_DEVICE_PLUGIN, false);
  const openSettings = async () => {
    try {
      const device = await cortexDevice();
      if (!device?.openAppSettings) throw new Error("unavailable");
      await device.openAppSettings();
    } catch {
      setNotice("Ayarlar açılamadı. Yukarıdaki adımları kullanabilirsin.");
    }
  };
  const action = problem ? PROBLEM_ACTION[problem] : null;

  // Kalan süre: bağlanmadan cüzdanın toplamı, bağlandıktan sonra sunucunun her dakika bildirdiği bakiye.
  const wallet = useSyncExternalStore(subscribeCredits, getCreditState, getCreditState).summary;
  const unlimited = tutor.access === "founder" || wallet?.unlimited === true;
  const timeLeft = remainingTalk({
    unlimited,
    credits: tutor.paidMinutes > 0 ? tutor.credits : (tutor.credits ?? wallet?.totalCredits ?? null),
    paidMinutes: tutor.paidMinutes,
    elapsedSeconds: tutor.elapsed,
    minuteSeconds: tutor.minuteSeconds,
    maxPaidMinutes: props.confirmStart && !props.lessonVoice && tutor.activeBilling ? maxPaidMinutes : undefined,
  });
  const remaining = remainingTalkLabel(timeLeft);
  const infoStatus: SessionBadgeStatus | null = tutor.reconnecting
    ? "reconnecting"
    : tutor.researching && tutor.status === "thinking"
      ? "researching"
      : tutor.status === "connecting" || live
        ? (tutor.status as SessionBadgeStatus)
        : null;
  const info = infoStatus ? (
    <SessionInfo
      status={infoStatus}
      elapsed={live || tutor.reconnecting ? tutor.elapsed : null}
      remaining={tutor.activeBilling && tutor.billingPaused && !unlimited ? "Kredi durdu" : remaining}
      muted={tutor.pushToTalk ? !tutor.talkHeld : tutor.muted}
      settings={settings}
    />
  ) : null;

  // Hediye bitti ya da hak yok: kredili devam penceresi (kredisi yetiyorsa "Devam et", yetmiyorsa "Kredi al").
  const giftEnded = tutor.status === "ended" && tutor.endReason === "gift";
  const giftUnavailable = tutor.status === "error" && tutor.problem === "gift_unavailable";
  const balanceForNext = tutor.credits ?? wallet?.totalCredits ?? null;
  const canContinue = unlimited || (balanceForNext !== null && balanceForNext >= REALTIME_MINUTE_CREDITS);
  const budgetReached = tutor.budgetReached === true;
  const giftPanel =
    giftEnded || giftUnavailable || budgetReached ? (
      <div className="cx-call-sheet" role="dialog" aria-modal="true" aria-label={budgetReached ? "Kredi sınırı" : VOICE_GIFT_END_COPY.title} data-gift-end="">
        <p className="cx-call-sheet-title">{giftEnded ? VOICE_GIFT_END_COPY.title : (tutor.message ?? "")}</p>
        <p className="cx-call-sheet-body">{budgetReached ? `Devam edersen en fazla ${maxPaidMinutes * REALTIME_MINUTE_CREDITS} kredi daha kullanılır.` : giftEnded ? VOICE_GIFT_END_COPY.body : CREDIT_INVITE_BODY}</p>
        {canContinue ? (
          <button type="button" className="cx-call-sheet-primary" onClick={continuePaid}>
            {budgetReached ? "Derse devam et" : VOICE_GIFT_END_COPY.continueLabel(REALTIME_MINUTE_CREDITS)}
          </button>
        ) : onUpgrade ? (
          <button type="button" className="cx-call-sheet-primary" onClick={upgrade}>
            Kredi al
          </button>
        ) : (
          <Link href={PAY_HREF} className="cx-call-sheet-primary" onClick={close}>
            Kredi al
          </Link>
        )}
        <button type="button" className="cx-call-sheet-secondary" onClick={close}>
          {VOICE_GIFT_END_COPY.closeLabel}
        </button>
      </div>
    ) : null;

  const callNotice = [
    tutor.reconnecting ? REALTIME_RECONNECTING_TEXT : null,
    tutor.giftEnding ? VOICE_GIFT_ENDING_NOTICE : tutor.lowCredit ? LOW_CREDIT_WARNING : null,
    tutor.idleWarning ? REALTIME_IDLE_WARNING : null,
  ].filter(Boolean).join(" ") || notice || tutor.notice;
  const remainingMinutes = timeLeft.kind === "minutes" ? timeLeft.minutes : null;
  const clockLine = callClockLine({ elapsed: tutor.elapsed, unlimited, remainingMinutes, giftSeconds: tutor.giftSeconds });
  const callActive =
    tutor.status === "connecting" || tutor.status === "listening" || tutor.status === "thinking" || tutor.status === "speaking";
  // Preflight is independent of viewport. Resizing may never start playback or recording.
  if (props.confirmStart && tutor.status === "idle") {
    return (
      <RealtimeCallScreen
        tutor={tutor}
        characterName={teacherCharacterByVoice(chosenVoice).name}
        sourceLabel={props.sourceLabel}
        teacherFace={props.teacherFace}
        clockLine=""
        notice={null}
        idleWarning={false}
        previousMessages={props.previousMessages}
        lines={EMPTY_CALL_LINES}
        card={null}
        settings={settings}
        onMinimize={close}
        onEnd={close}
        onType={write ?? close}
        onPhoto={() => pickImage(fileRef.current)}
        preview={{
          cost: gift ? VOICE_GIFT_BADGE : unlimited ? "Sınırsız" : REALTIME_MINUTE_CREDITS + " kredi / dk",
          detail: props.lessonVoice ? "Yerel prova. Mikrofon yalnız onayınla açılır." :
            (gift ? "Bittiğinde sana sorulur." : unlimited ? "Kredi düşmez." : "İlk yanıt hazır olunca ücret başlar. Düşünürken ve beklerken süre işlemez.") +
            (props.onDeckRequest && !unlimited ? ` İstediğin her kart seti ayrıca ${CREDIT_COSTS.flashcards} Kredi.` : ""),
          budget: gift || unlimited || props.lessonVoice ? undefined : {
            minutes: maxPaidMinutes, credits: REALTIME_MINUTE_CREDITS, onChange: setMaxPaidMinutes,
          },
          selection,
          selectionNote,
          onStart: () => restart({ gift }),
        }}
      />
    );
  }
  const showCall = fullscreenCapable && expanded && (callActive || giftEnded || giftUnavailable || budgetReached);
  const callScreen = showCall ? (
    <RealtimeCallScreen
      prepId={props.prepId} lessonAttemptId={props.lessonAttemptId}
      tutor={{...tutor, setSpeed:selectSpeed}}
      characterName={teacherCharacterByVoice(sessionVoice).name}
      sourceLabel={props.sourceLabel}
      teacherFace={props.teacherFace}
      clockLine={tutor.activeBilling && tutor.billingPaused && !unlimited ? formatElapsed(tutor.elapsed) + " · Kredi durdu" : clockLine}
      notice={callNotice}
      idleWarning={live && tutor.idleWarning}
      lines={call.lines}
      pointedStep={pointedStep}
      onPoint={setPointedStep}
      card={call.lines.currentCard ?? null}
      previousMessages={props.previousMessages}
      boardPreference={{ closed: closedBoard, setClosed: setClosedBoard }}
      deckPanel={props.deckPanel}
      deckShortcut={props.deckShortcut}
      settings={settings}
      onMinimize={() => setExpanded(false)}
      onType={openTyping}
      onPhoto={() => pickImage(fileRef.current)}
      onEnd={tutor.stop}
      overlay={giftPanel ? <div className="cx-call-overlay">{giftPanel}</div> : null}
    />
  ) : null;

  return (
    <section
      {...(problem === "mic_denied" || problem === "mic_missing" ? studioScreen(10) : {})}
      className={["cx-rv", props.className].filter(Boolean).join(" ")}
      data-dock={dock}
      data-status={tutor.status}
      aria-label="Canlı sesli ders"
    >
      {callScreen}
      {!showCall && (problem === "mic_denied" || problem === "mic_missing") && (
        <div className="cx-mic-denied-title">
          <span className="v2-gem v2-gem-15" aria-hidden />
          <strong>Mikrofon açılamadı.</strong>
        </div>
      )}
      {!showCall ? (props.deckShortcut ?? props.deckPanel) : null}
      {info && props.infoTarget ? createPortal(info, props.infoTarget) : info}
      {showBoard && tutor.cards.length ? (
        <div className="cx-rv-board" aria-label="Tahta">
          {tutor.cards.map((card) => (
            <RealtimeBoardCard key={card.id} card={card} />
          ))}
        </div>
      ) : null}

      <div className="cx-rv-panel">
        {giftPanel && !showCall ? giftPanel : null}
        {speechReview && live && !typing ? (
          <>
            <p className="cx-rv-notice" role="status">Bunu mu söyledin?</p>
            <form className="cx-rv-type" onSubmit={event => {
              event.preventDefault();
              const part = speechReview.fragment.trim();
              if (part && tutor.sendText(speechReview.before + part + speechReview.after)) setSpeechReview(null);
            }}>
              <input className="cx-rv-type-input" aria-label="Duyduğum kısmı düzelt" value={speechReview.fragment}
                onChange={event => setSpeechReview({ ...speechReview, fragment: event.target.value })}
                onFocus={event => event.target.select()} maxLength={1200} enterKeyHint="send" />
              <button type="submit" className="cx-rv-icon cx-glass" aria-label="Onayla" disabled={!speechReview.fragment.trim()}>
                <SendHorizontal aria-hidden="true" />
              </button>
            </form>
          </>
        ) : null}
        {typing && live ? (
          <form
            className="cx-rv-type"
            onSubmit={(event) => {
              event.preventDefault();
              sendTyped();
            }}
          >
            <input
              ref={typeRef}
              className="cx-rv-type-input"
              value={typed}
              placeholder={CALL_COPY.typePlaceholder}
              aria-label={CALL_COPY.typeLabel}
              enterKeyHint="send"
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setTyping(false);
                }
              }}
            />
            <button type="submit" className="cx-rv-icon cx-glass" aria-label={CALL_COPY.typeSend} disabled={!typed.trim()}>
              <SendHorizontal aria-hidden="true" />
            </button>
          </form>
        ) : null}
        {giftPanel ? null : problem === "credits" ? (
          <div className="cx-rv-invite" role="status">
            <p className="cx-rv-invite-title">{CREDIT_INVITE_TITLE}</p>
            {tutor.message ? <p className="cx-rv-invite-body">{tutor.message}</p> : null}
            <p className="cx-rv-invite-body">{CREDIT_INVITE_BODY}</p>
          </div>
        ) : (
          <div className="cx-rv-status" aria-live="polite">
            <span className="cx-rv-status-dot" aria-hidden="true" />
            <span className="cx-rv-status-text">{tutor.answerPreview || statusText}</span>
          </div>
        )}
        {problem === "network" || problem === "failed" ? (
          <OfflineReview text={call.lines.recent?.findLast(line => line.role === "assistant" && line.final && line.text.trim())?.text} />
        ) : null}
        {showSettings ? (
          <button type="button" className="cx-rv-cta" onClick={openSettings}>
            Uygulama ayarlarını aç
          </button>
        ) : null}
        {write && (problem === "mic_missing" || problem === "mic_denied" || problem === "network" || problem === "failed") ? (
          <button type="button" className="cx-rv-cta cx-brand" onClick={write}>
            Yazıyla devam et
          </button>
        ) : null}
        {notice || tutor.notice ? (
          <p className="cx-rv-notice" role="alert">
            {notice ?? tutor.notice}
          </p>
        ) : null}
        {live && tutor.lowCredit ? (
          <p className="cx-rv-notice" role="status" data-low-credit="">
            {LOW_CREDIT_WARNING}
          </p>
        ) : null}
        {live && tutor.idleWarning ? (
          <div className="cx-rv-idle" role="alert" data-idle-warning="">
            <p className="cx-rv-idle-text">{REALTIME_IDLE_WARNING}</p>
            <button type="button" className="cx-rv-cta cx-brand" onClick={tutor.keepAlive}>
              {IDLE_CONTINUE_LABEL}
            </button>
          </div>
        ) : null}

        {!showCall && tutor.pushToTalk && !problem && tutor.status !== "ended" && tutor.status !== "idle" ? (
          <PushToTalk tutor={tutor} disabled={!live} compact />
        ) : null}

        <div className="cx-rv-row">
          <VoiceOrb mode={orbMode} readLevels={tutor.readLevels} />

          {problem ? (
            <div className="cx-rv-actions">
              {action === "credits" ? (
                onUpgrade ? (
                  <button type="button" className="cx-rv-cta cx-brand" onClick={upgrade}>
                    Kredi al
                  </button>
                ) : (
                  <Link href={PAY_HREF} className="cx-rv-cta cx-brand" onClick={close}>
                    Kredi al
                  </Link>
                )
              ) : (
                <button type="button" className="cx-rv-cta cx-glass" onClick={() => restart()}>
                  <RotateCcw aria-hidden="true" />
                  Yeniden dene
                </button>
              )}
              <button type="button" className="cx-rv-icon cx-weak" aria-label="Kapat" onClick={close}>
                <X aria-hidden="true" />
              </button>
            </div>
          ) : giftPanel ? null : tutor.status === "ended" || tutor.status === "idle" || tutor.status === "error" ? (
            <div className="cx-rv-actions">
              <button type="button" className="cx-rv-cta cx-glass" onClick={() => restart()}>
                <Mic aria-hidden="true" />
                {tutor.status === "idle" ? "Konuşmaya başla" : "Yeniden konuş"}
              </button>
            </div>
          ) : (
            <>
              <div className="cx-rv-tools">
                <button
                  type="button"
                  className="cx-rv-icon cx-glass"
                  aria-label={`Görsel ekle (kalan ${tutor.imagesLeft})`}
                  aria-disabled={imagesDone || undefined}
                  disabled={!live}
                  onClick={() => pickImage(fileRef.current)}
                >
                  <Plus aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="cx-rv-icon cx-glass"
                  aria-label={`Fotoğraf çek (kalan ${tutor.imagesLeft})`}
                  aria-disabled={imagesDone || undefined}
                  disabled={!live}
                  onClick={() => pickImage(cameraRef.current)}
                >
                  <Camera aria-hidden="true" />
                </button>
                {tutor.pushToTalk ? null : (
                  <button
                    type="button"
                    className="cx-rv-icon cx-glass"
                    aria-label={tutor.muted ? "Mikrofonu aç" : "Mikrofonu kapat"}
                    aria-pressed={tutor.muted}
                    data-muted={tutor.muted ? "true" : undefined}
                    disabled={!live}
                    onClick={tutor.toggleMute}
                  >
                    {tutor.muted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
                  </button>
                )}
              </div>
              {fullscreenCapable ? (
                <button
                  type="button"
                  className="cx-rv-icon cx-glass"
                  aria-label={CALL_COPY.restore}
                  onClick={() => {
                    setTyping(false);
                    setExpanded(true);
                  }}
                >
                  <Maximize2 aria-hidden="true" />
                </button>
              ) : null}
              <button type="button" className="cx-rv-stop" aria-label="Dersi bitir" onClick={tutor.stop}>
                <Square aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPick} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onPick} />
    </section>
  );
}
