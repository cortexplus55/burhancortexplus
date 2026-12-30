import type { Solution } from "@/lib/solve/question-solver";
import type { SolveEvent, SolveStatus } from "@/lib/solve/solve-run";
import {
  IMAGE_OUTPUT_TYPE,
  SOLVE_IMAGE_TYPES,
  compressImageForUpload,
  compressedName,
  encodeImage,
} from "@/lib/upload/compress-image";
import {
  SOLVE_MAX_IMAGE_BYTES,
  SOLVE_TEXT_TOO_SHORT,
  solveImageProblem,
  solveImageProblemMessage,
  solveImageType,
  type SolveImageProblem,
} from "@/lib/solve/solve-image";

/*
  Soru çözücünün istemci tarafı (23 Ekim 2026): `/api/ai/solve` isteği ve olay akışının ekran durumuna çevrilmesi.
  Soru çöz sayfası ve sohbet aynı akışı kullanır; çözüm kartı (`SolutionView`) bu durumu çizer.
*/

export type SolvePhase =
  | { kind: "idle" }
  | { kind: "solving"; stage: "solving" | "checking" }
  | {
      kind: "done";
      solution: Solution;
      status: SolveStatus | "verified" | "revised";
      ms: number;
      note?: string;
      verifying: boolean;
      /** İki bağımsız çözüm aynı cevabı verdi; false ise uzlaştırıldı (24 Ekim 2026). */
      agreed?: boolean;
    }
  | { kind: "error"; message: string; status?: number };

export type SolveDone = Extract<SolvePhase, { kind: "done" }>;

export const SOLVE_STAGE_LABEL = {
  solving: "Soruyu okuyup çözüyorum…",
  checking: "İki çözümü karşılaştırıyorum…",
  /** Kredisiz sayım (3 Aralık 2026): çok sorulu sayfada kredi düşmeden önce. */
  counting: "Fotoğraftaki soruları sayıyorum…",
} as const;

/** Bir olaydan sonraki ekran durumu. "saved" ve "done" durumu değiştirmez. */
export function solvePhaseAfter(phase: SolvePhase, event: SolveEvent): SolvePhase {
  if (event.type === "stage") {
    if (event.stage === "verifying") return phase.kind === "done" ? { ...phase, verifying: true } : phase;
    return phase.kind === "solving" || phase.kind === "idle" ? { kind: "solving", stage: event.stage } : phase;
  }
  if (event.type === "solution") {
    return { kind: "done", solution: event.solution, status: event.status, ms: event.ms, verifying: false, agreed: event.agreed !== false };
  }
  if (event.type === "verified") {
    return phase.kind === "done"
      ? { ...phase, status: phase.status === "uncertain" || !event.confirmed ? phase.status : "verified", verifying: false }
      : phase;
  }
  if (event.type === "revised") {
    return phase.kind === "done"
      ? { ...phase, solution: event.solution, status: "revised", note: event.note, verifying: false }
      : phase;
  }
  if (event.type === "error") return { kind: "error", message: event.message, status: event.status };
  return phase;
}

export type SolveRequest = {
  file?: File | null;
  text?: string;
  /** Sohbetten: çözüm bu sohbete kaydedilir (yoksa yeni sohbet açılır). */
  toChat?: boolean;
  savePhoto?: boolean;
  account?: string;
  conversationId?: string;
  /** Hazırlıktan: sunucu tekrar listesine eklenebilir soru için imzalı belirteç gönderir. */
  review?: boolean;
  /**
   * El yazısı çözüm kontrolü (21 Kasım 2026, `teacher.v2`): "check" = "Çözümümü kontrol et", "solve" = "Soruyu çöz".
   * Verilmezse sunucu kendisi karar verir (bayrak açıkken fotoğrafta öğrencinin satırlarını görürse kontrol). Bayrak
   * kapalıyken "check" 409 `check_unavailable` alır.
   */
  intent?: "solve" | "check";
  /**
   * Telefondan (QR) yüklenen fotoğraf (30 Kasım 2026): dosya tarayıcıda değil depoda; sunucu sahibini denetleyip
   * kendisi okur. `file` varsa yok sayılır.
   */
  documentId?: string;
  operationId?: string;
  /**
   * Çok sorulu sayfanın onaylı sorusu (3 Aralık 2026, Merkezi Kredi): kredisi onayda düştü (`confirmSolveBatch`);
   * sunucu yeniden kesmez, çözüm gelmezse yalnız bu sorunun kredisini iade eder.
   */
  batchId?: string;
  question?: string;
  signal?: AbortSignal;
};

/** Küçültme sınırı aştıysa sırayla denenen daha küçük boylar (yazının okunduğu en düşük boy 1024 px). */
const FALLBACK_ENCODINGS = [
  { maxSide: 1400, quality: 0.75 },
  { maxSide: 1024, quality: 0.7 },
] as const;

/** Fotoğraf gönderilecek biçime getirilemedi; mesaj öğrenciye olduğu gibi gösterilir. */
export class SolveImageError extends Error {
  constructor(readonly problem: SolveImageProblem) {
    super(solveImageProblemMessage(problem));
    this.name = "SolveImageError";
  }
}

