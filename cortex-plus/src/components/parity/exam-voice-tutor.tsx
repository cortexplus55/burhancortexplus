"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  createRecognizer,
  speakTurkish,
  stopSpeech,
} from "@/lib/learning/studio-speech";
import {
  isRecordingSupported,
  speakFromServer,
  startRecording,
  transcribe,
  type Recorder,
} from "@/lib/learning/voice-recorder";
import { CreditGate } from "@/components/paywall/credit-gate";
import { OralEndDialog } from "@/components/parity/oral-exam-flow";
import {
  ORAL_LIMIT_MINUTES,
  oralLiveStatus,
  type OralTeacherMoodId,
} from "@/lib/learning/oral-exam-chrome";
import { ArrowUp, Mic, Square, X } from "lucide-react";
import { speechCheck, type SpeechCheck } from "@/lib/learning/speech-confirmation";
import { oralAssessment, pendingQuestion, qaAnswerCount, spokenReply } from "@/lib/learning/exam-voice-qa";
import { readVoicePrefs } from "@/lib/tutor/realtime/voice-prefs";
import { splitTutorChrome } from "@/lib/learning/tutor-reply";
import { CortexMark } from "@/components/brand/cortex-mark";
import "@/styles/exam-voice-session.css";
import { ExternalAnchor } from "@/components/ui/external-anchor";

/** `source`: sunucunun bastığı kaynak işareti; modele geri gönderilmez, seslendirilmez. */
type Msg = { role: "user" | "assistant"; content: string; source?: string; skipped?: boolean };

/** A new lesson must never inherit the previous learner turn or its microphone. */
export function ExamVoiceTutor(props: Parameters<typeof VoiceSession>[0]) {
  return <VoiceSession key={JSON.stringify([props.prepId, props.nodeId, props.kind])} {...props} />;
}

