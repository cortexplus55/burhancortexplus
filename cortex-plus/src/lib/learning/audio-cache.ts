import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { createServiceClient } from "@/lib/supabase/server";
import { audioHash, legacyAudioHash, synthesizeLine, type SpeechStyle, type SpeechAttempt } from "@/lib/ai/speech";
import { PODCAST_TTS_CONCURRENCY, mapWithConcurrency } from "@/lib/learning/podcast-formats";
import type { SpeakerId } from "@/lib/learning/podcast-script";
import { tutorSpeechCreditsV2 } from "@/lib/credits/config";
import {
  commitCredits,
  recordUsage,
  refundCredits,
  reserveCredits,
} from "@/lib/credits/service";

/**
 * Ses önbelleği.
 *
 * Anahtar içerik: cümle metni + konuşmacı + model. Aynı cümle bir daha
 * üretilmiyor; okul akışında forklanan hazırlıklar aynı konuları işlediği
 * için tekrar üretimin büyük kısmı burada kesiliyor.
 *
 * Tablo istemciye kapalı (RLS açık, politika yok) — buraya yalnız service
 * role giriyor ve dışarıya sadece kısa ömürlü imzalı URL çıkıyor.
 */

export const AUDIO_BUCKET = "lesson-audio";
const SIGNED_URL_SECONDS = 60 * 60;
/** Bir satırın sesi düşerse yeniden deneme beklemeleri (deneme sayısı = uzunluk + 1). */
const SYNTH_RETRY_MS = [400, 1200];