/**
 * Gönderilecek fotoğraf (20 Kasım 2026): tek küçültücüden (1600 piksel, JPEG %82, döndürme düzeltilir). Çözücü JPEG,
 * PNG ve WEBP alır; HEIC tarayıcı çözebiliyorsa JPEG'e çevrilir, çözemiyorsa sunucu çevirir. Soru çöz sayfası ve sohbet
 * buradan gönderir.
 *
 * Güvence (30 Kasım 2026, stres testi): 3-10 MB telefon fotoğrafı küçültmeden sonra hâlâ sınırı aşarsa (gürültülü
 * fotoğraf, tarayıcının küçültmeyi atladığı durum) daha küçük boylar denenir; hiçbiri olmazsa istek atılmaz, öğrenci
 * nedenini görür (önceden sunucu 400 veriyor, ekran "soruyu yaz" diyordu).
 */
export async function solveUploadFile(file: File): Promise<File> {
  // Aynı fotoğraf önce sayılır, sonra çözülür (3 Aralık 2026): bir kez küçültülür.
  const cached = preparedUploads.get(file);
  if (cached) return cached;
  const prepared = prepareUploadFile(file);
  preparedUploads.set(file, prepared);
  prepared.catch(() => preparedUploads.delete(file));
  return prepared;
}

const preparedUploads = new WeakMap<File, Promise<File>>();

async function prepareUploadFile(file: File): Promise<File> {
  const first = await compressImageForUpload(file, { accepts: SOLVE_IMAGE_TYPES });
  const type = solveImageType(first);
  const typed = type && first.type !== type ? new File([first], first.name, { type, lastModified: first.lastModified }) : first;
  if (!solveImageProblem(typed)) return typed;
  for (const step of FALLBACK_ENCODINGS) {
    const encoded = await encodeImage(file, step);
    if (encoded && encoded.blob.size <= SOLVE_MAX_IMAGE_BYTES) {
      return new File([encoded.blob], compressedName(file.name), { type: IMAGE_OUTPUT_TYPE, lastModified: file.lastModified });
    }
  }
  throw new SolveImageError(solveImageProblem(typed) ?? "too_large");
}

/** İsteği atar, her olayı `onEvent`e verir. İstek kurulamazsa hata olayı üretir. */
export async function requestSolve(request: SolveRequest, onEvent: (event: SolveEvent) => void): Promise<void> {
  const form = new FormData();
  if (request.file) {
    try {
      form.append("file", await solveUploadFile(request.file));
    } catch (error) {
      if (!(error instanceof SolveImageError)) throw error;
      onEvent({ type: "error", code: `image_${error.problem}`, message: error.message, status: 400 });
      return;
    }
  } else if (request.documentId) {
    form.append("documentId", request.documentId);
  }
  if (request.text?.trim()) form.append("text", request.text.trim());
  form.append("operationId", request.operationId ?? crypto.randomUUID());
  if (request.account) form.append("account",request.account);
  if (request.savePhoto) form.append("savePhoto","1");
  if (request.toChat) form.append("chat", "1");
  if (request.conversationId) form.append("conversationId", request.conversationId);
  if (request.review) form.append("review", "1");
  if (request.intent) form.append("intent", request.intent);
  if (request.batchId && request.question) {
    form.append("batchId", request.batchId);
    form.append("question", request.question);
  }
  let response: Response;
  try {
    response = await fetch("/api/ai/solve", { method: "POST", body: form, signal: request.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    onEvent({ type: "error", code: "network", message: "Çevrimdışısın. Yeniden dene.", status: 0 });
    return;
  }
  if (!response.ok || !response.body) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
    // 400'ün nedeni sunucunun kendi cümlesiyle (fotoğraf büyük, biçim okunmadı, telefon fotoğrafı yok); genel
    // "Gönderilen bilgiler geçersiz" cevabında yazı/fotoğraf ipucu.
    const specific = response.status === 400 && payload.code && payload.code !== "invalid_input" ? payload.error : undefined;
    onEvent({
      type: "error",
      code: payload.code ?? "request_failed",
      message:
        response.status === 400
          ? (specific ?? SOLVE_TEXT_TOO_SHORT)
          : (payload.error ?? "Çözüm bu sefer gelmedi. Kredin düşmedi. Yeniden dene."),
      status: response.status,
    });
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");
      if (!line) continue;
      let event: SolveEvent;
      try {
        event = JSON.parse(line) as SolveEvent;
      } catch {
        continue;
      }
      onEvent(event);
    }
  }
}

/* -------------------------------------------------------------------------------------------------------------- */
/* Çok sorulu sayfa (3 Aralık 2026, Merkezi Kredi): kredi düşmeden önce sayım ve onay.                             */
/* -------------------------------------------------------------------------------------------------------------- */

/** Kredi reddi (402): kod, öğrenciye görünen metin ve varsa gereken / mevcut / eksik kredi. */
export type SolveRefused = {
  kind: "refused";
  status: number;
  code: string;
  message: string;
  required?: number;
  available?: number;
  deficit?: number;
};