function VoiceSession({
  prepId,
  nodeId,
  kind,
  topicLabel,
  difficulty,
  returnPath,
  teacherStyle,
  submitting = false,
  onFinish,
}: {
  prepId: string;
  nodeId: string;
  kind: "qa" | "oral";
  topicLabel: string;
  difficulty: "kolay" | "orta" | "ileri";
  returnPath: string;
  /** Sözlü kabuktaki hava. Soru-cevap turunda gönderilmez. */
  teacherStyle?: OralTeacherMoodId;
  submitting?: boolean;
  onFinish: (turns: number, messages?: Msg[]) => void;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [skipped, setSkipped] = useState<Msg[]>([]);
  const [reviewOffer, setReviewOffer] = useState(false);
  const [phase, setPhase] = useState<"thinking" | "speaking" | "listening" | "idle">(
    "thinking",
  );
  const [caption, setCaption] = useState("");
  const [paywall, setPaywall] = useState(false);
  /*
    Yazılı cevap (18 Ekim 2026 canlı deneme): mikrofon yokken ya da izin verilmeyince
    alt yazı "yazarak da sürebilirsin" diyordu ama yazacak yer yoktu; öğrenci yalnız
    "Bitir"e basabiliyordu. Yazılan metin sesle aynı yoldan eğitmene gider.
  */
  const [check, setCheck] = useState<SpeechCheck | null>(null);
  const replay = useRef<{ key: string; operationId: string } | null>(null);
  const [typed, setTyped] = useState("");
  const [pendingAnswer, setPendingAnswer] = useState("");
  const [interim, setInterim] = useState("");
  const [recording, setRecording] = useState(false);
  const meterRef = useRef<HTMLMeterElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const followLog = useRef(true);
  const recRef = useRef<Recorder | null>(null);
  const voiceRef = useRef<{ stop: () => void } | null>(null);
  const browserRecRef = useRef<ReturnType<typeof createRecognizer>>(null);
  // null = henuz bilinmiyor. Ilk seslendirme denemesi belirliyor.
  const serverVoice = useRef<boolean | null>(null);
  const stopped = useRef(false);
  const paused = useRef(false);
  const afterPause = useRef(false);
  const turnAbort = useRef<AbortController | null>(null);
  const localVoice = useRef<SpeechSynthesisVoice | null>(null);
  const [safety, setSafety] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);
  const draftInFlight = useRef("");
  const speechAbort = useRef<AbortController | null>(null);
  const speakGen = useRef(0);
  const [endOpen, setEndOpen] = useState(false);

  useEffect(() => {
    const node = logRef.current;
    if (!node || !followLog.current) return;
    const latest = node.lastElementChild;
    // Uzun yanıtta açılış cümlesini saklama. Sadece konuşma geçmişi hareket etsin.
    node.scrollTop = kind === "qa" && latest instanceof HTMLElement && latest.classList.contains("cp-exam-intake-ai")
      ? Math.max(0, Math.min(node.scrollHeight - node.clientHeight, latest.offsetTop - 8))
      : node.scrollHeight;
  }, [kind, messages, pendingAnswer, interim, phase]);

  const cutSpeech = useCallback(() => {
    speakGen.current += 1;
    speechAbort.current?.abort();
    speechAbort.current = null;
    stopSpeech();
    voiceRef.current?.stop();
    voiceRef.current = null;
    const recognition = browserRecRef.current;
    browserRecRef.current = null;
    if (recognition) {
      recognition.onresult = recognition.onerror = recognition.onend = null;
      try { recognition.stop(); } catch { /* Oturum zaten bitmiş olabilir. */ }
    }
    const recorder = recRef.current;
    recRef.current = null;
    recorder?.cancel();
    setPhase("idle");
    setInterim("");
    setRecording(false);
    setCaption("");
  }, []);

  const openEndDialog = useCallback(() => {
    paused.current = true;
    cutSpeech();
    setEndOpen(true);
  }, [cutSpeech]);

  useEffect(() => {
    let mounted = true;
    stopped.current = false;
    // React'in deneme bağlamasında ilk mesajı iki kez göndermeyelim.
    queueMicrotask(() => {
      if (mounted) void turn([]);
    });
    const suspend = () => {
      if (!document.hidden || paused.current || stopped.current) return;
      stopped.current = true;
      turnAbort.current?.abort();
      turnAbort.current = null;
      const draft = draftInFlight.current;
      if (draft) setTyped(value => value || draft);
      draftInFlight.current = "";
      setPendingAnswer("");
      cutSpeech();
      setCaption("Durduruldu.");
    };
    document.addEventListener("visibilitychange", suspend);
    return () => {
      mounted = false;
      stopped.current = true;
      turnAbort.current?.abort();
      turnAbort.current = null;
      document.removeEventListener("visibilitychange", suspend);
      cutSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (kind !== "oral") return;
    const timer = window.setTimeout(() => openEndDialog(), ORAL_LIMIT_MINUTES * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [kind, openEndDialog]);

  // Soru-cevap, sözlü sınav ve bitirme penceresinden dönüş aynı mikrofon
  // tercihini kullanır. Ayar, her yanıtın sonunda yeniden okunur.
  function awaitAnswer(history: Msg[], caption?: string) {
    if (speechEnded() || complete) return;
    if (readVoicePrefs().pushToTalk || document.hidden) {
      setPhase("idle");
      setCaption(caption || (serverVoice.current !== false && !isRecordingSupported()
        ? "Mikrofon bu tarayıcıda yok. Yanıtını yazabilirsin."
        : "Sıra sende. Konuş veya yaz."));
      return;
    }
    // Cihaz sesi aynı çağrıda biterse önce turn() kilidi bıraksın.
    queueMicrotask(() => void listen(history));
  }

  async function turn(history: Msg[], userLine?: string) {
    if (stopped.current || paused.current || complete || turnAbort.current) return;
    if (userLine && userLine.length > 2000) {
      setPhase("idle");
      setCaption("Yanıtı iki kısa parçaya ayırıp tekrar dener misin?");
      setTyped(userLine);
      return;
    }
    const nextHistory = userLine
      ? [...history, { role: "user" as const, content: userLine }]
      : history;
    const controller = new AbortController();
    turnAbort.current = controller;
    draftInFlight.current = userLine ?? "";
    followLog.current = true;
    setPendingAnswer(userLine ?? "");
    setInterim("");
    const requestMessages = nextHistory.slice(-20).map(({ role, content }) => ({ role, content }));
    const requestKey = JSON.stringify(requestMessages);
    if (replay.current?.key !== requestKey && typeof globalThis.crypto?.randomUUID === "function") {
      replay.current = { key: requestKey, operationId: globalThis.crypto.randomUUID() };
    }
    const current = () => turnAbort.current === controller && !stopped.current;
    const restore = (message: string) => {
      setPendingAnswer("");
      setPhase("idle");
      setCaption(message);
      if (userLine) setTyped(draft => draft || userLine);
    };
    const deadline = window.setTimeout(() => {
      if (!current()) return;
      turnAbort.current = null;
      draftInFlight.current = "";
      controller.abort();
      restore("Yanıt gecikti. Tekrar deneyebilirsin.");
    }, 90_000);
    setSafety(null);
    setPhase("thinking");
    setCaption("Eğitmen düşünüyor…");
    try {
      const res = await fetch("/api/learning/exam-prep/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          prepId, nodeId, kind, topicLabel, difficulty,
          ...(kind === "oral" && teacherStyle ? { teacherStyle } : {}),
          // Sunucu en fazla 20 mesaj alır. Tam transkript yalnız bu oturumda kalır.
          operationId: replay.current?.operationId,
          ...(afterPause.current ? { afterPause: true } : {}),
          messages: requestMessages,
        }),
      });
      if (!current()) return;
      if (res.status === 402) {
        setPaywall(true);
        restore("Kullanım hakkı yetersiz.");
        return;
      }
      const payload = await res.json().catch(() => null);
      if (!current()) return;
      if (!res.ok && (payload?.code === "safety_support" || payload?.code === "safety_block") &&
          typeof payload.message === "string" && payload.message.trim()) {
        // Engellenen içerik sonraki turda geçmiş olarak tekrar gönderilmez.
        setSafety(payload.message);
        setCaption(payload.message);
        setPhase("idle");
        return;
      }
      const reply = typeof payload?.reply === "string" ? spokenReply(payload.reply) : "";
      if (!res.ok || !reply) {
        const notice = payload?.code === "operation_completed"
          ? "Bu yanıt daha önce işlenmiş. İkinci kez ücret alınmadı."
          : payload?.code === "operation_in_progress" ? "Yanıtın hâlâ hazırlanıyor."
          : payload?.settlement === "pending" ? "Yanıt alınamadı. Kredi işlemi kontrol ediliyor."
          : payload?.settlement === "refunded" ? "Yanıt alınamadı. Kredin iade edildi."
          : (payload?.code ?? payload?.error) === "source_unavailable"
          ? "Ders kaynağını şu anda açamıyorum. Biraz sonra tekrar dene."
          : "Eğitmen yanıt veremedi. Tekrar deneyebilirsin.";
        toast.error(notice);
        restore(notice);
        return;
      }
      replay.current = null;
      afterPause.current = payload.pause === true;
      if (afterPause.current || payload.resumed) {
        // Bu iki komut ne bir sınav yanıtı ne de yeni bir soru. Ücretli
        // seslendirme yapmadan önceki soruyu ve değerlendirme geçmişini koru.
        if (payload.resumed) awaitAnswer(history, reply);
        else {
          setPhase("idle");
          setCaption(reply);
        }
        return;
      }
      const source = typeof payload.source === "string" ? payload.source : undefined;
      const previous = history.at(-1);
      const didSkip = payload.skipped === true &&
        previous?.role === "assistant" && previous.content.endsWith("?");
      if (didSkip && kind === "qa") {
        const question = pendingQuestion(previous.content, topicLabel, false);
        setSkipped(items => items.some(m => m.content === question) ? items : [...items, { ...previous, content: question }]);
      }
      const withReply = [...nextHistory, { role: "assistant" as const, content: reply, ...(source ? { source } : {}), skipped: didSkip }];
      setMessages(withReply);
      if (payload.done) setComplete(true);
      // Bitirme penceresi açıkken yanıt kayda geçer ama ses başlamaz.
      if (paused.current) return;
      void speak(reply, () => {
        if (payload.done) {
          setPhase("idle");
          setCaption("Oturum bitti.");
          return;
        }
        awaitAnswer(withReply, didSkip ? "Atlandı · Puan değişmedi." : payload.repeated
          ? "Aynı sorudayız. Henüz yanıt vermedin." : undefined);
      }, payload.creditsUsed === 0);
    } catch {
      if (!current()) return;
      restore("Bağlantı hatası. Tekrar deneyebilirsin.");
      toast.error("Bağlantı hatası.");
    } finally {
      window.clearTimeout(deadline);
      if (turnAbort.current === controller) {
        turnAbort.current = null;
        draftInFlight.current = "";
        setPendingAnswer("");
      }
    }
  }

  // Ses kaynağını oturum boyunca koru. İlk açılışta yerel ses de kullanılabilir.
  function speechEnded() {
    return stopped.current || paused.current;
  }

  async function speak(text: string, onEnd: () => void, cacheOnly = false) {
    if (speechEnded()) return;
    setPhase("speaking");
    setCaption("Eğitmen konuşuyor…");

    const gen = ++speakGen.current;
    speechAbort.current?.abort();
    const controller = new AbortController();
    speechAbort.current = controller;
    const stale = () => speechEnded() || gen !== speakGen.current;

    const ended = () => {
      if (stale()) return;
      window.clearTimeout(speechDeadline);
      speakGen.current += 1;
      voiceRef.current = null;
      onEnd();
    };
    const failed = () => {
      if (stale()) return;
      speakGen.current += 1;
      controller.abort();
      if (serverVoice.current === false) stopSpeech();
      voiceRef.current = null;
      setPhase("idle");
      setCaption(cacheOnly ? "Ses kaydı yok. Soruyu ekrandan okuyabilirsin." : "Ses kesildi. Yazılı yanıtı okuyup devam edebilirsin.");
    };
    // Bazı WebView sürümleri ses çıkışı kaybolduğunda ne onend ne de onerror yollar.
    const speechDeadline = window.setTimeout(failed, 120_000);
    controller.signal.addEventListener("abort", () => window.clearTimeout(speechDeadline), { once: true });
    // İlk başarılı kanal sabittir. Sonraki ağ hatası konuşmacıyı değiştirmesin.
    if (serverVoice.current !== false) {
      const handle = await speakFromServer(text, "ada", ended, controller.signal, failed, cacheOnly).catch(() => null);
      if (stale()) {
        handle?.stop();
        return;
      }
      if (handle) {
        serverVoice.current = true;
        voiceRef.current = handle;
        return;
      }
      if (serverVoice.current) return failed();
      serverVoice.current = false;
    }
    speakTurkish(text, {
      localOnly: true,
      localVoice,
      cancelled: stale,
      onEnd: ended,
      onError: failed,
      onInterrupted: failed,
    });
  }

  /** Ücretsiz taraf: tarayıcının kendi tanıma API'si. Bize maliyeti yok. */
  function confirmSpeech(next: SpeechCheck) {
    setPhase("idle");
    setCaption("Bunu mu söyledin?");
    setCheck(next);
  }

  function listenInBrowser(history: Msg[]) {
    let rec: ReturnType<typeof createRecognizer>;
    try { rec = createRecognizer(); } catch { rec = null; }
    if (!rec) {
      setPhase("idle");
      setCaption("Sesli yanıt bu tarayıcıda yok; yazarak sürebilirsin.");
      return;
    }
    const current = () => browserRecRef.current === rec && !speechEnded();
    rec.maxAlternatives = 2;
    browserRecRef.current = rec;
    setPhase("listening");
    setCaption("Seni dinliyorum…");
    let partial = "";
    rec.onresult = (event) => {
      if (!current()) return;
      const last = event.results[event.results.length - 1];
      const transcript = Array.from(event.results, result => result?.[0]?.transcript?.trim() ?? "").filter(Boolean).join(" ");
      partial = transcript;
      setInterim(transcript);
      if (((last as { isFinal?: boolean })?.isFinal ?? true) && transcript) {
        browserRecRef.current = null;
        setInterim("");
        try { rec.stop(); } catch { /* Tanıma zaten durdu. */ }
        const confidence = last?.[0]?.confidence;
        if (confidence !== undefined && confidence >= 0 && confidence < 0.75) {
          const other = Array.from(event.results, result => (result[1] ?? result[0])?.transcript.trim()).join(" ");
          const diff = speechCheck(transcript, [], other);
          return confirmSpeech(diff ?? { before: "", fragment: transcript, after: "" });
        }
        void turn(history, transcript);
      }
    };
    const idle = () => {
      if (!current()) return;
      browserRecRef.current = null;
      setPhase("idle");
      // Kesinleşmeyen metni otomatik göndermeden, varsa kullanıcının taslağını koru.
      setInterim("");
      if (partial) setTyped(value => value || partial.slice(0, 1200));
      setCaption("Mikrofon durdu. Tekrar konuş veya yazarak sür.");
    };
    rec.onerror = rec.onend = idle;
    try { rec.start(); } catch { idle(); }
  }

  /**
   * Kayıt sessizlikle kendiliğinden biter, sonra sunucuda çözümlenir.
   * Tarayıcı tanıma API'sinden ayrıldık: o yalnız Chrome'da çalışıyordu.
   */
  async function listen(history: Msg[]) {
    if (document.hidden || stopped.current || paused.current || complete || turnAbort.current) return;
    setSafety(null);
    const gen = ++speakGen.current;
    stopSpeech();

    // Sunucu sesi yoksa (ücretsiz kullanıcı) sunucu çözümlemesi de yok.
    if (serverVoice.current === false) {
      listenInBrowser(history);
      return;
    }

    if (!isRecordingSupported()) {
      setPhase("idle");
      setCaption("Mikrofon bu tarayıcıda yok; yazarak da sürebilirsin.");
      return;
    }

    recRef.current?.cancel();
    setPhase("listening");
    setCaption("Mikrofon açılıyor…");

    const recorder = await startRecording({
      onLevel: level => {
        if (gen === speakGen.current && meterRef.current) meterRef.current.value = Math.min(1, level * 24);
      },
      onAutoStop: () => {
        if (gen === speakGen.current) void finishListening(history);
      },
    }).catch(() => null);
    if (speechEnded() || gen !== speakGen.current) {
      recorder?.cancel();
      return;
    }
    if (!recorder) {
      setPhase("idle");
      setCaption("Mikrofon açılamadı; yazarak da sürebilirsin.");
      return;
    }
    recRef.current = recorder;
    setRecording(true);
    setCaption("Seni dinliyorum…");
  }

  async function finishListening(history: Msg[]) {
    if (browserRecRef.current) {
      try { browserRecRef.current.stop(); } catch { cutSpeech(); }
      return;
    }
    const recorder = recRef.current;
    if (stopped.current || paused.current) return;
    if (!recorder) {
      // Kullanıcı mikrofon izni beklenirken bitirdi. Geç açılan kaydı iptal et.
      cutSpeech();
      return;
    }
    const gen = ++speakGen.current;
    recRef.current = null;

    setPhase("thinking");
    setRecording(false);
    setCaption("Anlıyorum…");
    const blob = await recorder.stop().catch(() => null);
    if (speechEnded() || gen !== speakGen.current) return;
    if (!blob) {
      setPhase("idle");
      setCaption("Sesini alamadım. Tekrar dene veya yazarak sür.");
      return;
    }

    const controller = new AbortController();
    speechAbort.current = controller;
    const deadline = window.setTimeout(() => controller.abort(), 30_000);
    let uncertain: string[] = [];
    const text = await transcribe(blob, controller.signal, words => { uncertain = words; }).catch(() => null);
    window.clearTimeout(deadline);
    if (speechEnded() || gen !== speakGen.current) return;
    if (!text) {
      setPhase("idle");
      setCaption("Sesini çözemedim. Tekrar konuş veya yaz.");
      return;
    }

    const diff = speechCheck(text, uncertain);
    if (diff) return confirmSpeech(diff);
    void turn(history, text);
  }

  function resumeListening() {
    if (paused.current || complete || turnAbort.current) return;
    stopped.current = false;
    void listen(messages);
  }

  function stopAll() {
    const draft = draftInFlight.current;
    if (draft) setTyped(value => value || draft);
    draftInFlight.current = "";
    setPendingAnswer("");
    turnAbort.current?.abort();
    turnAbort.current = null;
    stopped.current = true;
    cutSpeech();
    setCaption("Durduruldu.");
  }

  function sendTyped() {
    const text = typed.trim();
    if (!text || text.length > 2000 || phase === "thinking" || paused.current || complete || turnAbort.current) return;
    // "Durdur"dan sonra da yazılabilsin: konuşma kesilir, oturum sürer.
    stopped.current = false;
    paused.current = false;
    cutSpeech();
    setTyped("");
    void turn(messages, text);
  }

  const recordingNow = phase === "listening";
  const busy = phase === "speaking" || phase === "thinking";
  const micAction = recordingNow ? "Kaydı gönder" : busy ? "Durdur" : "Konuş";
  const typedForm = check ? (
    <form className="cp-tutor-typed" onSubmit={event => {
      event.preventDefault();
      if (!check.fragment.trim() || turnAbort.current || paused.current || complete) return;
      const value = check.before + check.fragment.trim() + check.after;
      if (value.length > 2000) return;
      setCheck(null);
      stopped.current = false;
      void turn(messages, value);
    }}>
      <input type="text" value={check.fragment} aria-label="Duyduğum kısmı düzelt"
        onFocus={event => event.currentTarget.select()}
        onChange={event => setCheck({ ...check, fragment: event.target.value })}
        maxLength={1200} enterKeyHint="send" />
      <button type="submit" className="cp-exam-continue" aria-label="Onayla" disabled={!check.fragment.trim()}>
        {kind === "qa" ? <ArrowUp size={22} aria-hidden /> : "Onayla"}
      </button>
    </form>
  ) : (
    <form
      className="cp-tutor-typed"
      onSubmit={(event) => {
        event.preventDefault();
        sendTyped();
      }}
    >
      <input
        type="text"
        value={typed}
        onChange={(event) => {
          if (recordingNow) cutSpeech();
          setTyped(event.target.value);
        }}
        placeholder="Cevabını yaz…"
        aria-label="Cevabını yaz"
        autoComplete="off"
        maxLength={1200}
      />
      {kind === "qa" && (!typed.trim() || phase === "thinking") ? (
        <button type="button" className="cp-qa-mic" aria-label={micAction} title={micAction}
          data-active={recordingNow}
          onClick={recordingNow ? () => void finishListening(messages) : busy ? stopAll : resumeListening}>
          {recordingNow || busy ? <Square size={16} fill="currentColor" aria-hidden /> : <Mic size={20} aria-hidden />}
          <span>{micAction}</span>
        </button>
      ) : null}
      <button type="submit" aria-label="Gönder" className="cp-exam-continue" disabled={!typed.trim() || typed.trim().length > 2000 || phase === "thinking" || complete}>
        {kind === "qa" ? <ArrowUp size={22} aria-hidden /> : "Gönder"}
      </button>
    </form>
  );

  function confirmEnd() {
    // Bitiş duraklatma değil. Geç gelen sunucu sesi de onEnd de yok sayılır.
    turnAbort.current?.abort();
    turnAbort.current = null;
    stopped.current = true;
    paused.current = true;
    cutSpeech();
    const assessment = oralAssessment(messages);
    onFinish(assessment.answers, assessment.transcript);
  }

  const status = (
    <div className="cp-voice-status" data-phase={phase}>
      {phase === "listening" && recording ? (
        <meter key={phase} ref={meterRef} min={0} max={1} aria-label="Mikrofon seviyesi" />
      ) : (
        <span className={`cp-tutor-orb ${phase === "speaking" ? "is-talk" : ""} ${phase === "listening" ? "is-listen" : ""}`} aria-hidden />
      )}
      <p role="status" className={kind === "oral" ? "cp-oral-status" : "cp-tutor-caption"}>
        {kind === "oral" && phase !== "idle" && caption !== "Mikrofon açılıyor…" && caption !== "Anlıyorum…"
          ? oralLiveStatus(phase, caption) : safety ?? (caption || (kind === "qa" ? "Yanıtını yazabilirsin." : "Sınav duraklatıldı"))}
      </p>
    </div>
  );

  const transcript = (
    <div
      className="cp-tutor-log cp-voice-history"
      ref={logRef}
      role="log"
      aria-label="Konuşma geçmişi"
      tabIndex={0}
      onScroll={event => {
        const node = event.currentTarget;
        followLog.current = node.scrollHeight - node.scrollTop - node.clientHeight < 20;
      }}
    >
      {messages.map((message, index) => {
        const cite = message.source ? splitTutorChrome(message.source).citations[0] : undefined;
        return (
          <p
            key={`${message.role}-${index}`}
            className={message.role === "user" ? "cp-exam-intake-user" : "cp-exam-intake-ai"}
          >
            <span className="cp-voice-speaker">{message.role === "user" ? "Sen" : message.skipped ? "Atlandı · Yeni soru" : "Öğretmen"}</span>
            <span className="cp-voice-body">{message.content}</span>
            {cite ? (
              <ExternalAnchor href={cite.href} className="cp-tutor-cite">
                {` ${cite.documentName}${cite.pageNumber != null ? ` · s. ${cite.pageNumber}` : ""}`}
              </ExternalAnchor>
            ) : null}
          </p>
        );
      })}
      {pendingAnswer || interim ? (
        <p className="cp-exam-intake-user" aria-live="off">
          <span className="cp-voice-speaker">{pendingAnswer ? "Sen" : "Sen · Algılanıyor"}</span>
          {pendingAnswer || interim}
        </p>
      ) : null}
    </div>
  );

  if (kind === "oral") {
    return (
      <section className="cp-oral cp-oral-live">
        <header className="cp-oral-bar">
          <span aria-hidden><CortexMark size={20} /></span>
          <p>Sözlü Deneme Sınavı</p>
          <button type="button" className="cp-oral-icon" aria-label="Kapat" onClick={openEndDialog}>
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="cp-oral-live-stage cp-voice-stage">
          {status}
          {transcript}
          {phase === "listening" ? (
            <button type="button" className="cp-oral-textbtn" onClick={() => void finishListening(messages)}>
              Bitirdim
            </button>
          ) : null}
          {phase === "speaking" && !complete ? (
            <button type="button" className="cp-oral-textbtn" onClick={stopAll}>Durdur</button>
          ) : null}
          {phase === "idle" && !complete && !check ? (
            <button
              type="button"
              className="cp-oral-textbtn"
              onClick={resumeListening}
            >
              Tekrar konuş
            </button>
          ) : null}
          {phase !== "speaking" && !complete ? typedForm : null}
        </div>
        <button type="button" className="cp-oral-end" onClick={openEndDialog}>
          Sınavı bitir
        </button>
        {endOpen ? (
          <OralEndDialog
            busy={submitting}
            onStay={() => {
              if (submitting) return;
              stopped.current = false;
              paused.current = false;
              setEndOpen(false);
              if (complete || safety || check || afterPause.current) return;
              if (turnAbort.current) {
                setPhase("thinking");
                return;
              }
              const last = [...messages].reverse().find((message) => message.role === "assistant");
              if (!last?.content) return;
              void speak(last.content, () => awaitAnswer(messages), true);
            }}
            onConfirm={confirmEnd}
          />
        ) : null}
        <CreditGate
          open={paywall}
          onOpenChange={setPaywall}
          message="Sesli ders için kullanım hakkın doldu."
          returnPath={returnPath}
          // Ses ücretsiz hesapta açılmaz (VOICE_TURN Plus listesinde): kapı "doldu" demez, geri saymaz.
          action="VOICE_TURN"
          actionLabel="Sesli mod"
        />
      </section>
    );
  }

  return (
    <section className="cp-tutor cp-voice-stage cp-voice-qa" aria-label="Soru-cevap">
      <header className="cp-qa-head">
        <div>
          <p>Soru-cevap</p>
          <h1>{topicLabel}</h1>
        </div>
        <button type="button" disabled={submitting}
          onClick={() => {
            stopAll();
            if (skipped.length && !reviewOffer) setReviewOffer(true);
            else onFinish(qaAnswerCount(messages));
          }}>
          {reviewOffer ? "Çalışmayı bitir" : "Bitir"}
        </button>
      </header>
      {transcript}
      <div className="cp-qa-composer">
        {reviewOffer && skipped.length ? (
          <div className="cp-qa-head">
            <p role="status">{skipped.length} soru atlandı. Puanın değişmedi.</p>
            <button type="button" onClick={() => {
              const [item, ...rest] = skipped;
              stopped.current = false;
              followLog.current = true;
              setReviewOffer(false);
              setSkipped(rest);
              setMessages(items => [...items, { ...item, skipped: false }]);
              setCaption("Tekrar · Sıra sende.");
            }}>Tekrar dene</button>
          </div>
        ) : <>{status}{typedForm}</>}
      </div>

      <CreditGate
        open={paywall}
        onOpenChange={setPaywall}
        message="Sesli ders için kullanım hakkın doldu."
        returnPath={returnPath}
        action="VOICE_TURN"
        actionLabel="Sesli mod"
      />
    </section>
  );
}
