import "server-only";
import { redisPipeline } from "@/lib/rate-limit";

/*
  Yol adımı üretiminin GERÇEK aşaması (10 Aralık 2026, T-2). Bekleme ekranındaki üç satır zamanla ilerleyen tahmin
  değil, üretim hattının olaylarıdır: 0 kaynak okunuyor (istek geldi), 1 yazım başladı (model çağrısı), 2 ilk ekran
  açılıyor (dersin ilk jetonu; öbür türlerde motor cevabı döndü). Ekran `GET /api/learning/exam-prep/wait-stage` ile
  sorar. Kayıt yalnız öğrencinin kendi düğümü için (anahtar kullanıcı + düğüm); Redis yoksa bu sunucunun belleği.
  Yazım asla üretimi durdurmaz (hata yutulur).
*/

export type NodeStage = 0 | 1 | 2;

export type NodeStageRecord = {
  stage: NodeStage;
  at: number;
  /** Dersin okunduğu kaynak sayfa sayısı ("notunun 12 sayfasından"); bilinmiyorsa null. */
  pages: number | null;
  /** Belgesiz (hazır müfredat ya da konu) üretim. */
  documentFree: boolean;
};

/** Kayıt ömrü: üretimin tavanından (300 sn) uzun. */
export const NODE_STAGE_TTL_MS = 10 * 60_000;

const memory = new Map<string, { record: NodeStageRecord; until: number }>();

export function nodeStageKey(userId: string, nodeId: string): string {
  return `node-stage:${userId}:${nodeId}`;
}

export async function readNodeStage(userId: string, nodeId: string, now = Date.now()): Promise<NodeStageRecord | null> {
  const key = nodeStageKey(userId, nodeId);
  const result = await redisPipeline([["GET", key]]).catch(() => null);
  if (result) {
    const raw = result[0];
    if (typeof raw !== "string") return null;
    try {
      return JSON.parse(raw) as NodeStageRecord;
    } catch {
      return null;
    }
  }
  const hit = memory.get(key);
  return hit && hit.until > now ? hit.record : null;
}

/** Aşama yalnız ileri gider: geç gelen eski olay yeni aşamayı geri almaz. */
export async function writeNodeStage(
  userId: string,
  nodeId: string,
  next: Omit<NodeStageRecord, "at"> & { at?: number },
): Promise<void> {
  try {
    const key = nodeStageKey(userId, nodeId);
    const now = next.at ?? Date.now();
    const current = memory.get(key)?.record ?? null;
    if (current && current.at > now - NODE_STAGE_TTL_MS && current.stage > next.stage && next.stage !== 0) return;
    const record: NodeStageRecord = {
      stage: next.stage,
      at: now,
      pages: next.pages ?? current?.pages ?? null,
      documentFree: next.documentFree,
    };
    memory.set(key, { record, until: now + NODE_STAGE_TTL_MS });
    await redisPipeline([["SET", key, JSON.stringify(record), "PX", String(NODE_STAGE_TTL_MS)]]).catch(() => null);
  } catch {
    // Aşama kaydı yalnız ekran içindir; üretimi durdurmaz.
  }
}

export function resetNodeStagesForTests(): void {
  memory.clear();
}
