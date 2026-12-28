import type { DeckRequest } from "@/lib/tutor/deck-types";
import { LIVE_VOICE_BILLING } from "@/lib/credits/config";
import { TEACHER_CHARACTERS } from "@/lib/teacher/characters";

/*
  Canlı sesli öğretmen ("Konuş", teacher.v2; 21 Kasım 2026, Burhan'ın kararları). Sunucu ve istemcinin ortak sabitleri
  ve uçların sözleşmesi. Bu dosya sunucu anahtarı taşımaz; istemci bileşenleri de okur.

  Merkezi Kredi (3 Aralık 2026, Burhan): paket kilidi yok, kredisi yeten herkes konuşur (25 Kredi Hediye ile gelen yeni
  kullanıcı dahil); dakikası 15 Kredi (tek kaynak `config.ts` → `LIVE_VOICE_BILLING`). Kurucu ve yönetici SQL'de muaf.

  Akış (ayrıntı `session.ts`; 4 Aralık 2026'dan beri yazı tabanlı ses motoru, aşağıdaki bölüm):
    1. İstemci mikrofonu açar ve oturum açar: POST /api/tutor/realtime-session (SDP ya da OpenAI çağrısı yok). Bakiye
       bir dakikaya (15 Kredi) yetmiyorsa 402 `INSUFFICIENT_CREDITS` (hiçbir şey düşmez). KREDİ BURADA DÜŞMEZ.
    2. Oturum hazır olunca /connected çağrılır. Etkin süreli oturumda karşılama ücretsizdir. /activity ilk
       gönderilen soruda ilk dakikayı başlatır, cevap bittiğinde veya duraklatıldığında süreyi dondurur.
    3. Sunucu her başlayan etkin dakikayı deftere bir kez işler. Eski istemcilerde /connected ve /tick ile
       bağlantı süresini sayan yol korunur. Hediye oturumu kendiliğinden ücretli oturuma dönmez.
    4. ■ Durdur → /end: oturum kapanır, konuşma metni sohbete yazılır.
*/

/**
 * Öğretmenin varsayılan sesi (seslendirme modeli `OPENAI_TTS_MODEL`). `marin` ve `cedar` OpenAI'nin en iyi kalite
 * önerisi; ikisi de Türkçeyi anlaşılır okur. `marin` sıcak ve sakin bir ders tonu verdiği için varsayılan.
 */
export const REALTIME_VOICE = "marin";

export const VOICE_SOURCE_MODES = ["general", "mixed", "only"] as const;
export type VoiceSourceMode = (typeof VOICE_SOURCE_MODES)[number];

/**
 * Öğrencinin seçebildiği öğretmenler (10 Aralık 2026, PR-3): 4 Aralık'ın "Kadın Hoca / Erkek Hoca" seçimi öğretmen
 * karakterlerine döndü (Aras, Bilge, Duru; `characters.ts`). Her karakterin tek sesi var; ses oturum boyunca aynı kalır
 * (seçim bir SONRAKİ görüşmede geçerli). Sunucu yalnız karakter seslerini kabul eder. Eski kayıtlı tercih kaybolmaz:
 * `marin` Bilge'nin, `cedar` Aras'ın sesi.
 */
export const REALTIME_VOICE_OPTIONS = TEACHER_CHARACTERS.map((character) => ({
  id: character.voice,
  label: character.name,
  tag: character.tag,
  character: character.id,
  sampleAudio: character.sampleAudio,
}));
export type RealtimeVoiceId = string;
export const REALTIME_VOICE_IDS = REALTIME_VOICE_OPTIONS.map((option) => option.id) as [RealtimeVoiceId, ...RealtimeVoiceId[]];

/** Listede olmayan değer varsayılan sese düşer. */
export function realtimeVoice(value: unknown): RealtimeVoiceId {
  return REALTIME_VOICE_IDS.find((id) => id === value) ?? REALTIME_VOICE;
}

/** Konuşma hızı: her sözün seslendirme isteğine birebir gider; görüşme sürerken de değişir (sonraki sözden). */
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

/** Söz gönderilemedi, yeniden deneniyor (ek kredi yok): ekrandaki durum metni. */
export const REALTIME_RECONNECTING_TEXT = "Yeniden bağlanılıyor...";

