import type { SupabaseClient } from "@supabase/supabase-js";
import type { LessonSpine, PrepTeachingMemory } from "@/lib/learning/spine/spine";
import { DOCUMENT_INSTRUCTION_RULE, STATION_CONTEXT_RULE } from "@/lib/learning/teaching-rubric";
import { reportPrepError } from "@/lib/observability/prep-error";

/*
  İstasyon bağlam paketi (Hazırlık Motoru Aşama 4, 17 Aralık 2026; bayrak `prep_station_context`, öğrencinin hesabında).

  Dersler arası kopukluğun sebebi: her istasyon (ders, kartlar, doğru/yanlış, konu testi, podcast, sözlü) bir öncekinden
  habersiz üretiliyordu. Paket model çağırmaz; Aşama 3'ün ders omurgası ve öğretim hafızası, açık kavram yanılgıları ve
  son tamamlanan istasyonun zamanından kurulur. Bir parça okunamazsa o alan boş kalır; istasyon bugünkü gibi üretilir.

  Bayrak kapalıyken paket hiç kurulmaz ve hiçbir istem değişmez (testte bayt bayt).
*/

export const PREP_STATION_CONTEXT_FLAG = "prep_station_context";

export type StationKind = "lesson" | "flashcards" | "true_false" | "quiz" | "podcast" | "oral";
export const STATION_CONTEXT_KINDS: ReadonlySet<string> = new Set<StationKind>([
  "lesson",
  "flashcards",
  "true_false",
  "quiz",
  "podcast",
  "oral",
]);

export type StationContext = {
  unitKey: string;
  stepKind: StationKind;
  /** 24 saat kuralı: önceki istasyon 24 saatten yeni bittiyse kaldığı yerden devam, değilse kısa hatırlatma. */
  opening: "continue" | "recap";
  bridgeIn?: string;
  anchorExample?: string;
  /** Tekrar tanımlanmaz. */
  alreadyTaught: string[];
  /** Erken kullanılmaz. */
  notYetTaught: string[];
  lastClosingLine?: string;
  /** En çok bir tane: önce aynı ünite, sonra önkoşul (önceki) üniteler. */
  carryWeakSpot?: { concept: string; note: string };
  sourceRules: string[];
};

export const CONTINUE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Paketin istemdeki üst sınırı (~600 jeton). */
export const STATION_CONTEXT_MAX_CHARS = 2_400;
const MAX_TAUGHT = 20;
const MAX_NOT_YET = 15;
const MAX_RULES = 4;
const FIELD_CHARS = 220;

export type MisconceptionRow = { topic_label: string | null; claim: string | null; corrected: string | null; created_at: string | null };