/** `fn` null dönerse ya da fırlatırsa bekleyip yeniden dener; hepsi düşerse null. */
async function retrying<T>(
  fn: () => Promise<T | null>, delays: number[], stopped?: () => boolean,
): Promise<T | null> {
  for (let attempt = 0; ; attempt += 1) {
    if (stopped?.()) return null;
    try {
      const out = await fn();
      if (out) return out;
    } catch {
      // Ağ hatası da bir deneme sayılır.
    }
    const delay = delays[attempt];
    if (delay === undefined || stopped?.()) return null;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

type Service = ReturnType<typeof createServiceClient>;

/** `style`: öğretmen sohbetinin sesi ("tutor"); yoksa podcast ve sözlü sınavın sesi (önbellek anahtarı ayrı). */
export type AudioRequest = { text: string; speaker: SpeakerId; style?: SpeechStyle };
export type AudioTrack = { url: string; durationMs: number };

/**
 * Bir kredi kaç karakter seslendirme alıyor.
 *
 * Fiyat tablosundaki çevrimden geliyor (`ai_model_prices`): seslendirme
 * 1.000 karakter başına 0,0167 USD ve ~900 karakter bir dakika konuşma
 * ediyor. Yani 1 kredi ≈ 1 dakika ses ≈ 0,015 USD maliyet. Bu, sistemdeki
 * en ince marjlı kalem ve öyle olması normal: seslendirme gerçekten pahalı
 * bir iş. Önbellek paylaşımlı olduğu için pratikte çok daha iyi çalışıyor —
 * aynı cümleyi ikinci kez isteyen hiçbir şey ödemiyor.
 */
export const AUDIO_CHARS_PER_CREDIT = 900;

/**
 * Bu istekte GERÇEKTEN üretilecek karakter sayısı.
 *
 * Ücretlendirmeden önce sorulması gereken soru bu: önbellekten gelen cümlenin
 * bize maliyeti yok, dolayısıyla öğrenciden de para alınmamalı. Aynı cümle
 * listede iki kez geçiyorsa bir kez sayılıyor — `ensureAudio` de bir kez
 * üretiyor, ikisi aynı mantığı kullanmazsa öğrenci üretilmeyen sese öder.
 *
 * Önbellek sorgusu burada bir kez daha çalışıyor (üretimde bir daha). Tek
 * indeksli bir `IN` sorgusu; iki turu birleştirmek için akışı karmaşıklaştırmak
 * para yolunda okunabilirlikten çalmak olurdu.
 */
export async function countNewAudioChars(
  service: Service,
  lines: AudioRequest[],
): Promise<number> {
  if (!lines.length) return 0;

  const plan = await planAudio(service, lines);
  if (plan.kind === "current" || plan.kind === "legacy") return 0;

  const counted = new Set<string>();
  let chars = 0;
  for (const [index, line] of lines.entries()) {
    const hash = plan.hashes[index]!;
    // Ses modeli geçişi (10 Aralık 2026): ücreti eski modelde ödenmiş satır yeniden seslendirilir ama öğrenciden
    // ücret alınmaz (`legacyPaid`).
    if (plan.cache.has(hash) || counted.has(hash) || plan.legacyPaid.has(hash)) continue;
    counted.add(hash);
    chars += line.text.length;
  }

  return chars;
}

type CacheEntry = { path: string; durationMs: number };

// İki oynatıcı aynı sunucu sürecinde aynı önbellek boşluğunu görürse model,
// gider kaydı ve depolama ortaktır. İmzalı adres ve oynatım her istek için ayrıdır.
// Kuyrukta henüz başlamamış satırları da tut: iki oynatıcı farklı sıralarda ilerleyebilir.
const MAX_PENDING_INCLUDED_LINES = 2048;
type PendingLine = { references: number; listeners: Set<() => boolean>; work?: Promise<CacheEntry> };
const pendingIncluded = new Map<string, PendingLine>();

function joinIncludedLine(key: string, stopped?: () => boolean) {
  const existing = pendingIncluded.get(key);
  // Kapasite dolunca yeni satır normal yoldan işlenir. Devam eden iş silinmez.
  if (!existing && pendingIncluded.size >= MAX_PENDING_INCLUDED_LINES) return null;
  const slot: PendingLine = existing ?? { references: 0, listeners: new Set() };
  const listening = () => !stopped?.();
  slot.listeners.add(listening);
  if (!existing) pendingIncluded.set(key, slot);
  slot.references++;
  const release = () => {
    if (--slot.references === 0) pendingIncluded.delete(key);
  };
  return {
    run(produce: () => Promise<CacheEntry>) {
      if (!slot.work) {
        // Bir akış erken kapanırsa başka şeritlerdeki üretimler bitene kadar kayıtları koru.
        slot.references++;
        slot.work = Promise.resolve().then(produce).finally(release);
      }
      return slot.work;
    },
    stopped: () => {
      for (const active of slot.listeners) if (active()) return false;
      return true;
    },
    release() {
      slot.listeners.delete(listening);
      release();
    },
  };
}

/**
 * Bölümün sesi nereden gelecek (10 Aralık 2026, L-0, ses modeli geçişi):
 * - "current": bütün satırlar yeni modelin önbelleğinde.
 * - "legacy": bütün satırlar gpt-4o-mini-tts döneminin önbelleğinde. Öğrenci bu sesin ücretini ödemişti: model
 *   kapandıktan sonra da depodaki dosyadan, ücretsiz ve yeniden seslendirilmeden çalar.
 * - "partial": bir kısmı eksik. Bir bölümde iki modelin sesi karışmasın diye bütün satırlar yeni modelle seslendirilir;
 *   eski önbellekte duran satırların (`legacyPaid`) ücreti öğrenciden alınmaz, maliyeti TTS_MIGRATION koduyla yazılır.
 * Okuma düşerse fırlatır.
 */
type AudioPlan = {
  kind: "current" | "legacy" | "partial";
  /** Kullanılacak anahtarlar (legacy'de eski anahtarlar). */
  hashes: string[];
  cache: Map<string, CacheEntry>;
  /** partial: yeni anahtarı eski önbellekte duran satırlar. */
  legacyPaid: Set<string>;
};

async function planAudio(service: Service, lines: readonly AudioRequest[]): Promise<AudioPlan> {
  const hashes = lines.map((line) => audioHash(line.text, line.speaker, line.style));
  const cache = await readCachedAudio(service, hashes);
  if (hashes.every((hash) => cache.has(hash))) return { kind: "current", hashes, cache, legacyPaid: new Set() };
  const legacy = lines.map((line) => legacyAudioHash(line.text, line.speaker, line.style));
  const legacyCache = await readCachedAudio(service, legacy);
  if (legacy.every((hash) => legacyCache.has(hash))) {
    return { kind: "legacy", hashes: legacy, cache: legacyCache, legacyPaid: new Set() };
  }
  const legacyPaid = new Set<string>();
  legacy.forEach((hash, index) => {
    if (legacyCache.has(hash)) legacyPaid.add(hashes[index]!);
  });
  return { kind: "partial", hashes, cache, legacyPaid };
}

/** Karakter sayısını krediye çevirir; bir karakter bile varsa en az 1 kredi. */
export function audioCreditUnits(newChars: number): number {
  return newChars <= 0 ? 0 : Math.ceil(newChars / AUDIO_CHARS_PER_CREDIT);
}

/**
 * Ayırma anahtarı — istenen satırların tamamından türüyor, üretilecek
 * olanlardan değil.
 *
 * Sebebi zamanlama. Öğrenci "dinle"ye iki kez basarsa iki istek yan yana
 * çalışır; ikincisi geldiğinde birincinin yazdığı satırlar önbellekte olabilir
 * de olmayabilir de. Anahtar "yeni" satırlardan türeseydi iki istek farklı
 * anahtar üretir ve aynı ses iki kez faturalanırdı. İstenen listeden türeyen
 * anahtar her iki istekte de aynı: `credit_reserve` ikincisine birincinin
 * ayırmasını döndürür, öğrenci bir kez öder.
 *
 * Bilinen ödünü: bir üretim başarısız olup iade edildikten sonra aynı içerik
 * yeniden istenirse anahtar da aynı olur, `credit_reserve` iade edilmiş
 * ayırmayı döndürür ve o tek deneme ücretsiz geçer. Başarısızlık başına bir
 * ücretsiz üretimle sınırlı; aynı isteği iki kez faturalandırmaktansa bu
 * tarafa düşmeyi seçiyoruz.
 */
export function audioIdempotencyKey(
  userId: string,
  lines: AudioRequest[],
): string {
  const digest = createHash("sha256")
    .update(userId)
    .update("|")
    .update(lines.map((line) => audioHash(line.text, line.speaker, line.style)).join(","))
    .digest("hex");
  return `audio_${digest}`;
}

/**
 * İstenen cümlelerin sesini döndürür. Bir tanesi bile üretilemezse null:
 * yarım bir zaman çizelgesi göndermek, vurgunun sesin gerisinde kalması
 * demek olurdu.
 *
 * Dışa AÇILMIYOR. Bu fonksiyon ücret almadan ses üretiyor; dışarıdan
 * çağrılabildiği sürece bir uç, farkında olmadan seslendirmeyi bedavaya
 * çevirebilir. Dışarıya açık olan tek yol `synthesizeCharged`.
 */
type AudioProgress = {
  /** Bir satırın sesi hazır olur olmaz. Oynatıcı ilk satırdan başlar. */
  onTrack?: (index: number, track: AudioTrack) => void;
  /** Aynı ses başka bir istekte üretiliyorsa (işlem sürüyor) en çok bu kadar beklenir. */
  inFlightWaitMs?: number;
  /** Kayıt kodu; paylaşımlı ünite podcast'i SHARED_CONTENT_MEDIA ile yazılır (2 Kasım 2026). */
  usageCode?: "TTS_SYNTHESIZE" | "SHARED_CONTENT_MEDIA";
  /** Beklerken önbelleğe bakma aralığı. */
  inFlightPollMs?: number;
  /** Yalnız sahibinin kayıtlı yayını için. Başlayan sentezi önbelleğe al, sahipsiz sırayı sürdürme. */
  playback?: { from: number; end: number; stopped: () => boolean };
};

/** Beş dakikalık diyaloğun sesi canlıda 14-60 sn sürüyor; rota sınırı 300 sn. */
const IN_FLIGHT_WAIT_MS = 90_000;
const IN_FLIGHT_POLL_MS = 1_500;

async function signPath(service: Service, path: string): Promise<string | null> {
  const { data, error } = await service.storage
    .from(AUDIO_BUCKET)
    .createSignedUrls([path], SIGNED_URL_SECONDS);
  const url = data?.[0]?.signedUrl;
  if (error || !url) return null;
  return url;
}

async function ensureAudio(
  service: Service,
  lines: AudioRequest[],
  /**
   * Verildiginde seslendirme harcamasi bu kullaniciya yaziliyor.
   *
   * Yalnizca GERCEKTEN uretilen satirlar kaydediliyor: onbellek paylasimli ve
   * icerik adresli, onbellekten gelen cumlenin bize maliyeti yok. Kaydi
   * sisirmek marj hesabini yanlis gosterirdi.
   */
  userId?: string,
  options?: AudioProgress & { included?: boolean },
  reservationId?: string | null,
): Promise<AudioTrack[] | null> {
  if (!lines.length) return null;

  let plan: AudioPlan;
  try {
    plan = await planAudio(service, lines);
  } catch {
    return null;
  }
  // Eski ve yeni sesleri karıştırmamak için bütün kaydın planı önce okunur.
  // Tam önbellek isabetinde tek istekte bütün arşiv döner.
  const playback = options?.included && !reservationId ? options.playback : undefined;
  const { cache, legacyPaid } = plan;
  const hashes = playback && plan.kind === "partial" ? plan.hashes.slice(0, playback.end) : plan.hashes;
  if (playback?.stopped()) return null;
  const unique = [...new Set(hashes)];

  const missing = lines.slice(0, hashes.length)
    .map((line, i) => ({ line, hash: hashes[i] }))
    .filter((item, i, all) => {
      if (cache.has(item.hash)) return false;
      // Aynı cümle listede iki kez geçiyorsa bir kez üret.
      return all.findIndex((other) => other.hash === item.hash) === i;
    });

  const emitted = new Set<number>();
  const emit = async (index: number) => {
    if (!options?.onTrack || emitted.has(index) || playback?.stopped()) return;
    // Arşiv hazırsa aşağıdaki tek toplu imza yeter. Önceki parçaların imzalarını tek tek yenileme.
    if (playback && (plan.kind !== "partial" || index < playback.from)) return;
    const entry = cache.get(hashes[index] ?? "");
    if (!entry) return;
    const url = await signPath(service, entry.path);
    if (!url) return;
    emitted.add(index);
    options.onTrack(index, { url, durationMs: entry.durationMs });
  };

  const joined = missing.map(({ hash }) =>
    options?.included && userId && !reservationId && !legacyPaid.has(hash)
      ? joinIncludedLine(`${userId}:${options.usageCode ?? "TTS_SYNTHESIZE"}:${hash}`, playback?.stopped)
      : null,
  );
  try {
    for (let index = playback?.from ?? 0; index < hashes.length; index += 1) {
      if (cache.has(hashes[index] ?? "")) await emit(index);
    }

    // Biten satır, bekleyenlerin tamamını beklemeden kendi oynatıcısına yazılır.
    if (missing.length) {
      const operation = reservationId || randomUUID();
      const produce = async (job: (typeof missing)[number], stopped?: () => boolean): Promise<CacheEntry> => {
        // Sağlayıcı bir satırda takılırsa satır üç kez denenir (19 Ekim 2026). Yükleme de bir kez daha.
        const legacy = legacyPaid.has(job.hash);
        const actionCode = legacy ? "TTS_MIGRATION" : options?.usageCode ?? "TTS_SYNTHESIZE";
        const turn = randomUUID();
        let attempt = 0;
        const result = await retrying(async () => {
          const attempts: SpeechAttempt[] = [];
          const audio = await synthesizeLine(job.line.text, job.line.speaker, job.line.style, entry => attempts.push(entry));
          // Harcama, depolama ve teslimden bağımsızdır. Dönen toplu usage ikinci kez yazılmaz.
          if (userId) {
            // Ayrıntılı deneme bildirmeyen eski bağdaştırıcının her kalemini bir kez koru.
            if (!attempts.length && audio) {
              for (const row of audio.usage) attempts.push({ usage: [row], outcome: "unknown" });
            }
            for (const entry of attempts) {
              attempt++;
              const localResponse = randomUUID();
              await Promise.all(entry.usage.map(row => recordUsage(service, {
                userId, actionCode, ...row, reservationId: legacy ? null : reservationId,
                trace: { operation, turn, attempt, localResponse, response: entry.response, outcome: entry.outcome, stage: "tts",
                  basis: legacy ? "technical" : actionCode === "SHARED_CONTENT_MEDIA" ? "preparation"
                    : reservationId ? "reservation" : "included",
                  ...(entry.characters ? { unit: "characters", measurement: "derived" } : {}),
                },
              })));
            }
          }
          return audio;
        }, SYNTH_RETRY_MS, stopped);
        if (!result) throw new Error("speech_failed");
        const path = `${job.hash.slice(0, 2)}/${job.hash}.${result.format.ext}`;
        const upload = () =>
          service.storage.from(AUDIO_BUCKET).upload(path, result.audio, { contentType: result.format.mime, upsert: true });
        let { error } = await upload();
        if (error) ({ error } = await upload());
        if (error) throw new Error("storage_failed");
        const { error: writeError } = await service.from("lesson_audio").upsert(
          [{
            hash: job.hash,
            storage_path: path,
            duration_ms: result.durationMs,
            voice: job.line.speaker,
            chars: result.chars,
            last_used_at: new Date().toISOString(),
          }],
          { onConflict: "hash" },
        );
        if (writeError) throw new Error("cache_write_failed");
        return { path, durationMs: result.durationMs };
      };
      await mapWithConcurrency(missing, PODCAST_TTS_CONCURRENCY, async (job, jobIndex) => {
        if (playback?.stopped()) return;
        const slot = joined[jobIndex];
        // Tek oynatıcının kapanması diğerinin yeniden denemesini engellemez.
        cache.set(job.hash, await (slot ? slot.run(() => produce(job, slot.stopped)) : produce(job, playback?.stopped)));
        for (let index = playback?.from ?? 0; index < hashes.length; index += 1) {
          if (hashes[index] === job.hash) await emit(index);
        }
      });
    }
  } catch {
    return null;
  } finally {
    for (const slot of joined) slot?.release();
  }

  if (playback?.stopped()) return null;
  const resolved = hashes.map((hash) => cache.get(hash));
  if (resolved.some((entry) => !entry || !Number.isFinite(entry.durationMs) || entry.durationMs <= 0)) return null;

  const paths = [...new Set(resolved.map((entry) => entry!.path))];
  const { data: signed, error } = await service.storage
    .from(AUDIO_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error || !signed) return null;

  const urlByPath = new Map<string, string>();
  signed.forEach((item, i) => {
    if (item.signedUrl) urlByPath.set(paths[i], item.signedUrl);
  });

  const tracks: AudioTrack[] = [];
  for (const entry of resolved) {
    const url = urlByPath.get(entry!.path);
    if (!url) return null;
    tracks.push({ url, durationMs: entry!.durationMs });
  }

  void service
    .from("lesson_audio")
    .update({ last_used_at: new Date().toISOString() })
    .in("hash", unique);

  return tracks;
}

/**
 * Aynı satırlar başka bir istekte üretiliyor (`operation_in_progress`): oynatıcı iki kez
 * istedi ya da iki sekme açık. 19 Ekim 2026'da canlıda tam bu oldu — ilk istek 14 sn'de
 * sesi üretip krediyi düştü, 5 sn sonra gelen ikincisi "işlem sürüyor" alıp "ses
 * üretilemedi" dedi; öğrenci ödediği sesi duymadı. Hata vermek yerine öteki işin
 * bitmesi beklenir: önbellek dolunca ses bedava servis edilir (ücret ilk istekte alındı).
 * Öteki iş düşerse önbellek dolmaz; süre bitince yine `audio_unavailable`.
 */
async function waitForInFlightAudio(
  service: Service,
  lines: AudioRequest[],
  userId: string,
  options?: AudioProgress,
): Promise<AudioTrack[] | null> {
  const deadline = Date.now() + (options?.inFlightWaitMs ?? IN_FLIGHT_WAIT_MS);
  const interval = Math.max(1, options?.inFlightPollMs ?? IN_FLIGHT_POLL_MS);
  for (;;) {
    let remaining: number;
    try {
      remaining = await countNewAudioChars(service, lines);
    } catch {
      return null;
    }
    if (remaining === 0) {
      try {
        return await ensureAudio(service, lines, userId, options);
      } catch {
        return null;
      }
    }
    if (Date.now() + interval > deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

export type ChargedAudio =
  | { ok: true; tracks: AudioTrack[]; creditsSpent: number }
  | ({ ok: false; reason: "insufficient_credits" | "audio_unavailable" } & { required?: number; available?: number; deficit?: number });

/**
 * Ses üretiminin ücretli yolu — her iki ses ucu da buradan geçiyor.
 *
 * Tek yerde durmasının sebebi, sıranın kendisinin kural olması: önce
 * gerçekten üretilecek karakter sayılır, sonra kredi AYRILIR, sonra üretim
 * denenir. Üretim başarısızsa ayrılan kredi iade edilir — öğrenci
 * dinleyemediği sese ödemez. İki uç bu sırayı ayrı ayrı yazsaydı biri er
 * geç diğerinden ayrışırdı ve ayrışma para yolunda olurdu.
 *
 * Her şey önbellekten geliyorsa (`units === 0`) hiç ayırma yapılmıyor:
 * bize maliyeti olmayan iş için cüzdana dokunmak yanlış olurdu.
 *
 * Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): sesli okuma yanıt başına 1 Kredi (`AUDIO_SYNTHESIZE` →
 * `tutor_speech`; karakter sayısıyla değil). Anahtar yanıtın satırlarından: aynı yanıt ikinci kez 0 Kredi (önbellekten).
 * Paket kilidi yok. Podcast'in kendi sesi podcast kredisine dahil (`synthesizeIncluded`).
 */
export async function synthesizeCharged(
  service: Service,
  userId: string,
  lines: AudioRequest[],
  options?: AudioProgress,
): Promise<ChargedAudio> {
  let units: number;
  let newChars = 0;
  try {
    newChars = await countNewAudioChars(service, lines);
    units = audioCreditUnits(newChars);
  } catch {
    return { ok: false, reason: "audio_unavailable" };
  }

  let reservationId: string | null = null;
  let spent = 0;
  if (units > 0) {
    const reservation = await reserveCredits(
      service,
      userId,
      "AUDIO_SYNTHESIZE",
      audioIdempotencyKey(userId, lines),
      units,
      // K1: yeni tarifede her başlayan 150 karakter 1 kredi.
      { amountV2: tutorSpeechCreditsV2(newChars) },
    );
    // `invalid_action` ve `error` da buraya düşüyor. İkisi de bizim
    // tarafımızın arızası; öğrenciye ücretsiz ses vermektense isteği
    // reddetmek doğru — sessizce bedavaya geçen bir yol, ölçmediğimiz bir
    // maliyet demek.
    if (!reservation.ok) {
      if (reservation.reason === "operation_in_progress") {
        const tracks = await waitForInFlightAudio(service, lines, userId, options);
        if (tracks) return { ok: true, tracks, creditsSpent: 0 };
      }
      if (reservation.reason === "insufficient_credits") {
        return {
          ok: false,
          reason: "insufficient_credits",
          ...(typeof reservation.required === "number"
            ? { required: reservation.required, available: reservation.available ?? 0, deficit: reservation.deficit ?? 0 }
            : {}),
        };
      }
      return { ok: false, reason: "audio_unavailable" };
    }
    reservationId = reservation.reservationId;
    spent = reservation.cost;
  }

  let tracks: AudioTrack[] | null;
  try {
    tracks = await ensureAudio(service, lines, userId, options, reservationId);
  } catch {
    // Network exceptions must release the same reservation as ordinary failures.
    tracks = null;
  }

  if (!tracks) {
    if (reservationId) await refundCredits(service, reservationId);
    return { ok: false, reason: "audio_unavailable" };
  }

  if (reservationId) await commitCredits(service, reservationId);
  return { ok: true, tracks, creditsSpent: spent };
}

/**
 * Bedeli başka bir işe dahil olan ses (Merkezi Kredi, 3 Aralık 2026): öğrencinin kendi podcast'inin sesi
 * `PODCAST_GENERATE` (15 Kredi, sesi dahil) içinde ödendi; burada kredi ayrılmaz. Kullanım yine `TTS_SYNTHESIZE` ile
 * kayda geçer (gider ölçülür). Çağıran senaryonun öğrenciye ait olduğunu doğrular (`isOwnedPodcastScript`).
 */
export async function synthesizeIncluded(
  service: Service,
  userId: string,
  lines: AudioRequest[],
  options?: AudioProgress,
): Promise<ChargedAudio> {
  let tracks: AudioTrack[] | null;
  try {
    tracks = await ensureAudio(service, lines, userId, { ...options, included: true });
  } catch {
    tracks = null;
  }
  return tracks ? { ok: true, tracks, creditsSpent: 0 } : { ok: false, reason: "audio_unavailable" };
}

/** `.in("hash", …)` sorgusu adreste taşınır; uzun bölüm listesi parça parça sorulur. */
const CACHE_LOOKUP_CHUNK = 150;

/**
 * Önbellekteki satırlar — YALNIZ OKUMA (Faz 7, 20 Kasım 2026, Sınav Radyosu). Süresi ölçülmemiş satır yok sayılır
 * (yarım kayıt çalınamaz). Okuma düşerse fırlatır; çağıran "ses şu an yok" der.
 */
export async function readCachedAudio(
  service: Service,
  hashes: readonly string[],
): Promise<Map<string, { path: string; durationMs: number }>> {
  const unique = [...new Set(hashes)];
  const out = new Map<string, { path: string; durationMs: number }>();
  for (let start = 0; start < unique.length; start += CACHE_LOOKUP_CHUNK) {
    const { data, error } = await service
      .from("lesson_audio")
      .select("hash, storage_path, duration_ms")
      .in("hash", unique.slice(start, start + CACHE_LOOKUP_CHUNK));
    if (error) throw new Error("audio_cache_read_failed");
    for (const row of data ?? []) {
      const durationMs = Number(row.duration_ms);
      if (typeof row.storage_path !== "string" || !Number.isFinite(durationMs) || durationMs <= 0) continue;
      out.set(row.hash as string, { path: row.storage_path, durationMs });
    }
  }
  return out;
}

export type CachedOnlyAudio =
  | { ok: true; tracks: AudioTrack[] }
  | { ok: false; reason: "not_cached" | "audio_unavailable" };

/**
 * Yalnız önbellekten ses (Faz 7, Sınav Radyosu): HİÇBİR PLANDA seslendirme yapmaz ve kredi ayırmaz — ne
 * `synthesizeLine` ne `reserveCredits` ne kullanım kaydı. Satırlardan biri bile önbellekte yoksa `not_cached` döner
 * (yarım bölüm çalınmaz). Önbellekten gelen ses bize maliyetsiz; ücretsiz hesap da dinler.
 */
export async function cachedAudioOnly(service: Service, lines: readonly AudioRequest[]): Promise<CachedOnlyAudio> {
  if (!lines.length) return { ok: false, reason: "not_cached" };
  let plan: AudioPlan;
  try {
    plan = await planAudio(service, lines);
  } catch {
    return { ok: false, reason: "audio_unavailable" };
  }
  // Yeni ya da (ses modeli geçişinden önceki) eski önbellekte tam olan bölüm çalar; karışık bölüm çalmaz.
  if (plan.kind === "partial") return { ok: false, reason: "not_cached" };
  const { hashes, cache } = plan;

  const paths = [...new Set(hashes.map((hash) => cache.get(hash)!.path))];
  const { data: signed, error } = await service.storage.from(AUDIO_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error || !signed) return { ok: false, reason: "audio_unavailable" };
  const urlByPath = new Map<string, string>();
  signed.forEach((item, index) => {
    if (item.signedUrl) urlByPath.set(paths[index]!, item.signedUrl);
  });
  const tracks: AudioTrack[] = [];
  for (const hash of hashes) {
    const entry = cache.get(hash)!;
    const url = urlByPath.get(entry.path);
    if (!url) return { ok: false, reason: "audio_unavailable" };
    tracks.push({ url, durationMs: entry.durationMs });
  }
  // Son kullanım zamanı (önbellek temizliği için); beklenmez, düşerse ses yine döner. Sorgu kurucusu ancak
  // `then` çağrılınca gider: `Promise.resolve` onu çalıştırır.
  try {
    void Promise.resolve(
      service
        .from("lesson_audio")
        .update({ last_used_at: new Date().toISOString() })
        .in("hash", [...new Set(hashes)].slice(0, CACHE_LOOKUP_CHUNK)),
    ).catch(() => undefined);
  } catch {
    // Yalnız iz kaydı.
  }
  return { ok: true, tracks };
}

/**
 * Paylaşımlı ünite podcast'inin sesi (2 Kasım 2026): senaryo `shared_unit_media`'daki bölümle aynıysa öğrenciden
 * kredi ayrılmaz; ilk üretimin TTS maliyeti SHARED_CONTENT_MEDIA koduyla yazılır. Ses önbelleği içerik adresli
 * (satır hash'i) ve ortak olduğundan sonraki öğrencide TTS çağrısı 0.
 */
export async function synthesizeShared(
  service: Service,
  userId: string,
  lines: AudioRequest[],
  options?: AudioProgress,
): Promise<ChargedAudio> {
  let tracks: AudioTrack[] | null;
  try {
    tracks = await ensureAudio(service, lines, userId, { ...options, included: true, usageCode: "SHARED_CONTENT_MEDIA" });
  } catch {
    tracks = null;
  }
  return tracks ? { ok: true, tracks, creditsSpent: 0 } : { ok: false, reason: "audio_unavailable" };
}