/**
 * İstemcinin söz algılaması (`voice-vad.ts`). 3 Aralık 2026 (Burhan: "1 gün dedim, 7 gün anlaşıldı"): kısa Türkçe
 * sayı ve kelimelerin ilk hecesi yutuluyordu.
 *   - Baş payı 450 ms: söz algılanmadan önceki ses de kayda girer, ilk hece yutulmaz.
 *   - Sessizlik 1100 ms (4 Aralık 2026): öğrenci düşünürken ya da iki cümle arasında nefes alırken söz bitmiş
 *     sayılmaz.
 */
export const REALTIME_VAD_SILENCE_MS = 1100;
export const REALTIME_VAD_PREFIX_MS = 450;

/** Bas-konuşta bu süreden kısa basış (yanlışlıkla dokunuş) işlenmez. */
export const REALTIME_PTT_MIN_MS = 300;

/* ---------------------------------------------------------------------------------------------------------------- */
/* Yazı tabanlı akışlı ses motoru (4 Aralık 2026, Burhan)                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */
/*
  Sesten-sese (audio-to-audio) Realtime cevap üreticisinin yerine üç aşama:
    1. Temiz ses yakalama (istemci): mikrofon yankı giderme, gürültü bastırma, otomatik kazanç açık; serbest konuşmada
       istemcinin kendi ses etkinliği algılayıcısı (VAD: 450 ms baş payı, 1100 ms sessizlik), bas-konuşta yalnız basış
       süresi (+150 ms son hece payı). Söz bitince ses dosyası sunucuya gider.
    2. Sunucu: konu-tarafsız Türkçe yazıya döküm (VOICE_STT_MODEL, dil "tr"), gerekirse belge ya da web araması
       (en çok VOICE_GROUNDING_TIMEOUT_MS), amiral gemisi metin öğretmeni (yazılı öğretmenle aynı model, düşük düşünme),
       akışla.
    3. Cümle cümle seslendirme: akan metin cümle sınırında kesilir, her cümlenin sesi paralel üretilir, istemcide sırayla
       çalar; kelimeler çalan sesle eşzamanlı ekrana akar (`speech-pacer.ts`).
*/

/**
 * Öğrencinin sözünü yazıya döken model: bu yolda SABİT (genel OPENAI_STT_MODEL ayarı burada kullanılmaz). 10 Aralık
 * 2026 (L-0): gpt-4o-transcribe 26 Şubat 2027'de kapanıyor; dosya ucunda çalışan yerine geçen gpt-transcribe (dil,
 * ipucu ve kelime olasılıkları aynı; aynı ses örneğinde jetonlar ve olasılık dağılımı eşit ölçüldü).
 */
export const VOICE_STT_MODEL = "gpt-transcribe";
/** Yalnız VOICE_STT_MODEL hata verirse bir kez daha (dosya ucunda başka canlı yazıya döküm modeli yok; kayda geçer). */
export const VOICE_STT_FALLBACK_MODEL = "gpt-transcribe";
export const VOICE_STT_LANGUAGE = "tr";
/**
 * Düşük güvenli kelime: yazıya dökümün jeton olasılığı bu değerin altındaysa kelime LLM'e "[belirsiz: kelime]" notuyla
 * gider (öğretmen doğrulamadan cevaplamaz). Bir sözde en çok VOICE_UNCERTAIN_MAX kelime.
 */
export const VOICE_UNCERTAIN_PROBABILITY = 0.4;
export const VOICE_UNCERTAIN_MAX = 3;