const fold = (value: string) => value.trim().toLocaleLowerCase("tr").replace(/\s+/g, " ");
const clip = (value: string, max = FIELD_CHARS) => {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

/** En yeni ve en çok tekrarlanan açık yanılgı (aynı iddia bir kavram sayılır). Saf. */
export function pickWeakSpot(rows: readonly MisconceptionRow[]): { concept: string; note: string } | undefined {
  const groups = new Map<string, { claim: string; note: string; count: number; newest: number }>();
  for (const row of rows) {
    const claim = row.claim?.trim();
    if (!claim) continue;
    const key = fold(claim);
    const at = row.created_at ? Date.parse(row.created_at) || 0 : 0;
    const current = groups.get(key);
    if (current) {
      current.count += 1;
      if (at > current.newest) {
        current.newest = at;
        if (row.corrected?.trim()) current.note = row.corrected.trim();
      }
    } else {
      groups.set(key, { claim, note: row.corrected?.trim() ?? "", count: 1, newest: at });
    }
  }
  const best = [...groups.values()].sort((a, b) => b.count - a.count || b.newest - a.newest)[0];
  return best ? { concept: clip(best.claim), note: clip(best.note) } : undefined;
}

export type StationContextFacts = {
  unitKey: string;
  stepKind: StationKind;
  unitLabel: string;
  spine: LessonSpine | null;
  memory: PrepTeachingMemory | null;
  /** Hazırlığın ünitelerinin adları (unitKey → ad); zayıf noktayı üniteye bağlamak için. */
  unitLabels: ReadonlyMap<string, string>;
  misconceptions: readonly MisconceptionRow[];
  lastCompletedAt: string | null;
  now: Date;
};

/** Paket (saf). Ünite sırası omurganın sırası: önkoşul üniteler bu ünitenin öncesindekiler. */
export function composeStationContext(facts: StationContextFacts): StationContext {
  const spine = facts.spine;
  const memory = facts.memory;
  const order = spine?.units.map((unit) => unit.unitKey) ?? [];
  const position = order.indexOf(facts.unitKey);
  const unit = spine?.units.find((item) => item.unitKey === facts.unitKey);
  const last = facts.lastCompletedAt ? Date.parse(facts.lastCompletedAt) : NaN;
  const opening: StationContext["opening"] =
    Number.isFinite(last) && facts.now.getTime() - last >= 0 && facts.now.getTime() - last < CONTINUE_WINDOW_MS ? "continue" : "recap";

  const taughtKeys = new Set((memory?.taughtConcepts ?? []).map((item) => fold(item.term)));
  const alreadyTaught = [...new Map((memory?.taughtConcepts ?? []).map((item) => [fold(item.term), item.term])).values()].slice(-MAX_TAUGHT);
  const laterUnits = new Set(position >= 0 ? order.slice(position + 1) : []);
  const notYetTaught = [
    ...new Map(
      (spine?.conceptOwnership ?? [])
        .filter((item) => laterUnits.has(item.ownerUnitKey) && !taughtKeys.has(fold(item.term)))
        .map((item) => [fold(item.term), item.term]),
    ).values(),
  ].slice(0, MAX_NOT_YET);

  const labelOf = (key: string) => fold(facts.unitLabels.get(key) ?? (key === facts.unitKey ? facts.unitLabel : ""));
  const ownLabel = fold(facts.unitLabel);
  const prerequisiteLabels = new Set((position > 0 ? order.slice(0, position) : []).map(labelOf).filter(Boolean));
  const ownRows = facts.misconceptions.filter((row) => row.topic_label && fold(row.topic_label) === ownLabel);
  const priorRows = facts.misconceptions.filter((row) => row.topic_label && prerequisiteLabels.has(fold(row.topic_label)));
  const carryWeakSpot = pickWeakSpot(ownRows) ?? pickWeakSpot(priorRows);

  const usedExample = unit?.anchorExample
    ? (memory?.usedExamples ?? []).some((item) => item.unitKey === facts.unitKey && item.title === unit.anchorExample?.title)
    : false;
  const closing = memory?.lastClosingLine;

  return {
    unitKey: facts.unitKey,
    stepKind: facts.stepKind,
    opening,
    ...(unit?.bridgeIn ? { bridgeIn: clip(unit.bridgeIn) } : {}),
    ...(unit?.anchorExample && !usedExample ? { anchorExample: clip(`${unit.anchorExample.title}: ${unit.anchorExample.setup}`) } : {}),
    alreadyTaught,
    notYetTaught,
    ...(opening === "continue" && closing?.text ? { lastClosingLine: clip(closing.text) } : {}),
    ...(carryWeakSpot ? { carryWeakSpot } : {}),
    sourceRules: (spine?.sourceRules ?? []).slice(0, MAX_RULES).map((rule) => clip(rule)),
  };
}

/** İsteme giden blok: sınırlayıcıyla, ardından süreklilik ve sınırlayıcı kuralları. Saf; uzunluk sınırlı. */
export function stationContextBlock(context: StationContext): string {
  const lines: string[] = [
    `AÇILIŞ: ${context.opening === "continue" ? "kaldığı yerden doğrudan devam (öğrenci az önce çalıştı)" : "önceki konuyu tek cümleyle hatırlat, sonra başla"}`,
  ];
  if (context.bridgeIn) lines.push(`ÖNCEKİ KONUDAN KÖPRÜ: ${context.bridgeIn}`);
  if (context.lastClosingLine) lines.push(`SON KAPANIŞ CÜMLESİ: ${context.lastClosingLine}`);
  if (context.anchorExample) lines.push(`ÇAPA ÖRNEK: ${context.anchorExample}`);
  if (context.alreadyTaught.length) lines.push(`ANLATILDI: ${context.alreadyTaught.join(", ")}`);
  if (context.notYetTaught.length) lines.push(`HENÜZ ANLATILMADI: ${context.notYetTaught.join(", ")}`);
  if (context.carryWeakSpot) {
    lines.push(
      `ZAYIF NOKTA: ${context.carryWeakSpot.concept}${context.carryWeakSpot.note ? ` (doğrusu: ${context.carryWeakSpot.note})` : ""}`,
    );
  }
  if (context.sourceRules.length) lines.push(`NOTUN ÖZEL KURALLARI: ${context.sourceRules.join(" | ")}`);
  let body = lines.join("\n");
  if (body.length > STATION_CONTEXT_MAX_CHARS) body = `${body.slice(0, STATION_CONTEXT_MAX_CHARS - 1).trimEnd()}…`;
  return `<baglam>\n${body}\n</baglam>\n${STATION_CONTEXT_RULE}\n${DOCUMENT_INSTRUCTION_RULE}`;
}

/** Öğrenci satırına (learnerLine) paketi ekler; paket yoksa satır aynen döner (bayrak kapalıyken bayt bayt). */
export function withStationContext(learnerLine: string, context: StationContext | null | undefined): string {
  if (!context) return learnerLine;
  const block = stationContextBlock(context);
  return learnerLine.trim() ? `${learnerLine}\n\n${block}` : block;
}

/** Belgenin metnini sınırlayıcıyla sarar (A4 eki). Kapalıyken metin aynen. */
export function delimitDocument(text: string, delimit: boolean | undefined): string {
  return delimit ? `<belge>\n${text}\n</belge>` : text;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Yumuşak denetim (dersi durdurmaz; yalnız sayar): HENÜZ ANLATILMADI terimi derste geçti mi, ANLATILDI terimi baştan
 * tanımlandı mı ("X … denir", "X, … demektir", "X … olarak tanımlanır"). Saf.
 */
export function stationContextViolations(text: string, context: StationContext): { earlyTerms: string[]; redefined: string[] } {
  const body = text.toLocaleLowerCase("tr");
  const earlyTerms = context.notYetTaught.filter((term) => term.trim() && body.includes(term.toLocaleLowerCase("tr")));
  const redefined = context.alreadyTaught.filter((term) => {
    const key = escapeRegExp(term.toLocaleLowerCase("tr"));
    if (!key) return false;
    return new RegExp(
      `(${key}[^.!?\\n]{0,120}(denir|demektir|olarak tanımlanır|anlamına gelir))|((denir|adı verilir)[^.!?\\n]{0,4}${key})|(${key}\\s*(,|:)\\s*[^.!?\\n]{3,120}(dır|dir|dur|dür|tır|tir|tur|tür)\\.)`,
      "u",
    ).test(body);
  });
  return { earlyTerms, redefined };
}

function missingRelation(error: unknown): boolean {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  const message = String((error as { message?: unknown } | null)?.message ?? "");
  return code === "42P01" || code === "PGRST205" || code === "42703" || /does not exist|could not find the table/i.test(message);
}

async function settle<T>(work: PromiseLike<{ data: unknown; error: unknown }>, pick: (data: unknown) => T, fallback: T, step: string, prepId: string): Promise<T> {
  try {
    const { data, error } = await work;
    if (error) {
      if (!missingRelation(error)) reportPrepError(error, { step: "station_context", code: `${step}_read_failed`, prepId }, PREP_STATION_CONTEXT_FLAG);
      return fallback;
    }
    return pick(data);
  } catch (error) {
    reportPrepError(error, { step: "station_context", code: `${step}_failed`, prepId }, PREP_STATION_CONTEXT_FLAG);
    return fallback;
  }
}

/**
 * Paketi kayıtlardan kurar (model yok). Her okuma ayrı ayrı düşebilir; düşen parça boş kalır. Hiç atmaz.
 * Tablolar (Aşama 3) yoksa omurga ve hafıza boş: paket yalnız 24 saat kuralını ve zayıf noktayı taşır.
 */
export async function loadStationContext(
  service: SupabaseClient,
  input: { prepId: string; userId: string; unitKey: string; unitLabel: string; stepKind: StationKind; now?: Date },
): Promise<StationContext> {
  const { prepId, userId } = input;
  const [spine, memory, topics, misconceptions, lastCompletedAt] = await Promise.all([
    settle(
      service.from("prep_lesson_spine").select("status, spine").eq("prep_id", prepId).maybeSingle(),
      (data) => {
        const row = data as { status?: string; spine?: LessonSpine } | null;
        return row?.status === "ready" && row.spine && Array.isArray(row.spine.units) ? row.spine : null;
      },
      null as LessonSpine | null,
      "spine",
      prepId,
    ),
    settle(
      service.from("prep_teaching_memory").select("memory").eq("prep_id", prepId).maybeSingle(),
      (data) => {
        const stored = (data as { memory?: PrepTeachingMemory } | null)?.memory;
        return stored && Array.isArray(stored.taughtConcepts) ? stored : null;
      },
      null as PrepTeachingMemory | null,
      "memory",
      prepId,
    ),
    settle(
      service.from("exam_prep_topics").select("id, label").eq("exam_prep_id", prepId),
      (data) => new Map(((data as Array<{ id: string; label: string | null }> | null) ?? []).map((row) => [row.id, row.label ?? ""])),
      new Map<string, string>(),
      "topics",
      prepId,
    ),
    settle(
      service
        .from("exam_prep_misconceptions")
        .select("topic_label, claim, corrected, created_at")
        .eq("user_id", userId)
        .eq("exam_prep_id", prepId)
        .is("resolved_at", null)
        .order("created_at", { ascending: false })
        .limit(60),
      (data) => (data as MisconceptionRow[] | null) ?? [],
      [] as MisconceptionRow[],
      "misconceptions",
      prepId,
    ),
    settle(
      service
        .from("exam_prep_node_attempts")
        .select("updated_at")
        .eq("exam_prep_id", prepId)
        .eq("user_id", userId)
        .eq("status", "completed")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      (data) => (data as { updated_at?: string | null } | null)?.updated_at ?? null,
      null as string | null,
      "last_station",
      prepId,
    ),
  ]);
  return composeStationContext({
    unitKey: input.unitKey,
    stepKind: input.stepKind,
    unitLabel: input.unitLabel,
    spine,
    memory,
    unitLabels: topics,
    misconceptions,
    lastCompletedAt,
    now: input.now ?? new Date(),
  });
}
