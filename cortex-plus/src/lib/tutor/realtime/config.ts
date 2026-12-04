import { LIVE_VOICE_BILLING } from "@/lib/credits/config";

/*
  Canlı sesli öğretmen ("Konuş", teacher.v2; 21 Kasım 2026, Burhan'ın kararları). Sunucu ve istemcinin ortak sabitleri
  ve uçların sözleşmesi. Bu dosya sunucu anahtarı taşımaz; istemci bileşenleri de okur.

  Merkezi Kredi (3 Aralık 2026, Burhan): paket kilidi yok, kredisi yeten herkes konuşur (25 Kredi Hediye ile gelen yeni
  kullanıcı dahil); dakikası 15 Kredi (tek kaynak `config.ts` → `LIVE_VOICE_BILLING`). Kurucu ve yönetici SQL'de muaf.

  Akış (ayrıntı `session.ts`):
    1. İstemci mikrofonu açar, WebRTC teklifini (SDP) BİZİM ucumuza gönderir: POST /api/tutor/realtime-session. Bakiye
       bir dakikaya (15 Kredi) yetmiyorsa 402 `INSUFFICIENT_CREDITS` (hiçbir şey düşmez). Uç teklifi sunucu anahtarıyla
       OpenAI'ye iletir (POST /v1/realtime/calls), cevap SDP'sini döner. İstemciye anahtar gitmez. KREDİ BURADA DÜŞMEZ.
    2. Bağlantı gerçekten kurulunca (veri kanalı açıldı, ses geldi) istemci /connected der: ilk dakikanın 15 Kredisi o an
       düşer (`live_voice:<oturum>:min:1`). Mikrofon izni verilmezse ya da bağlantı kurulmazsa 0 Kredi. Bağlantıdan
       sonraki ilk REALTIME_MINUTE_GRACE_SECONDS (5) içinde teknik hatayla koparsa ilk dakika kendiliğinden iade.
    3. Her dakika başında (bağlantıdan 60, 120 … sn sonra) istemci /tick ister: sunucu kendi saatine bakıp o dakikanın
       15 Kredisini düşer (`live_voice:<oturum>:min:<n>`, aynı dakika ikinci kez kesilmez). Bakiye yetmezse eksiye
       düşürmeden görüşmeyi temizce kapatır. Bakiye bir sonraki dakikaya yetmiyorsa istemci dakikanın son
       REALTIME_WARN_SECONDS (15) saniyesinde nazik uyarı gösterir. Bekçi: bağlantı REALTIME_CONNECT_WINDOW_SECONDS
       içinde bildirilmezse ya da ödenen sürenin bitiminden REALTIME_WATCHDOG_GRACE_SECONDS sonra yeni dakika yoksa çağrıyı
       sunucu kapatır (istemci susarsa bedava konuşulamasın).
    4. ■ Durdur → /end: çağrı kapanır, konuşma metni sohbete yazılır.
*/

export const REALTIME_MODEL = "gpt-realtime-2.1-mini";

/**
 * Öğretmenin sesi. OpenAI belgesi en iyi kalite için `marin` ve `cedar`'ı öneriyor; canlı denemede (21 Kasım 2026)
 * ikisi de Türkçeyi anlaşılır okudu (ölçüm: kaydedilen sesin yeniden yazıya dökümü öğretmenin metniyle karşılaştırıldı).
 * `marin` sıcak ve sakin bir ders tonu verdiği için seçildi; gerekçe ve sayılar raporda.
 */
export const REALTIME_VOICE = "marin";

/**
 * Öğrencinin seçebildiği öğretmen sesleri (4 Aralık 2026, Burhan): "Kadın Hoca" `marin`, "Erkek Hoca" `cedar` (OpenAI'nin
 * en iyi kalite önerisi; ikisi de Türkçeyi anlaşılır okudu). Ses ilk sözden sonra değişmez (Realtime kuralı): seçim bir
 * SONRAKİ görüşmede geçerli olur. Sunucu yalnız bu listeyi kabul eder.
 */