/** Bas-konuş bırakılınca kayıt bu kadar sürer (son hece yutulmasın), sonra hemen yazıya dökülür. */
export const VOICE_PTT_TAIL_MS = 150;
/** Öğrenci bu kadar kısa arayla yeniden konuşursa (ve öğretmen henüz konuşmadıysa) sözler tek mesajda birleşir. */
export const VOICE_MERGE_GAP_MS = 1500;
/** Belge ve web aramasının toplam süresi: dolarsa öğretmen elindeki bilgiyle cevaplar ve doğrulayamadığını söyler. */
export const VOICE_GROUNDING_TIMEOUT_MS = 4000;
/** Arama ya da uzun düşünme gerekince cevaptan önce söylenen tek bekleme cümlesi (geçmişe kaydedilmez). */
export const VOICE_FILLER_TEXT = "Bir bakayım.";
/** Bir sözün işlenmesi ağ ya da sunucu hatasında en çok bu kadar denenir (ek kredi yok: ücret dakikadır). */
export const VOICE_TURN_TRIES = 3;
/** Aynı anda üretilen cümle sesi (sıra istemcide korunur). */
export const VOICE_TTS_CONCURRENCY = 3;
/** Cümle sesi en çok bu kadar denenir. */
export const VOICE_TTS_TRIES = 3;
/** Modele giden oturum geçmişi: son satırlar ve satır başına karakter. */
export const VOICE_HISTORY_TURNS = 24;
export const VOICE_HISTORY_TURN_CHARS = 600;
/** Fotoğraf gönderildikten sonra bu kadar söz boyunca modele yeniden gider (sorular fotoğrafa dönebilsin). */
export const VOICE_IMAGE_CONTEXT_TURNS = 4;
/** İstek gövdesi sınırları (Vercel gövde sınırı 4,5 MB). */
export const VOICE_AUDIO_MAX_BYTES = 3_000_000;
export const VOICE_IMAGE_MAX_BYTES = 900_000;
/** Bir istekte en çok bu kadar ses parçası (birleşen sözler). */
export const VOICE_AUDIO_PARTS_MAX = 3;
/**
 * Cümle sesinin biçimi. 10 Aralık 2026 (L-0): seslendirme Realtime'a geçti, ses 24 kHz WAV (eskiden mp3). İstemci her
 * parçanın MIME'ını olaydan okur; eski sunucudan gelen mp3 de çalar. Konuşma hızı isteğe birebir gider (0.9 / 1 / 1.15).
 */
export const VOICE_TTS_FORMAT = "wav" as const;

/** Sözün türü: öğrencinin sesi, açılış selamı ya da fotoğraf. */
export type VoiceTurnKind = "speech" | "greeting" | "image";

/** Turun gecikme ölçüm noktaları (ms, sunucu saatiyle istek başından). */
export type VoiceTurnTiming = {
  sttMs: number | null;
  groundingMs: number | null;
  llmFirstTokenMs: number | null;
  firstSentenceMs: number | null;
  firstAudioReadyMs: number | null;
  totalMs: number | null;
  sttModel: string | null;
  grounded: ("documents" | "web")[];
};

/** Sunucunun NDJSON akışındaki olaylar (POST /api/tutor/realtime-session/turn). */
export type VoiceTurnEvent =
  | { t: "prepared"; snapshot: Extract<RealtimeActivityResponse, { ok: true }> }
  | { t: "speech_check"; check: import("@/lib/learning/speech-confirmation").SpeechCheck }
  /** Yazıya döküm: birleşen sözlerin tamamı; `uncertain` düşük güvenli kelimeler (ekranda gösterilmez). */
  | {
      t: "stt";
      text: string;
      uncertain: string[];
      /** Birleşen sözde önceki parçanın belirsizliği de korunur. */
      deckUncertain?: true;
      model: string;
      fallback: boolean;
      /**
       * Söz cevaplanmayacak (10 Aralık 2026, dinleme bekçisi): "echo" öğretmenin kendi sesi, "noise" söz olmayan ses.
       * İstemci satırı göstermez; öğretmen susturulduysa kaldığı yerden sürdürür.
       */
      ignored?: "echo" | "noise";
    }
  /** Yalnız öğrencinin açık isteğiyle, destekleyen istemciye bir kez iletilir. */
  | { t: "deck_request"; request: DeckRequest }
  /** Öğretmen araştırıyor (belge ya da web). */
  | { t: "status"; status: "researching" | "answering" }
  /** Bekleme cümlesi ("Bir bakayım."): yalnız ses, geçmişe girmez. */
  | { t: "filler"; text: string; audio: string; mime: string }
  /** Cevabın bir cümlesi (ekranda ve geçmişte görünen metin). */
  | { t: "sentence"; index: number; text: string }
  /**
   * Cümlenin sesi (base64); `failed`: üç denemede üretilemedi, metin sessiz görünür. `streamed`: ses parça parça
   * (`audio_chunk`) gönderildi, bu olay yalnız bitiş işaretidir (veri yok).
   */
  | { t: "audio"; index: number; audio?: string; mime?: string; failed?: boolean; streamed?: boolean }
  /** Akışlı seslendirme (11 Aralık 2026, T-3): ilk cümlenin bir ses parçası (base64 ham PCM, 16 bit, 24 kHz, tek kanal). */
  | { t: "audio_chunk"; index: number; pcm: string }
  /** Yalnız Opus desteğini doğrulayan tarayıcıda, her paket 20 ms tek kanaldır. */
  | { t: "opus"; index: number; packets: string[] }
  | { t: "card"; card: Omit<BoardCard, "id"> }
  | { t: "timing"; timing: VoiceTurnTiming }
  | { t: "done"; text: string; backup?: boolean }
  | { t: "error"; code: VoiceTurnErrorCode; message: string; stage: "stt" | "llm" | "search" | "tts" | "session" };

