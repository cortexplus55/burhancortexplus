"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Camera, Mic, MicOff, Plus, RotateCcw, Square, X } from "lucide-react";
import { RealtimeBoardCard } from "@/components/chat/realtime/realtime-board-card";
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
} from "@/lib/tutor/realtime/config";
import type { TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";
import { readVoicePrefs, writeVoicePrefs, type VoicePrefs } from "@/lib/tutor/realtime/voice-prefs";
import { loadTeacherCharacter, saveTeacherCharacter, TEACHER_CHARACTER_EVENT } from "@/lib/teacher/character-client";
import { teacherCharacter, teacherCharacterByVoice } from "@/lib/teacher/characters";
import {
  SESSION_BADGE,
  formatElapsed,
  remainingTalk,
  remainingTalkLabel,
  type SessionBadgeStatus,
} from "@/lib/tutor/realtime/session-info";
import {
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
  conversationId?: string | null;
  prepId?: string | null;
  onTranscript: (turn: TranscriptUpdate) => void;
  onEnded: (result: RealtimeEndResult) => void;
  onUpgrade?: () => void;
  onBoardCard?: (card: BoardCard) => void;
  showBoard?: boolean;
  /** Takılınca hemen bağlanır (varsayılan). */
  autoStart?: boolean;
  /** "bottom": ekranın altına yapışık (telefonda yazma alanının yerinde); varsayılan akışın içinde. */
  dock?: "inline" | "bottom";
  endpoint?: string;
  deps?: Partial<RealtimeClientDeps>;
  className?: string;
  /** Üst bilgi şeridinin çizileceği yuva (sohbet ekranının üstü); verilmezse çubuğun içinde. */
  infoTarget?: HTMLElement | null;
};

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
export const PTT_HOLD_LABEL = "Basılı tut ve konuş";
export const PTT_HELD_TEXT = "Dinliyor, bırakınca cevaplayacak";
export const IDLE_CONTINUE_LABEL = "Devam et";
export const IMAGE_LIMIT_TEXT = `Bu görüşmede en çok ${REALTIME_IMAGE_MAX} fotoğraf gönderebilirsin.`;
export const IMAGE_FAILED_TEXT = "Görsel gönderilemedi. Daha küçük bir fotoğrafla yeniden dene.";
export const CREDIT_INVITE_TITLE = "Sesli ders için kredin yetmiyor";
export const CREDIT_INVITE_BODY = `Dakikası ${REALTIME_MINUTE_CREDITS} Kredi; söylediklerin sohbetine kaydedilir.`;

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
  const [sessionVoice, setSessionVoice] = useState<RealtimeVoiceId>(() => prefs.voice);
  const savePrefs = (next: VoicePrefs) => {
    setPrefs(next);
    writeVoicePrefs(next);
  };
  // Öğretmen karakteri (10 Aralık 2026): hesaptaki seçim tek kaynak; bu cihazdaki ses ayarı onun yansısı. Açılışta
  // hesaptan tazelenir; Ayarlar'dan ya da başka bir yerden değişince olayla gelir.
  useEffect(() => {
    const onCharacter = (event: Event) => {
      const voice = teacherCharacter((event as CustomEvent<unknown>).detail).voice;
      setPrefs((current) => (current.voice === voice ? current : { ...current, voice }));
    };
    window.addEventListener(TEACHER_CHARACTER_EVENT, onCharacter);
    void loadTeacherCharacter();
    return () => window.removeEventListener(TEACHER_CHARACTER_EVENT, onCharacter);
  }, []);

  const report = (result: RealtimeEndResult) => {
    if (reportedRef.current) return;
    reportedRef.current = true;
    onEnded(result);
  };

  const tutor = useRealtimeTutor({
    conversationId: props.conversationId ?? null,
    prepId: props.prepId ?? null,
    endpoint: props.endpoint,
    deps: props.deps,
    onTranscript: props.onTranscript,
    onBoardCard: props.onBoardCard,
    voice: prefs.voice,
    speed: prefs.speed,
    pushToTalk: prefs.pushToTalk,
    onEnded: (result) => {
      lastResultRef.current = result;
      // Normal bitiş (öğrenci, yeni oturum, uzun sessizlik): çubuğun işi bitti. Hata ya da davet: öğrenci paneli kapatınca.
      if (result.reason === "user" || result.reason === "replaced" || result.reason === "idle") report(result);
    },
  });

  // Kurulunca bağlanır. Geliştirme modunda React bileşeni kurup söküp yeniden kurar: söküm oturumu kapatır (kancanın
  // temizliği), yeniden kurulum yeniden başlatır; yarıda kalan ilk başlatma kendi sırasını bilip çekilir.
  useEffect(() => {
    if (!autoStart) return;
    void tutor.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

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

  const settings = (
    <RealtimeVoiceSettings
      voice={prefs.voice}
      sessionVoice={sessionVoice}
      speed={tutor.speed}
      pushToTalk={tutor.pushToTalk}
      onVoice={(voice) => {
        savePrefs({ ...prefs, voice });
        void saveTeacherCharacter(teacherCharacterByVoice(voice).id);
      }}
      onSpeed={(speed) => {
        tutor.setSpeed(speed);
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

  const restart = () => {
    reportedRef.current = false;
    lastResultRef.current = null;
    setNotice(null);
    // Yeni görüşme: seçilen ses artık bu görüşmenin sesi.
    setSessionVoice(prefs.voice);
    void tutor.start();
  };

  const upgrade = () => {
    onUpgrade?.();
    close();
  };

  const orbMode: OrbMode =
    tutor.status === "error" || tutor.status === "ended" ? "idle" : tutor.reconnecting ? "connecting" : tutor.status;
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
                ? PTT_HELD_TEXT
                : PTT_IDLE_TEXT
              : tutor.muted && tutor.status === "listening"
                ? MUTED_TEXT
                : STATUS_TEXT[tutor.status];

  const problem = tutor.status === "error" ? tutor.problem : null;
  const action = problem ? PROBLEM_ACTION[problem] : null;

  // Kalan süre: bağlanmadan cüzdanın toplamı, bağlandıktan sonra sunucunun her dakika bildirdiği bakiye.
  const wallet = useSyncExternalStore(subscribeCredits, getCreditState, getCreditState).summary;
  const unlimited = tutor.access === "founder" || wallet?.unlimited === true;
  const remaining = remainingTalkLabel(
    remainingTalk({
      unlimited,
      credits: tutor.paidMinutes > 0 ? tutor.credits : (tutor.credits ?? wallet?.totalCredits ?? null),
      paidMinutes: tutor.paidMinutes,
      elapsedSeconds: tutor.elapsed,
      minuteSeconds: tutor.minuteSeconds,
    }),
  );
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
      remaining={remaining}
      muted={tutor.muted && !tutor.pushToTalk}
      settings={settings}
    />
  ) : null;

  return (
    <section
      className={["cx-rv", props.className].filter(Boolean).join(" ")}
      data-dock={dock}
      data-status={tutor.status}
      aria-label="Canlı sesli ders"
    >
      {info && props.infoTarget ? createPortal(info, props.infoTarget) : info}
      {showBoard && tutor.cards.length ? (
        <div className="cx-rv-board" aria-label="Tahta">
          {tutor.cards.map((card) => (
            <RealtimeBoardCard key={card.id} card={card} />
          ))}
        </div>
      ) : null}

      <div className="cx-rv-panel">
        {problem === "credits" ? (
          <div className="cx-rv-invite" role="status">
            <p className="cx-rv-invite-title">{CREDIT_INVITE_TITLE}</p>
            {tutor.message ? <p className="cx-rv-invite-body">{tutor.message}</p> : null}
            <p className="cx-rv-invite-body">{CREDIT_INVITE_BODY}</p>
          </div>
        ) : (
          <div className="cx-rv-status" aria-live="polite">
            <span className="cx-rv-status-dot" aria-hidden="true" />
            <span className="cx-rv-status-text">{statusText}</span>
          </div>
        )}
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

        {/* Bas-Konuş (4 Aralık 2026): kendi tam genişlik satırında, büyük basılı tutma hedefi (telefonda da tek satır). */}
        {tutor.pushToTalk && !problem && tutor.status !== "ended" && tutor.status !== "idle" ? (
          <button
            type="button"
            className="cx-rv-ptt"
            data-held={tutor.talkHeld ? "true" : undefined}
            aria-pressed={tutor.talkHeld}
            disabled={!live}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              tutor.holdToTalk();
            }}
            onPointerUp={tutor.releaseTalk}
            onPointerCancel={tutor.releaseTalk}
            onLostPointerCapture={tutor.releaseTalk}
            onKeyDown={(event) => {
              if ((event.key === " " || event.key === "Enter") && !event.repeat) {
                event.preventDefault();
                tutor.holdToTalk();
              }
            }}
            onKeyUp={(event) => {
              if (event.key === " " || event.key === "Enter") {
                event.preventDefault();
                tutor.releaseTalk();
              }
            }}
            onBlur={tutor.releaseTalk}
            onContextMenu={(event) => event.preventDefault()}
          >
            <Mic aria-hidden="true" />
            {PTT_HOLD_LABEL}
          </button>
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
                <button type="button" className="cx-rv-cta cx-glass" onClick={restart}>
                  <RotateCcw aria-hidden="true" />
                  Yeniden dene
                </button>
              )}
              <button type="button" className="cx-rv-icon cx-weak" aria-label="Kapat" onClick={close}>
                <X aria-hidden="true" />
              </button>
            </div>
          ) : tutor.status === "ended" || tutor.status === "idle" ? (
            <div className="cx-rv-actions">
              <button type="button" className="cx-rv-cta cx-glass" onClick={restart}>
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