export const REALTIME_VOICE_OPTIONS = [
  { id: "marin", label: "Kadın Hoca" },
  { id: "cedar", label: "Erkek Hoca" },
] as const;
export type RealtimeVoiceId = (typeof REALTIME_VOICE_OPTIONS)[number]["id"];
export const REALTIME_VOICE_IDS = REALTIME_VOICE_OPTIONS.map((option) => option.id) as [RealtimeVoiceId, ...RealtimeVoiceId[]];

/** Konuşma hızı (`audio.output.speed`): görüşme sürerken de değişir (`session.update`). */
export const REALTIME_SPEED_OPTIONS = [
  { value: 0.9, label: "Yavaş" },
  { value: 1, label: "Normal" },
  { value: 1.15, label: "Hızlı" },
] as const;
export type RealtimeSpeed = (typeof REALTIME_SPEED_OPTIONS)[number]["value"];
export const REALTIME_DEFAULT_SPEED: RealtimeSpeed = 1;
export const REALTIME_SPEED_VALUES = REALTIME_SPEED_OPTIONS.map((option) => option.value) as readonly number[];

/** Görüşme sırasında gönderilebilen fotoğraf (dakika ücretine dahil, ek kredi yok; 4 Aralık 2026, Burhan). */
export const REALTIME_IMAGE_MAX = 10;

/**
 * Sessizlik (4 Aralık 2026): ne öğrenci ne öğretmen konuşmadan geçen süre. 45 sn'de "Hâlâ orada mısın?" uyarısı ve
 * "Devam et"; 60 sn'de görüşme temizce kapanır (kredi durur, konuşma sohbete kaydedilir).
 */
export const REALTIME_IDLE_WARN_SECONDS = 45;
export const REALTIME_IDLE_END_SECONDS = 60;
export const REALTIME_IDLE_WARNING =
  "Hâlâ orada mısın? 15 sn içinde kredini korumak için görüşme kapanacak.";
export const REALTIME_IDLE_ENDED = "Uzun süre ses gelmediği için görüşmeyi kapattık. Konuştuklarınız sohbete kaydedildi.";

/**
 * Bağlantı koparsa (Wi-Fi / mobil veri geçişi) sessiz yeniden bağlanma: en çok 3 deneme, artan bekleme (1, 2, 4 sn).
 * Aynı oturum sürer: ek dakika ya da kredi yok, konuşma geçmişi yeni bağlantıya aktarılır.
 */
export const REALTIME_RECONNECT_TRIES = 3;
export const REALTIME_RECONNECT_BASE_MS = 1_000;
export const REALTIME_RECONNECTING_TEXT = "Yeniden bağlanılıyor...";
/** Yeniden bağlanınca konuşmaya geri yüklenen son satırlar ve satır başına karakter. */
export const REALTIME_RESUME_TURNS = 24;
export const REALTIME_RESUME_TURN_CHARS = 600;

/**
 * Öğrencinin konuşmasını yazıya döken model (canlı transkript). 21 Kasım 2026 (Burhan): küçük model Türkçe bir
 * kısaltmanın son sesini düşürdü; Türkçede daha doğru olan büyük model, dil "tr" ve terim ipucuyla (`stt-prompt.ts`).
 * Gider: dakikada ~0,006 $ (küçük modelin iki katı; fiyat satırı göç 20261121230000).
 */
export const REALTIME_TRANSCRIBE_MODEL = "gpt-4o-transcribe";
export const REALTIME_TRANSCRIBE_LANGUAGE = "tr";

/**
 * Dönüş algılama (sunucu tarafı ses etkinliği). 3 Aralık 2026 (Burhan: "1 gün dedim, 7 gün anlaşıldı"): kısa Türkçe
 * sayı ve kelimelerin ilk hecesi ("bir", "üç", "yedi") kayda girmeden konuşma başlamış sayılıyordu.
 *   - Baş payı 450 ms (önce 350): konuşma algılanmadan önceki ses de kayda girer, ilk hece yutulmaz.
 *   - Sessizlik 1100 ms (4 Aralık 2026; önce 750): öğrenci düşünürken ya da iki cümle arasında nefes alırken söz
 *     bitmiş sayılmaz, öğretmen erken cevaba başlamaz.
 *   - Eşik 0,55 (önce 0,5): oda gürültüsü ve hoparlörden sızan öğretmen sesi "öğrenci konuştu" sayılmaz, gerçek söz
 *     yine yakalanır.
 */