export type VoiceTurnErrorCode =
  | "spend_limit"
  | "max_duration"
  /** Söz yazıya dökülemedi (iki model de düştü). */
  | "stt_failed"
  /** Söz boştu ya da anlaşılmadı. */
  | "stt_empty"
  /** Öğretmen cevabı üretilemedi. */
  | "llm_failed"
  | "session_gone"
  | "quota"
  | "busy"
  | "invalid";

/** Turun öğrenciye görünen hata metni (sessiz başarısızlık yok; kredi düşmez, görüşme sürer). */
export const VOICE_TURN_ERROR_MESSAGE: Record<VoiceTurnErrorCode, string> = {
  spend_limit: "Belirlediğin kredi sınırına ulaştın. Onayın olmadan yeni dakika başlamaz.",
  max_duration: "Ders süresi doldu.",
  stt_failed: "Söylediğini şu an yazıya dökemedim. Bir kez daha söyler misin?",
  stt_empty: "Sesini net duyamadım. Bir kez daha söyler misin?",
  llm_failed: "Cevabımı şu an hazırlayamadım. Sorunu bir kez daha söyler misin?",
  session_gone: "Bu sesli ders sona erdi.",
  quota: "Kredin bir sonraki dakikaya yetmediği için sesli ders kapandı. Konuştuklarınız sohbete kaydedildi.",
  busy: "Şu an çok yoğunuz. Birkaç saniye sonra yeniden dene.",
  invalid: "Ses alınamadı. Bir kez daha dene.",
};

/** Ağ koptu, söz yeniden gönderiliyor (ek kredi yok). */
export const VOICE_RETRYING_TEXT = "Bağlantı yeniden deneniyor...";
/** Bir cümlenin sesi üretilemedi: metin ekranda kalır. */
export const VOICE_TTS_FAILED_NOTICE = "Bu cevabın bir kısmını sesli okuyamadım; yazısı ekranda.";
/** "Araştırıyor" rozeti ve durum metni. */
export const VOICE_RESEARCHING_TEXT = "Eğitmen araştırıyor...";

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

/** /end gövdesinin sınırları (konuşma metni sohbete yazılır). */
export const TRANSCRIPT_TURN_MAX_CHARS = 4000;
export const TRANSCRIPT_MAX_TURNS = 240;
export const TRANSCRIPT_MAX_CHARS = 120_000;

/**
 * "paid": kredisi yeten herkes (paket kilidi yok); "founder": kurucu ve yönetici (SQL'de muaf); "gift": ilk 2 dakika
 * hediye (11 Aralık 2026, T-3; hak bağlantıda alınır, hediye süresince dakika kesilmez).
 */
export type RealtimeAccess = "paid" | "founder" | "gift";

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
  /** İlk 2 dakika hediyenin süresi bitti ya da hak bağlantıda alınamadı: temiz bitiş (hata değil). */
  | "gift"
  | "error";

