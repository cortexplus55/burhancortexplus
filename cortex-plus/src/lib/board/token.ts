import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import type { BoardSpeech } from "@/lib/board/model";

/**
 * Tahta sesinin imzalı belirteci (11 Aralık 2026). Ses tahta dersinin kredisine dahildir (ek kredi yok); bu yüzden
 * ses ucu yalnız BU öğrencinin BU tahtasındaki satırları seslendirir. Belirteç satırların özetini (sha256, 16 hane)
 * imzalar; istemci satırın metnini gönderir, sunucu özetini karşılaştırır. Metin değiştirilirse ses üretilmez.
 * Süre 12 saat (tahta yeniden açılınca yeni belirteç verilir).
 */

export const BOARD_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
/** Bir belirteç en çok bu kadar satır taşır (tahta en çok 64 adım + iki sorunun tepkileri). */
export const BOARD_AUDIO_MAX_LINES = 80;

/**
 * Ders başına ses sınırı: bir tahta için seslendirilebilecek satır sayısı, belirteçteki satırların iki katı ve
 * birkaç yeniden deneme payı (Baştan oynat önbellekten gelir; sınırı yalnız kötüye kullanım zorlar).
 */
export function boardAudioBudget(lines: number): number {
  return Math.min(lines, BOARD_AUDIO_MAX_LINES) * 2 + 6;
}

type Claims = { uid: string; bid: string; rid?: string; exp: number; h: Record<string, string> };

function key(): string | null {
  return env.APP_SECRET || env.SUPABASE_SECRET_KEY || null;
}

function sign(payload: string, k: string): string {
  return createHmac("sha256", k).update(`board-audio:${payload}`).digest("base64url");
}

export function speechHash(text: string): string {
  return createHash("sha256").update(text.normalize("NFC")).digest("hex").slice(0, 16);
}

export function createBoardToken(
  userId: string,
  boardId: string,
  speech: readonly BoardSpeech[],
  now = Date.now(),
  /** K1: yeni tarifede (credit_tariff_v2) 40 satır. */
  maxLines: number = BOARD_AUDIO_MAX_LINES,
  /** Yalnız doğrulanmış tahta kaydının gider bağlantısı. Yetki veya ödeme kararı vermez. */
  reservationId?: string,
): string | null {
  const k = key();
  if (!k) return null;
  const h: Record<string, string> = {};
  for (const line of speech.slice(0, Math.min(maxLines, BOARD_AUDIO_MAX_LINES))) h[line.id] = speechHash(line.text);
  const payload = Buffer.from(JSON.stringify({ uid: userId, bid: boardId, rid: reservationId, exp: now + BOARD_TOKEN_TTL_MS, h } satisfies Claims)).toString("base64url");
  return `${payload}.${sign(payload, k)}`;
}

/** İmzası, sahibi, tahtası ve süresi tutan belirtecin içeriği (tutmazsa null). */
function readClaims(token: string, input: { userId: string; boardId: string }, now: number): Claims | null {
  const k = key();
  if (!k || !token) return null;
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const want = Buffer.from(sign(payload, k));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  let claims: Claims;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Claims;
  } catch {
    return null;
  }
  if (claims.uid !== input.userId || claims.bid !== input.boardId || typeof claims.exp !== "number" || claims.exp < now) return null;
  if (!claims.h || typeof claims.h !== "object" || Object.keys(claims.h).length > BOARD_AUDIO_MAX_LINES) return null;
  return claims;
}

/** Doğrulanmış satırlar: yalnız belirteçteki ve metni özetiyle tutan satırlar. */
export function verifyBoardLines(
  token: string,
  input: { userId: string; boardId: string; items: readonly { id: string; text: string }[] },
  now = Date.now(),
): { id: string; text: string }[] | null {
  const claims = readClaims(token, input, now);
  if (!claims) return null;
  return input.items.filter((item) => claims.h[item.id] && claims.h[item.id] === speechHash(item.text));
}

/** Belirteçteki satır sayısı (ders başına ses sınırı için); belirteç geçersizse 0. */
export function boardTokenLineCount(token: string, input: { userId: string; boardId: string }, now = Date.now()): number {
  const claims = readClaims(token, input, now);
  return claims ? Object.keys(claims.h).length : 0;
}

export function boardAudioReservation(token: string, input: { userId: string; boardId: string }): string | undefined {
  return readClaims(token, input, Date.now())?.rid;
}
