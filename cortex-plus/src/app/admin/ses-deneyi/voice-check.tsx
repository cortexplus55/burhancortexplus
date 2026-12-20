"use client";

import { useEffect, useRef, useState } from "react";
import { RealtimeCallScreen } from "@/components/chat/realtime/realtime-call-screen";
import { teacherCharacter, teacherCharacterByVoice } from "@/lib/teacher/characters";
import { applyCallUpdate, EMPTY_CALL_LINES } from "@/lib/tutor/realtime/call-screen";
import { lessonBoard } from "@/lib/tutor/realtime/live-board";
import { useRealtimeTutor } from "@/lib/tutor/realtime/use-realtime-tutor";
import type { ClientTiming } from "@/lib/tutor/realtime/voice-conversation";

const QUESTION = "Dört eşit parçanın ikisi neden yarım eder?";
const BILGE = teacherCharacter("bilge");

async function prepareQuestion(signal: AbortSignal) {
  const response = await fetch("/api/tutor/tts", {
    method: "POST", signal, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: QUESTION }),
  });
  if (!response.ok) throw new Error("tts");
  const { parts } = await response.json() as { parts: { url: string }[] };
  if (parts.length !== 1 || !parts[0]?.url) throw new Error("parts");
  const url = new URL(parts[0].url);
  if (url.origin !== new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin) throw new Error("origin");
  const audio = await fetch(url, { signal, credentials: "omit", redirect: "error" });
  if (!audio.ok) throw new Error("audio");
  const clip = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await audio.arrayBuffer());
  if (clip.duration < 0.5 || clip.duration > 12) throw new Error("duration");
  return clip;
}

export function VoiceCheck() {
  const [clip, setClip] = useState<AudioBuffer | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);

  const prepare = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    setBusy(true);
    setMessage("Soru seslendiriliyor…");
    try {
      const audio = await prepareQuestion(controller.signal);
      controller.signal.throwIfAborted();
      setClip(audio);
      setMessage("");
    } catch {
      setMessage("Soru sesi hazırlanamadı. Görüşme açılmadı.");
    } finally {
      clearTimeout(timeout);
      request.current = null;
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-3 text-sm">
      <p>“{QUESTION}”</p>
      <p role="status">{message}</p>
      {clip ? <Trial clip={clip} /> : (
        <button type="button" className="adm-btn adm-btn--primary min-h-11" disabled={busy} onClick={prepare}>
          Soru sesini hazırla
        </button>
      )}
    </div>
  );
}