export const REALTIME_VAD_SILENCE_MS = 1100;
export const REALTIME_VAD_PREFIX_MS = 450;
export const REALTIME_VAD_THRESHOLD = 0.55;

/**
 * Sunucunun ses algılaması (oturum açılışında ve bas-konuş kapanınca istemcinin `session.update`'inde aynı ayar).
 * Bas-konuş açıkken `turn_detection: null`: söz yalnız öğrenci tuşu bırakınca işlenir.
 */
export const REALTIME_TURN_DETECTION = {
  type: "server_vad" as const,
  threshold: REALTIME_VAD_THRESHOLD,
  prefix_padding_ms: REALTIME_VAD_PREFIX_MS,
  silence_duration_ms: REALTIME_VAD_SILENCE_MS,
  create_response: true,
  interrupt_response: true,
};

/** Bas-konuşta bu süreden kısa basış (yanlışlıkla dokunuş) işlenmez. */
export const REALTIME_PTT_MIN_MS = 300;

export const REALTIME_MINUTE_SECONDS = LIVE_VOICE_BILLING.minuteSeconds;
/** Dakikanın kredisi (15; tek kaynak `config.ts`). */
export const REALTIME_MINUTE_CREDITS = LIVE_VOICE_BILLING.minuteCredits;
/** Bağlantıdan sonra bu süre dolmadan teknik hatayla kopan görüşmenin ilk dakikası kendiliğinden iade edilir. */
export const REALTIME_MINUTE_GRACE_SECONDS = LIVE_VOICE_BILLING.graceSeconds;
/** Sonraki dakikaya kredi yetmiyorsa dakikanın bitiminden bu kadar önce nazik uyarı. */
export const REALTIME_WARN_SECONDS = LIVE_VOICE_BILLING.warnSecondsBeforeEnd;
/** İstemci bir sonraki dakikayı sınırın kendisinde ister (kredi ancak dakika başlayınca düşer). */
export const REALTIME_TICK_LEAD_SECONDS = 0;
/** Saat farkı payı: dakika başlamadan en çok bu kadar önce gelen /tick kabul edilir. */
export const REALTIME_TICK_EARLY_SECONDS = 2;
/** Oturum açıldıktan sonra bağlantı bu süre içinde bildirilmezse sunucu çağrıyı kapatır (0 Kredi). */
export const REALTIME_CONNECT_WINDOW_SECONDS = 15;
/** Ödenen sürenin bitiminden bu kadar sonra /tick gelmediyse sunucu çağrıyı kapatır. */
export const REALTIME_WATCHDOG_GRACE_SECONDS = 15;
/** Oturum başına sert tavan. */
export const REALTIME_MAX_SESSION_SECONDS = 30 * 60;
export const REALTIME_MAX_MINUTES = Math.ceil(REALTIME_MAX_SESSION_SECONDS / REALTIME_MINUTE_SECONDS);

/** Konuşurken tahtaya yazılan kart (öğretmenin aracı): oturum başına en çok. */
export const BOARD_CARD_MAX = 6;
export const BOARD_TITLE_MAX = 80;
export const BOARD_BODY_MAX = 400;
export const BOARD_TOOL_NAME = "tahtaya_yaz";

/** /end gövdesinin sınırları (konuşma metni sohbete yazılır). */
export const TRANSCRIPT_TURN_MAX_CHARS = 4000;
export const TRANSCRIPT_MAX_TURNS = 240;
export const TRANSCRIPT_MAX_CHARS = 120_000;
/** SDP teklifi bu boyu geçmez (tipik teklif 4-8 KB). */
export const SDP_MAX_CHARS = 40_000;

/** "paid": kredisi yeten herkes (paket kilidi yok); "founder": kurucu ve yönetici (SQL'de muaf). */
export type RealtimeAccess = "paid" | "founder";

export type RealtimeEndReason =
  /** Öğrenci ■ Durdur'a bastı ya da sohbetten ayrıldı. */
  | "user"
  /** Kredi bir sonraki dakikaya yetmedi (eksiye düşülmez, görüşme temizce kapanır). */
  | "quota"
  /** Oturum başına sert tavan. */
  | "max_duration"
  /** Bağlantı koptu ya da kurulamadı. */
  | "disconnected"
  /** Sunucunun bekçisi kapattı (istemci süreyi uzatmadı). */
  | "watchdog"
  /** Aynı öğrenci yeni bir oturum açtı; eskisi kapandı. */
  | "replaced"
  /** Uzun sessizlik (REALTIME_IDLE_END_SECONDS): görüşme temizce kapandı. */
  | "idle"
  | "error";

