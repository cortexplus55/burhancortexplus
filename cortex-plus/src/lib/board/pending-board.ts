import { v5 as uuidFor, validate as validUuid } from "uuid";

// Her isteğe ayrı ad alanı. Soru, çözüm, ses belirteci veya tahta içeriği
// cihazda kalmaz. Bu değer erişim yetkisi vermez; sahipliği sunucu denetler.
export function boardRequestTag(requestId: string, question: string, solution?: string | null) {
  return uuidFor(JSON.stringify([question.trim(), solution?.trim() || null]), requestId);
}

export type BoardIntent = { requestId: string; tag: string; questionTag?: string; startedAt: number; delivered?: boolean; completed?: boolean };
const lifetime = 24 * 60 * 60 * 1000;

// Tahta ucunun maxDuration süresi boyunca ilk istek henüz kredi ayırmamış
// olabilir. Yalnız bu süre geçtikten SONRA başlatılan bir 404 kontrolüne güven.
export function boardRetryPending(intent: BoardIntent, checkedAt: number, question: string, solution?: string | null) {
  if (intent.delivered || checkedAt - intent.startedAt >= 300_000) return false;
  if (intent.questionTag && intent.questionTag !== boardRequestTag(intent.requestId, question)) return false;
  return intent.tag !== boardRequestTag(intent.requestId, question, solution);
}

export function boardIntentKey(scope: string | undefined, prep: string | null) {
  return scope ? `cp.board.wait.v1.${scope}.${prep ?? "general"}` : "";
}

export function readBoardIntent(key: string): BoardIntent | null {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { requestId, tag, questionTag, startedAt, delivered, completed } = JSON.parse(raw);
    const age = Date.now() - startedAt;
    if (typeof requestId === "string" && validUuid(requestId) && typeof tag === "string" && validUuid(tag)
      && Number.isSafeInteger(startedAt) && age >= 0 && age < lifetime) {
      return { requestId, tag, startedAt, delivered: delivered === true, completed: delivered === true && completed === true || undefined,
        questionTag: typeof questionTag === "string" && validUuid(questionTag) ? questionTag : undefined };
    }
    localStorage.removeItem(key);
  } catch { /* Bozuk kayıtla işlem başlatılmaz. */ }
  return null;
}

export function writeBoardIntent(key: string, { requestId, tag, questionTag, startedAt, delivered, completed }: BoardIntent) {
  if (!key) return false;
  try {
    localStorage.setItem(key, JSON.stringify({ requestId, tag, questionTag, startedAt, delivered, completed }));
    return readBoardIntent(key)?.requestId === requestId;
  } catch {
    return false;
  }
}

export function clearBoardIntent(key: string, requestId: string) {
  try {
    // Önceki sekmeden geç gelen hata yeni isteği silmemeli.
    if (readBoardIntent(key)?.requestId === requestId) localStorage.removeItem(key);
  } catch { /* Kayıt kalırsa tekrar yalnız durum sorgulanır. */ }
}

/** Kredi yetersizliğinde son tamamlanmış dersin işaretini geri koy.
 * Geç kalan bir yanıt başka sekmenin yeni isteğinin üzerine yazamaz. */
export function previousBoardAfterRefusal(key: string, requestId: string, previous: BoardIntent | null) {
  const pending = readBoardIntent(key);
  if (pending?.requestId !== requestId) return pending;
  if (previous?.delivered && previous.requestId !== requestId && previous.startedAt <= Date.now()
    && Date.now() - previous.startedAt < lifetime) {
    const restored = { ...previous, completed: true };
    if (writeBoardIntent(key, restored)) return restored;
  }
  clearBoardIntent(key, requestId);
  return readBoardIntent(key);
}