function Trial({ clip }: { clip: AudioBuffer }) {
  const sound = useRef<AudioContext | null>(null);
  const destination = useRef<MediaStreamAudioDestinationNode | null>(null);
  const sent = useRef(false);
  const [voice, setVoice] = useState<string | null>(null);
  const [call, setCall] = useState({ lines: EMPTY_CALL_LINES, userIds: [] as string[] });
  const [timing, setTiming] = useState<ClientTiming | null>(null);
  const [detail, setDetail] = useState("");
  const [expanded, setExpanded] = useState(true);
  const tutor = useRealtimeTutor({
    voice: BILGE.voice, gift: false, pushToTalk: false,
    onSessionVoice: setVoice,
    onBoardCard: (card) => setCall((old) => ({ ...old, lines: { ...old.lines, currentCard: card } })),
    onTranscript: (turn) => setCall((old) => applyCallUpdate(old.lines, turn, old.userIds)),
    onTiming: (value) => { if (value.kind === "speech") setTiming({ ...value }); },
    deps: {
      // Yalnız giriş kaynağı farklı. Tarayıcıdaki algılama, ses aktarımı ve oynatma gerçek dersle aynı.
      getUserMedia: async () => {
        const context = new AudioContext();
        sound.current = context;
        const node = context.createMediaStreamDestination();
        destination.current = node;
        // Açılışta sessiz kareler de gelmeli. Selam bitene dek soru bu yola bağlanmaz.
        const silence = context.createConstantSource();
        silence.offset.value = 0;
        silence.connect(node);
        silence.start();
        await context.resume();
        return node.stream;
      },
    },
  });
  const live = tutor.status !== "idle" && tutor.status !== "error" && tutor.status !== "ended";
  const stop = tutor.stop;
  const rows = call.lines.recent ?? [];
  const board = lessonBoard(call.lines, call.lines.currentCard ?? null);
  const userIndex = rows.findIndex((turn) => turn.role === "user" && turn.final && turn.text.trim());
  const answered = userIndex >= 0 && rows.slice(userIndex + 1).some((turn) => turn.role === "assistant" && turn.final && turn.text.trim());

  useEffect(() => {
    if (!live) return;
    const timer = window.setTimeout(() => {
      setDetail("Süre doldu. Görüşme kapatıldı.");
      stop();
    }, 50_000);
    const close = () => {
      destination.current?.stream.getTracks().forEach((track) => track.stop());
      destination.current = null;
      if (sound.current) void sound.current.close().catch(() => undefined);
      sound.current = null;
    };
    window.addEventListener("pagehide", close);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", close);
      close();
    };
    // Sayaç yalnız oturum açıldığında başlar. İlk stop işlevi de güncel oturumu ref üzerinden kapatır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  useEffect(() => {
    if (tutor.status !== "listening" || tutor.reconnecting || tutor.muted) return;
    if (answered) {
      stop();
      return;
    }
    if (sent.current) return;
    const context = sound.current;
    const output = destination.current;
    if (!context || !output || voice !== BILGE.voice || tutor.access !== "founder") {
      setDetail("Bilge ve kurucu oturumu doğrulanamadı. Soru gönderilmedi.");
      stop();
      return;
    }
    sent.current = true;
    const source = context.createBufferSource();
    source.buffer = clip;
    source.connect(output);
    source.start(context.currentTime + 0.45);
  }, [answered, clip, stop, tutor.access, tutor.muted, tutor.reconnecting, tutor.status, voice]);

  const unavailable = () => setDetail("Bu deney yalnızca hazırlanan sesli soruyu kullanır.");
  const name = voice ? teacherCharacterByVoice(voice).name : BILGE.name;
  return (
    <div className="space-y-3">
      {tutor.status === "idle" ? (
        <div className="space-y-3">
          <p>Soru hazır. Selamlamanın ardından sanal mikrofona bir kez verilecek.</p>
          <button type="button" className="adm-btn adm-btn--primary min-h-11" onClick={() => void tutor.start()}>
            Sesli deneyi başlat
          </button>
        </div>
      ) : live ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="adm-btn min-h-11" onClick={() => setExpanded(true)}>Görüşmeyi aç</button>
          <button type="button" className="adm-btn min-h-11" onClick={stop}>Deneyi bitir</button>
        </div>
      ) : <p role="status">{tutor.message || "Görüşme kapandı."}</p>}
      {live && expanded && (
        <RealtimeCallScreen
          tutor={{ ...tutor, imagesLeft: 0, sendText: () => { unavailable(); return false; } }}
          characterName={name} clockLine={`Sanal mikrofon · ${tutor.elapsed} sn`}
          lines={call.lines} card={call.lines.currentCard ?? null} settings={null}
          notice={tutor.notice || detail || null} idleWarning={false}
          onMinimize={() => setExpanded(false)} onEnd={stop} onPhoto={unavailable} onType={unavailable}
        />
      )}
      {detail && <p>{detail}</p>}
      {voice && <p>{name} · {voice}</p>}
      {board && <p>Tahta seçimi · {board.automatic ? "Otomatik" : "Elle"} · {board.card ? "Ders kartı" : "Soru ve anlatım"}</p>}
      {rows.map((row) => <p key={row.id}><strong>{row.role === "user" ? "Algılanan soru" : name}</strong> · {row.text}</p>)}
      {timing?.server && <p>Yazıya döküm · {timing.server.sttModel ?? "Bilinmiyor"} · {timing.server.sttMs ?? "—"} ms</p>}
      {timing?.speechEndToFirstAudioMs != null && <p>Söz sonundan ilk sese · {Math.round(timing.speechEndToFirstAudioMs)} ms</p>}
      {!live && tutor.status !== "idle" && !answered && <p>Soru ve yanıt birlikte doğrulanamadı.</p>}
      {!live && answered && timing?.speechEndToFirstAudioMs == null && <p>Yanıt sesinin başladığı doğrulanamadı.</p>}
    </div>
  );
}