export const END_REASONS: readonly RealtimeEndReason[] = [
  "user",
  "quota",
  "max_duration",
  "disconnected",
  "watchdog",
  "replaced",
  "idle",
  "error",
];

/** Uçların ret kodları (istemci dostça hâle çevirir). */
export type RealtimeRefusal =
  /** Bakiye bir dakikaya (15 Kredi) yetmiyor: gereken / mevcut / eksik kredi gövdede. */
  | "INSUFFICIENT_CREDITS"
  | "quota"
  | "busy"
  | "unavailable"
  | "session_gone"
  | "failed";

export type RealtimeFailureCode = RealtimeRefusal | "max_duration";
export type RealtimeFailure = {
  ok: false;
  code: RealtimeFailureCode;
  message: string;
  /** Yetersiz kredide (402 `INSUFFICIENT_CREDITS`). */
  required?: number;
  available?: number;
  deficit?: number;
};

/** POST /api/tutor/realtime-session gövdesi. */
export type RealtimeCreateBody = {
  sdp: string;
  conversationId?: string | null;
  prepId?: string | null;
  /** Öğretmenin sesi (yalnız yeni görüşmede; yeniden bağlanmada oturumun sesi kalır). */
  voice?: RealtimeVoiceId;
  /** Başlangıç konuşma hızı. */
  speed?: number;
  /** Bağlantı kopunca aynı oturuma yeniden bağlanma: ek dakika ya da kredi yok. */
  resumeSessionId?: string;
};

export type RealtimeCreateResponse =
  | {
      ok: true;
      sessionId: string;
      /** OpenAI'nin cevap SDP'si. */
      sdp: string;
      access: RealtimeAccess;
      minuteSeconds: number;
      /** Dakikanın kredisi (15). */
      minuteCredits: number;
      /** Sonraki dakikaya kredi yetmiyorsa uyarının dakika bitiminden kaç saniye önce gösterileceği. */
      warnSeconds: number;
      maxSeconds: number;
      tickLeadSeconds: number;
      boardCardMax: number;
      /** Aynı oturuma yeniden bağlanıldı (ek dakika ya da kredi yok). */
      resumed?: boolean;
    }
  | RealtimeFailure;

/** Ödenen dakikanın cevabı (/connected ve /tick): bakiye bir sonraki dakikaya yetiyor mu. */
export type RealtimeMinuteOk = {
  ok: true;
  minute: number;
  paidSeconds: number;
  /** Kesintiden sonra kalan bakiye; kurucuda null. */
  balance: number | null;
  /** Bir sonraki dakikanın kredisi var mı (kurucuda hep true). */
  nextAffordable: boolean;
};

/** POST /api/tutor/realtime-session/connected gövdesi: bağlantı gerçekten kuruldu (ilk dakika şimdi düşer). */
export type RealtimeConnectedBody = { sessionId: string };
export type RealtimeConnectedResponse = RealtimeMinuteOk | RealtimeFailure;

/** POST /api/tutor/realtime-session/tick gövdesi: başlayan dakika (2, 3, …). */
export type RealtimeTickBody = { sessionId: string; minute: number; usage?: RealtimeUsageSnapshot };

export type RealtimeTickResponse = RealtimeMinuteOk | RealtimeFailure;

/** İstemcinin `response.done` ve yazıya döküm olaylarından topladığı kümülatif kullanım (yalnız gider kaydı). */
export type RealtimeUsageSnapshot = {
  textIn: number;
  textOut: number;
  audioIn: number;
  audioOut: number;
  imageIn: number;
  cachedText: number;
  cachedAudio: number;
  cachedImage: number;
  /** Öğrencinin konuşmasının yazıya dökümü: ses jetonu (ya da saniye × 10). */
  transcribeAudio: number;
  responses: number;
};

