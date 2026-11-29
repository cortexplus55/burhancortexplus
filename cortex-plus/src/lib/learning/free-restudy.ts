import { seededOrder } from "@/lib/learning/seeded-order";

/**
 * Faz 4 (19 Kasım 2026): %100 ücretsiz yeniden çalışma. Kayıtlı gövdesi olan ders, test, doğru/yanlış, kart (aralıklı
 * tekrar kartları dahil),
 * podcast ve yazılı deneme adımı yeniden açıldığında kayıttan açılır: kredi ayırma yok, kullanım kaydı yok, model ve
 * ses çağrısı yok. Yeni üretim yalnız açık istekle (`regenerate`, dersin "Farklı anlat"ı `rewrite`) ya da başka bir
 * konu seçilince (`?konu=`).
 */
export const FREE_RESTUDY_KINDS: ReadonlySet<string> = new Set([
  "lesson",
  "quiz",
  // Soru-Cevap Turu da kayıtlı çoktan seçmeli test (`generate.ts`, tür "quiz"): yolun dönen etkinliği olunca
  // "N bitmiş adımı yeniden çöz" sayacı bu adımı saymıyordu (29 Kasım 2026, P0). Sözlü sayılmaz: hakem modeli ister.
  "qa",
  "true_false",
  "flashcards",
  "spaced",
  "podcast",
  "written_exam",
]);

/**
 * Kart destesi olan adımlar: konu kartları ve aralıklı tekrar kartları. İkisinin de kayıtlı 8 kartı ücretsiz açılır;
 * yeni deste yalnız "Yeni 8 Kart Üret (8 Kredi)" ile (`FLASHCARD_GENERATE`).
 */
export const CARD_DECK_KINDS: ReadonlySet<string> = new Set(["flashcards", "spaced"]);

export const FREE_RESTUDY_PATH_LABEL = "Yolu Yeniden Çalış (Ücretsiz)";
export const SAVED_DECK_LABEL = "Kayıtlı Kart Desten (Ücretsiz Tekrar)";
export const NEW_DECK_LABEL = "Yeni 8 Kart Üret (8 Kredi)";
export const RESTUDY_STEP_LABEL = "Yeniden Çöz (Ücretsiz)";
export const RESTUDY_NEXT_LABEL = "Sıradaki Adım (Ücretsiz)";

/**
 * Serbest tekrarın sonuç notu (29 Kasım 2026): tekrar başarıyı yalnız yükseltir. Kod bunu yapar (`node/complete.ts`
 * `restudy`): kanıta yalnız doğru cevaplar yazılır, adım ve deneme puanı en yüksek bitişten okunur (`best-attempt.ts`).
 */
export const RESTUDY_RESULT_NOTE =
  "Bu tekrar başarını yalnız yükseltebilir: doğru cevapların konu hâkimiyetine eklenir, yanlışların hâkimiyetini ve " +
  "adımın puanını düşürmez; yanlışların Yanlışlar Defteri'ne ve tekrar listene düşer.";

/** Açık "inceleme / tekrar" bayrağı olmadan da kayıttan açılır mı (sunucu güvencesi). */
export function reopensSavedByDefault(input: {
  kind: string;
  nodeStatus: string | null | undefined;
  regenerate?: boolean;
  rewrite?: boolean;
  requestedTopic?: string | null;
  prefetch?: boolean;
  warm?: boolean;
  voiceSession?: boolean;
}): boolean {
  if (!FREE_RESTUDY_KINDS.has(input.kind)) return false;
  if (input.nodeStatus !== "done") return false;
  if (input.regenerate || input.rewrite || input.prefetch || input.warm || input.voiceSession) return false;
  return !input.requestedTopic?.trim();
}

export type RestudyOrder = "path" | "mixed";
export type RestudyNode = { id: string; kind: string; status: string; sortOrder: number };

/** Yeniden çalışma turu: bitmiş, kayıtlı açılabilen adımlar; yol sırasıyla ya da tohumlu karışık sırayla. */
export function restudySequence(nodes: readonly RestudyNode[], order: RestudyOrder, seed: string): string[] {
  const ids = [...nodes]
    .filter((node) => node.status === "done" && FREE_RESTUDY_KINDS.has(node.kind))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((node) => node.id);
  return order === "mixed" ? seededOrder(ids, `restudy:${seed}`) : ids;
}

/** Adres belirteci: "s" (yol sırası) ya da "k<tohum>" (karışık). */
export function restudyToken(order: RestudyOrder, seed: string): string {
  return order === "mixed" ? `k${seed}` : "s";
}

export function parseRestudyToken(token: string | null | undefined): { order: RestudyOrder; seed: string } | null {
  const value = String(token ?? "").trim();
  if (value === "s") return { order: "path", seed: "" };
  const match = /^k([a-z0-9]{4,32})$/i.exec(value);
  return match ? { order: "mixed", seed: match[1]! } : null;
}

export function restudyNodeHref(prepId: string, nodeId: string, token: string): string {
  return `/deneme-sinavlari/${prepId}/dugum/${nodeId}?incele=1&yeniden=${encodeURIComponent(token)}`;
}

/** Turda sıradaki adım; tur bittiyse hazırlığın değerlendirmesi (karne). */
export function nextRestudyHref(input: {
  prepId: string;
  nodes: readonly RestudyNode[];
  token: string;
  currentNodeId: string;
}): string | null {
  const parsed = parseRestudyToken(input.token);
  if (!parsed) return null;
  const sequence = restudySequence(input.nodes, parsed.order, parsed.seed);
  const at = sequence.indexOf(input.currentNodeId);
  if (at < 0) return null;
  const next = sequence[at + 1];
  return next ? restudyNodeHref(input.prepId, next, input.token) : `/deneme-sinavlari/${input.prepId}/degerlendirme`;
}