export type SolveDetectResult =
  /** Sayıldı: numaralar sayfadaki sırayla (tek soruda tek eleman). */
  | { kind: "count"; numbers: string[]; readback?: string }
  /** Sayılamadı (çağrı düştü, okunamadı, ağ): fotoğraf doğrudan çözücüye gider. */
  | { kind: "unknown" }
  | SolveRefused;

function refusedFrom(status: number, payload: Record<string, unknown>, fallback: string): SolveRefused {
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
  return {
    kind: "refused",
    status,
    code: typeof payload.code === "string" ? payload.code : "request_failed",
    message: typeof payload.error === "string" && payload.error ? payload.error : fallback,
    required: number(payload.required),
    available: number(payload.available),
    deficit: number(payload.deficit),
  };
}

/**
 * Fotoğraftaki soruları kredisiz sayar (`/api/ai/solve/detect`). Kredi çağrısı yapılmaz. Fotoğraf gönderilecek biçime
 * getirilemezse ya da sunucu fotoğrafı reddederse "refused"; sayım düşerse "unknown" (çağıran doğrudan çözer).
 */
export async function detectSolveQuestions(request: {
  preview?: boolean;
  account?: string;
  file?: File | null;
  documentId?: string;
  text?: string;
  signal?: AbortSignal;
}): Promise<SolveDetectResult> {
  const form = new FormData();
  if (request.file) {
    try {
      form.append("file", await solveUploadFile(request.file));
    } catch (error) {
      if (!(error instanceof SolveImageError)) return { kind: "unknown" };
      return { kind: "refused", status: 400, code: `image_${error.problem}`, message: error.message };
    }
  } else if (request.documentId) {
    form.append("documentId", request.documentId);
  } else {
    return { kind: "unknown" };
  }
  if (request.text?.trim()) form.append("text", request.text.trim());
  if (request.preview) form.append("preview", "1");
  if (request.account) form.append("account", request.account);
  let response: Response;
  try {
    response = await fetch("/api/ai/solve/detect", { method: "POST", body: form, signal: request.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { kind: "unknown" };
  }
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  // Fotoğrafın kendisi reddedildi (biçim, boy, telefon fotoğrafı yok, içerik) ya da okunamayan fotoğraf kapısı
  // (PHOTO_ABUSE_CODE): çözücü de aynı nedenle reddederdi.
  if (response.status === 400 || response.status === 402 || response.status === 422) {
    return refusedFrom(response.status, payload, SOLVE_TEXT_TOO_SHORT);
  }
  if (request.preview && response.status === 409 && payload.code === "account_changed") {
    return {kind:"refused",status:409,code:"account_changed",message:"Hesap değişti. Yenileyip kendi hesabınla devam et."};
  }
  if (request.preview && response.ok && payload.state === "unreadable") {
    return {kind:"refused",status:422,code:"unreadable",message:"Soru okunamadı. Sayfanın tamamını iyi ışıkta, net şekilde yeniden çek. Kredi kullanılmadı."};
  }
  if (!response.ok || payload.state !== "ready" || !Array.isArray(payload.numbers)) return { kind: "unknown" };
  const numbers = (payload.numbers as unknown[]).map((item) => String(item)).filter((item) => /^\d{1,2}$/.test(item));
  const copy = request.preview && numbers.length === 1 && typeof payload.readback === "string" ? payload.readback.trim() : "";
  return numbers.length ? { kind: "count", numbers, ...(copy && copy.length <= 1800 && {readback:copy}) } : { kind: "unknown" };
}

export type SolveBatchResult = { kind: "charged"; charged: number } | SolveRefused;

/**
 * "Hepsini çöz" onayı: bütün soruların kredisi tek istekte düşer (ya hepsi ya hiçbiri). Kredi yetmezse 402
 * `INSUFFICIENT_CREDITS` (gereken, mevcut, eksik), hiçbir şey düşmez.
 */
export async function confirmSolveBatch(request: {
  batchId: string;
  questions: readonly string[];
  photo: boolean;
  signal?: AbortSignal;
}): Promise<SolveBatchResult> {
  let response: Response;
  try {
    response = await fetch("/api/ai/solve/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: request.batchId, questions: request.questions, photo: request.photo }),
      signal: request.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { kind: "refused", status: 0, code: "network", message: "Çevrimdışısın. Kredin düşmedi; yeniden dene." };
  }
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) return refusedFrom(response.status, payload, "Kredi şu an düşülemedi. Kredin düşmedi; yeniden dene.");
  return { kind: "charged", charged: typeof payload.charged === "number" ? payload.charged : 0 };
}

/** Durdurulan toplu çözüm: çözümü başlamamış soruların kredisi iade edilir. Asla fırlatmaz; sayfadan çıkarken de gider. */
export function releaseSolveBatch(request: { batchId: string; questions: readonly string[] }): void {
  if (!request.questions.length) return;
  try {
    void fetch("/api/ai/solve/release", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: request.batchId, questions: request.questions }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // ağ yok: kredi düşmüş kalır (defterde görünür)
  }
}