export const END_REASONS: readonly RealtimeEndReason[] = [
  "user",
  "quota",
  "max_duration",
  "disconnected",
  "watchdog",
  "replaced",
  "idle",
  "gift",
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
  | "source_unavailable"
  | "failed"
  /** Öğrenci hediyeyle başlamak istedi ama hak yok (kullanılmış, tavan doldu, kapalı): kredili yol açık. */
  | "gift_unavailable"
  /** Hediye süresi bitti: kesinti öğrenci onaylamadan başlamaz. */
  | "gift_over";

export type RealtimeFailureCode = RealtimeRefusal | "max_duration" | "spend_limit";
export type RealtimeFailure = {
  ok: false;
  code: RealtimeFailureCode;
  message: string;
  /** Yetersiz kredide (402 `INSUFFICIENT_CREDITS`). */
  required?: number;
  available?: number;
  deficit?: number;
};

/** Etkin süre sunucu saatinden gelir. İlk soru öncesinde dakika ve süre sıfırdır. */
export type RealtimeActivitySnapshot = {
  activeBilling: true;
  active: boolean;
  activeMs: number;
  sequence: number;
};

export type RealtimeMinuteOk = Partial<RealtimeActivitySnapshot> & {
  ok: true;
  minute: number;
  paidSeconds: number;
  /** Kesintiden sonra kalan bakiye; kurucuda null. */
  balance: number | null;
  /** Bir sonraki dakikanın kredisi var mı (kurucuda hep true). */
  nextAffordable: boolean;
  /** İlk 2 dakika hediye: bu süre boyunca kredi düşmez (saniye); hediye değilse yok. */
  giftSeconds?: number;
};

export type RealtimeActivityBody = { sessionId: string; active: boolean; sequence: number };
export type RealtimeActivityResponse = (RealtimeMinuteOk & RealtimeActivitySnapshot) | RealtimeFailure;

/** POST /api/tutor/realtime-session/connected gövdesi: oturum hazır. */
export type RealtimeConnectedBody = { sessionId: string };
export type RealtimeConnectedResponse = RealtimeMinuteOk | RealtimeFailure;

/** POST /api/tutor/realtime-session/tick gövdesi: başlayan dakika (2, 3, …). */
export type RealtimeTickBody = { sessionId: string; minute: number };

export type RealtimeTickResponse = RealtimeMinuteOk | RealtimeFailure;

export type RealtimeTranscriptTurn = { role: "user" | "assistant"; text: string };

export type BoardCardKind = "formula" | "concept" | "summary";
export type BoardCard = {
  id: string; kind: BoardCardKind; title: string; body: string;
  /** Sunucunun bu turda bulduğu eşleşme. Yalnız canlı gösterim, /end kaydına yazılmaz. */
  match?: { name: string; page: number | null };
};

/** POST /api/tutor/realtime-session/end gövdesi. */
export type RealtimeEndBody = {
  sessionId: string;
  reason: RealtimeEndReason;
  /** Oturum hazır olmadıysa (ilk dakika bildirilmediyse) false. */
  connected: boolean;
  turns: RealtimeTranscriptTurn[];
  /** Tahta kartları; `afterTurn` kartın hangi konuşma sırasından sonra geldiği (turns dizini; yoksa sona). */
  cards?: (Omit<BoardCard, "id"> & { afterTurn?: number })[];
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
  source_unavailable: "Seçtiğin kaynağa erişemedim. Belgeni yeniden seç veya Genel’e geç.",
  failed: "Eğitmene bağlanılamadı. Yeniden dene.",
  gift_unavailable: "Hediye görüşme hakkın şu an yok. Kredinle hemen konuşabilirsin.",
  gift_over: "Hediye süren bitti. Konuştuklarınız sohbete kaydedildi.",
  spend_limit: "Belirlediğin kredi sınırına ulaştın. Onayın olmadan yeni dakika başlamaz.",
  max_duration: "Bir sesli derste en çok 30 dakika konuşulabiliyor. Yeni bir derse başlayabilirsin.",
};

/** Son dakikanın uyarısı: bakiye bir sonraki dakikaya yetmiyor. */
export const LOW_CREDIT_WARNING = "Kredin bir dakikaya yetmiyor; bu dakika bitince görüşme kapanacak.";

/** Yetersiz kredinin kesin rakamlı metni (başlatma ucu). */
export function insufficientVoiceMessage(available: number): string {
  return `Canlı sesli öğretmenin bir dakikası ${REALTIME_MINUTE_CREDITS} Kredi; şu an ${Math.max(0, Math.trunc(available))} Kredin var.`;
}
