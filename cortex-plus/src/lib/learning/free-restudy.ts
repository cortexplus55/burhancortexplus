import { seededOrder } from "@/lib/learning/seeded-order";
import { regenerateLabel } from "@/lib/learning/regenerate-copy";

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
/** Kredi tek kaynaktan (3 Aralık 2026, Merkezi Kredi): "Yeni Kartlarla Üret · 3 Kredi". */
export const NEW_DECK_LABEL = regenerateLabel("flashcards") ?? "Yeni Kartlarla Üret";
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
/**
 * `saved`: adımın kayıttan açılabilir gövdesi var mı (`restudy-nodes.ts` doldurur). `false` = yok ("Öğrendin" ile
 * atlanmış adım, gövdesi yazılmadan bitmiş kayıt); bilinmiyorsa (alan yok) adım turda sayılır.
 */
export type RestudyNode = { id: string; kind: string; status: string; sortOrder: number; saved?: boolean };

/**
 * Tura girmeyen bitmiş türler (1 Aralık 2026): yazılı deneme düğüm sayfasında kayıttan açılmaz, deneme kurulumuna
 * gider (yeni kâğıt = yeni üretim). Turun ilk adımı olunca "Karışık sırayla çöz" öğrenciyi hazırlanmamış kurulum
 * ekranına atıyor, tur da orada kopuyordu. Deneme kendi inceleme sayfasından yeniden okunur.
 */
export const RESTUDY_TOUR_SKIPPED_KINDS: ReadonlySet<string> = new Set(["written_exam"]);

/** Doğrudan çözülebilir soru/test adımları: karışık tur bunlardan biriyle başlar. */
export const RESTUDY_SOLVABLE_KINDS: ReadonlySet<string> = new Set(["quiz", "qa", "true_false"]);

/** Turda yeri olan adım: bitmiş, kayıttan ücretsiz açılan tür, gövdesi (biliniyorsa) kayıtlı. */
export function isRestudyTourNode(node: Pick<RestudyNode, "kind" | "status" | "saved">): boolean {
  return (
    node.status === "done" &&
    FREE_RESTUDY_KINDS.has(node.kind) &&
    !RESTUDY_TOUR_SKIPPED_KINDS.has(node.kind) &&
    node.saved !== false
  );
}

/**
 * Yeniden çalışma turu: bitmiş, kayıtlı açılabilen adımlar; yol sırasıyla ya da tohumlu karışık sırayla. Karışık
 * tur, tohumlu sıranın ilk doğrudan çözülebilir sorusu/testinden başlayacak biçimde döndürülür (adım eksilmez,
 * aynı tohum aynı sırayı verir: düğüm sayfası sıradakini aynı işlevle bulur).
 */
export function restudySequence(nodes: readonly RestudyNode[], order: RestudyOrder, seed: string): string[] {
  const tour = [...nodes].filter(isRestudyTourNode).sort((a, b) => a.sortOrder - b.sortOrder);
  const ids = tour.map((node) => node.id);
  if (order !== "mixed") return ids;
  const mixed = seededOrder(ids, `restudy:${seed}`);
  const kindOf = new Map(tour.map((node) => [node.id, node.kind]));
  const first = mixed.findIndex((id) => RESTUDY_SOLVABLE_KINDS.has(kindOf.get(id) ?? ""));
  return first > 0 ? [...mixed.slice(first), ...mixed.slice(0, first)] : mixed;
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