export function emptyUsage(): RealtimeUsageSnapshot {
  return {
    textIn: 0,
    textOut: 0,
    audioIn: 0,
    audioOut: 0,
    imageIn: 0,
    cachedText: 0,
    cachedAudio: 0,
    cachedImage: 0,
    transcribeAudio: 0,
    responses: 0,
  };
}

export type RealtimeTranscriptTurn = { role: "user" | "assistant"; text: string };

export type BoardCardKind = "formula" | "concept" | "summary";
export type BoardCard = { id: string; kind: BoardCardKind; title: string; body: string };

/** POST /api/tutor/realtime-session/end gövdesi. */
export type RealtimeEndBody = {
  sessionId: string;
  reason: RealtimeEndReason;
  /** İstemcide bağlantı (veri kanalı ya da öğretmen sesi) hiç kurulmadıysa false. */
  connected: boolean;
  turns: RealtimeTranscriptTurn[];
  /** Tahta kartları; `afterTurn` kartın hangi konuşma sırasından sonra geldiği (turns dizini; yoksa sona). */
  cards?: (Omit<BoardCard, "id"> & { afterTurn?: number })[];
  usage?: RealtimeUsageSnapshot;
};

export type RealtimeEndResponse =
  | { ok: true; conversationId: string | null; seconds: number; chargedMinutes: number; saved: boolean }
  | RealtimeFailure;

/**
 * Pazarlama ve SSS için canlı sesli öğretmenin erişim kuralı (Merkezi Kredi; tek kaynak). Pazarlama metinleri bu
 * cümleye geçmeli (eski `REFUSAL_MESSAGE.plus_required` artık doğru değil).
 */
export const LIVE_VOICE_ACCESS_SENTENCE = `Canlı sesli öğretmen paket kilidi olmadan, kredisi yeten herkese açık; dakikası ${REALTIME_MINUTE_CREDITS} Kredi.`;

/**
 * @deprecated Merkezi Kredi'den (3 Aralık 2026) beri ücretsiz deneme yok ve sesli ders paket kilidi olmadan kredisi
 * yetene açık. Yalnız pazarlama metinlerinin (ayrı iş) derlenmesi için duruyor; o metinler
 * `LIVE_VOICE_ACCESS_SENTENCE`'a geçince silinir. Sunucu bu kodu ÜRETMEZ.
 */
export const REALTIME_FREE_TRIAL_ENABLED = false;

/** Ret kodunun öğrenciye görünen metni. */
export const REFUSAL_MESSAGE: Record<RealtimeFailureCode, string> & {
  /**
   * @deprecated Sunucu artık üretmez (paket kilidi yok). Yalnız pazarlama metinleri (ayrı iş) okuyor; onlar
   * `LIVE_VOICE_ACCESS_SENTENCE`'a geçince silinir. Cümle eski kuralı anlatır, ürün davranışı değildir.
   */
  readonly plus_required: string;
} = {
  plus_required: "Canlı sesli öğretmen Sınav Haftası, Plus ve Sigma'da açık.",
  INSUFFICIENT_CREDITS: `Canlı sesli öğretmenin bir dakikası ${REALTIME_MINUTE_CREDITS} Kredi; kredin yetmiyor.`,
  quota: "Kredin bir sonraki dakikaya yetmediği için sesli ders kapandı. Konuştuklarınız sohbete kaydedildi.",
  busy: "Şu an bağlantı kurulamadı. Birkaç saniye sonra yeniden dene.",
  unavailable: "Canlı sesli öğretmen şu an kullanılamıyor.",
  session_gone: "Bu sesli ders sona erdi.",
  failed: "Eğitmene bağlanılamadı. Yeniden dene.",
  max_duration: "Bir sesli derste en çok 30 dakika konuşulabiliyor. Yeni bir derse başlayabilirsin.",
};

/** Son dakikanın uyarısı: bakiye bir sonraki dakikaya yetmiyor. */
export const LOW_CREDIT_WARNING = "Kredin bir dakikaya yetmiyor; bu dakika bitince görüşme kapanacak.";

/** Yetersiz kredinin kesin rakamlı metni (başlatma ucu). */
export function insufficientVoiceMessage(available: number): string {
  return `Canlı sesli öğretmenin bir dakikası ${REALTIME_MINUTE_CREDITS} Kredi; şu an ${Math.max(0, Math.trunc(available))} Kredin var.`;
}
