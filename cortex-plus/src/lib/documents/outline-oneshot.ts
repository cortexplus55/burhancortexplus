/**
 * One-shot study outline: one model call over the whole material returns
 * units→topics + learning path (teacher + student perspectives).
 *
 * Routing (27 Ekim 2026): every document, whatever its page count, is read by
 * the strong model (gpt-6-luna). The old "≤12 pages → gpt-4o-mini" shortcut
 * collapsed multi-heading units into one topic. Validation still drops bad
 * topics; a draft that keeps nothing goes to the fallback model and then one
 * repair pass over the cited pages only. Total failure → empty retryable
 * result (no fake list).
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { generateJson, isPremiumUser } from "@/lib/ai/generate";
import { env } from "@/lib/env";
import type { OutlineUnitDraft } from "@/lib/documents/outline-clean";
import { buildGroundingFile, groundTopic, type GroundingFile } from "@/lib/documents/outline-grounding";
import { outlineOversizedTopics, oversizeRepairLines, spanTooWide, type OversizedTopic } from "@/lib/documents/outline-oversize";
import { buildPageIndexCorpus, usesPageIndex } from "@/lib/documents/outline-page-index";
import {
  buildDocumentSkeleton,
  mergeOutlinePatch,
  skeletonCoverage,
  skeletonExclusions,
  skeletonPromptBlock,
  skeletonRepairLines,
  measuredSkeletonHeadings,
  type DocumentSkeleton,
  type SkeletonCoverage,
  type SkeletonGap,
} from "@/lib/documents/outline-skeleton";
import { continuationBase } from "@/lib/documents/topic-title";
import { LIVE_MODELS } from "@/lib/ai/model-retirement";
import { reportPrepError } from "@/lib/observability/prep-error";

/**
 * Retired routing threshold (19 Ekim 2026: 30 → 12). 27 Ekim 2026: no longer
 * consulted. `selectOutlineModel` always returns the strong model. Kept so
 * older logs and tests can still name the old gate.
 */
export const OUTLINE_MINI_PAGE_LIMIT = 12;
/** ~100k tokens — stay under mini context with prompt margin. */
export const ONESHOT_MAX_INPUT_CHARS = 280_000;
/** gpt-4.1 1M context — whole-book corpus without splitting. */
export const ONESHOT_STRONG_MAX_CHARS = 2_500_000;
/**
 * ~700k tokens of Turkish/Latin text (~3 chars/token). Above this, one
 * gpt-4.1 call is unreliable — force-split on file/page boundaries.
 */
export const ONESHOT_FORCE_SPLIT_CHARS = 2_100_000;
/** ~1000 pages → auto-split even when char count is moderate. */
export const ONESHOT_FORCE_SPLIT_PAGES = 1000;
/** Per-part corpus budget when force-splitting a huge book. */
export const ONESHOT_FORCE_SPLIT_PART_CHARS = 350_000;
/** Force-split path may use more parts for ~1000-page books. */
export const ONESHOT_FORCE_SPLIT_MAX_PARTS = 8;
/** A whole book in one call needs far more than the 90s default. */
export const OUTLINE_CALL_TIMEOUT_MS = 240_000;
/** Silent 429/5xx/timeout attempts inside one reservation. */
export const OUTLINE_TRANSIENT_ATTEMPTS = 4;

export function outlineStandardModel(): string {
  return (
    env.OPENAI_OUTLINE_STANDARD_MODEL?.trim() ||
    env.OPENAI_STANDARD_MODEL?.trim() ||
    LIVE_MODELS.content
  );
}

export function outlineStrongModel(): string {
  return env.OPENAI_OUTLINE_LARGE_MODEL?.trim() || "gpt-6-luna";
}

/** Second model when the primary outline model keeps failing (env-configurable; 10 Aralık 2026: gpt-6.1-terra). */
export function outlineFallbackModel(): string {
  return env.OPENAI_OUTLINE_FALLBACK_MODEL?.trim() || LIVE_MODELS.strong;
}

/** Huge corpus / page count that cannot fit one reliable gpt-4.1 call. */
export function needsForceSplit(input: {
  pageCount: number;
  corpusChars: number;
}): boolean {
  return (
    input.pageCount >= ONESHOT_FORCE_SPLIT_PAGES ||
    input.corpusChars > ONESHOT_FORCE_SPLIT_CHARS
  );
}

export type OutlineModelChoice = {
  model: string;
  tier: "standard" | "strong";
  reason: "page_count" | "corpus_size" | "escalation" | "repair";
};

/**
 * Every document is mapped by the strong model. Page count used to pick
 * gpt-4o-mini for short notes; that shortcut is gone (27 Ekim 2026).
 */
export function selectOutlineModel(input: {
  pageCount: number;
  corpusChars: number;
}): OutlineModelChoice {
  const oversizedCorpus = input.corpusChars > ONESHOT_MAX_INPUT_CHARS;
  return {
    model: outlineStrongModel(),
    tier: "strong",
    reason: oversizedCorpus ? "corpus_size" : "page_count",
  };
}

const MAX_UNITS = 20;
const MAX_TOPICS_TOTAL = 40;
const MAX_TOPICS_PER_UNIT = 40;
const MAX_TITLE_CHARS = 120;
const MAX_TEXT_CHARS = 400;
/** Kayıtlı ve eski taslaklar 4 maddeye kadar okunur; yeni istem en çok 2 kısa madde ister (OUTLINE_BREVITY_RULE). */
const MAX_LIKELY_ASKED = 4;
const MAX_LIKELY_ASKED_CHARS = 160;
/** Yazara istenen sınır (31 Ekim 2026): çıktıyı kısaltan tek yer. */
export const OUTLINE_LIKELY_ASKED_ITEMS = 2;
const MAX_ID_CHARS = 40;
const MAX_PREREQS = 8;

const examWeightSchema = z.enum(["high", "medium", "low"]);

const topicSchema = z.object({
  id: z.string().trim().min(1).max(MAX_ID_CHARS).optional(),
  title: z.string().trim().min(1).max(MAX_TITLE_CHARS),
  description: z.string().trim().max(MAX_TEXT_CHARS).optional().default(""),
  whyLearn: z.string().trim().max(MAX_TEXT_CHARS).optional().default(""),
  /** 0-based index into the uploaded file list (`d1` in markers → 0). */
  fileIndex: z.number().int().min(0).optional().default(0),
  pageStart: z.number().int().positive(),
  pageEnd: z.number().int().positive(),
  examWeight: examWeightSchema.optional().default("medium"),
  likelyAsked: z
    .array(z.string().trim().min(1).max(MAX_LIKELY_ASKED_CHARS))
    .max(MAX_LIKELY_ASKED)
    .optional()
    .default([]),
  prerequisiteIds: z
    .array(z.string().trim().min(1).max(MAX_ID_CHARS))
    .max(MAX_PREREQS)
    .optional()
    .default([]),
  /** Belgede sıkışmış çekirdek alt konu. Temellendirme bu satırı düşürmez. */
  origin: z.enum(["document", "curriculum"]).optional(),
});

/** Ünitenin öğrenme basamağı (Faz 10, `UnitStage`); eski taslakta yok, yoksa sıra değişmez. */
const stageSchema = z.number().int().min(1).max(4);

const unitSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE_CHARS),
  examWeight: examWeightSchema.optional().default("medium"),
  stage: stageSchema.optional(),
  topics: z.array(topicSchema).min(1).max(MAX_TOPICS_PER_UNIT),
});

export const oneShotOutlineSchema = z.object({
  units: z.array(unitSchema).min(1).max(MAX_UNITS),
});

export type OneShotOutlineDraft = z.infer<typeof oneShotOutlineSchema>;

/** OpenAI `response_format` schema — mirrors the zod shape above. */
export const oneShotJsonSchema: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["units"],
  properties: {
    units: {
      type: "array",
      minItems: 1,
      maxItems: MAX_UNITS,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "examWeight", "stage", "topics"],
        properties: {
          title: { type: "string" },
          examWeight: { type: "string", enum: ["high", "medium", "low"] },
          stage: { type: "integer", enum: [1, 2, 3, 4] },
          topics: {
            type: "array",
            minItems: 1,
            maxItems: MAX_TOPICS_PER_UNIT,
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "id",
                "title",
                "whyLearn",
                "fileIndex",
                "pageStart",
                "pageEnd",
                "examWeight",
                "likelyAsked",
                "prerequisiteIds",
                "origin",
              ],
              properties: {
                id: { type: "string" },
                title: { type: "string" },
                whyLearn: { type: "string" },
                fileIndex: { type: "integer", minimum: 0 },
                pageStart: { type: "integer", minimum: 1 },
                pageEnd: { type: "integer", minimum: 1 },
                examWeight: { type: "string", enum: ["high", "medium", "low"] },
                likelyAsked: {
                  type: "array",
                  maxItems: OUTLINE_LIKELY_ASKED_ITEMS,
                  items: { type: "string" },
                },
                prerequisiteIds: {
                  type: "array",
                  maxItems: MAX_PREREQS,
                  items: { type: "string" },
                },
                origin: { type: "string", enum: ["document", "curriculum"] },
              },
            },
          },
        },
      },
    },
  },
};

export type MaterialFileCorpus = {
  fileName: string;
  /** `headings`: sayfa çözümlemesinin başlıkları; geniş konu kapısı okur (yoksa metinden çıkarılır). */
  pages: { pageNumber: number; text: string; headings?: string[] }[];
  /**
   * 0-based index in the whole course (`d1` → 0). Split parts keep it so a
   * part holding the second file still says [d2 s.N].
   */
  fileIndex?: number;
};

/** Page text lookup key — pages repeat across files, page numbers do not. */
export function pageKey(fileIndex: number, page: number): string {
  return `${fileIndex}:${page}`;
}

/** Number keys are the legacy single-file form and still resolve. */
export type PageTextMap = Map<string, string> | Map<number, string>;

export function buildMaterialCorpus(files: MaterialFileCorpus[]): string {
  const parts: string[] = [];
  files.forEach((file, position) => {
    const label = `d${(file.fileIndex ?? position) + 1}`;
    parts.push(`=== Dosya ${label}: ${file.fileName} ===`);
    for (const page of file.pages) {
      const body = (page.text ?? "").replace(/\s+/g, " ").trim();
      if (!body) continue;
      parts.push(`[${label} s.${page.pageNumber}] ${body}`);
    }
  });
  return parts.join("\n");
}

/** Corpus restricted to the given page references — used by the repair pass. */
export function buildCitedPagesCorpus(
  files: MaterialFileCorpus[],
  refs: { fileIndex: number; pageStart: number; pageEnd: number }[],
): string {
  const wanted = new Map<number, Set<number>>();
  for (const ref of refs) {
    const fileIndex = files.length === 1 ? (files[0]!.fileIndex ?? 0) : ref.fileIndex;
    if (fileIndex < 0) continue;
    const start = Math.max(1, Math.min(ref.pageStart, ref.pageEnd));
    const end = Math.max(ref.pageStart, ref.pageEnd);
    const set = wanted.get(fileIndex) ?? new Set<number>();
    for (let p = start; p <= end && p - start < 200; p += 1) set.add(p);
    wanted.set(fileIndex, set);
  }
  if (!wanted.size) return "";
  const parts: string[] = [];
  files.forEach((file, position) => {
    const fileIndex = file.fileIndex ?? position;
    const pages = wanted.get(fileIndex);
    if (!pages?.size) return;
    const label = `d${fileIndex + 1}`;
    const lines: string[] = [];
    for (const page of file.pages) {
      if (!pages.has(page.pageNumber)) continue;
      const body = (page.text ?? "").replace(/\s+/g, " ").trim();
      if (!body) continue;
      lines.push(`[${label} s.${page.pageNumber}] ${body}`);
    }
    if (!lines.length) return;
    parts.push(`=== Dosya ${label}: ${file.fileName} ===`, ...lines);
  });
  return parts.join("\n");
}

export function pageTextMapFromFiles(files: MaterialFileCorpus[]): Map<string, string> {
  const map = new Map<string, string>();
  files.forEach((file, position) => {
    for (const page of file.pages) {
      const key = pageKey(file.fileIndex ?? position, page.pageNumber);
      const prev = map.get(key) ?? "";
      const body = (page.text ?? "").trim();
      map.set(key, prev ? `${prev}\n${body}` : body);
    }
  });
  return map;
}

/** Highest valid page number per file — the bound page refs are checked against. */
export function filePageBounds(files: MaterialFileCorpus[]): number[] {
  return files.map((file) =>
    Math.max(1, ...file.pages.map((p) => p.pageNumber).filter(Number.isFinite)),
  );
}

/**
 * Split material into parallel outline parts on file and page boundaries.
 * Never breaks mid-page. Prefers whole-file chunks when a file fits.
 * Also respects a page budget so ~1000 short OCR pages still shard.
 */
export function splitFilesForOutline(
  files: MaterialFileCorpus[],
  options?: {
    maxCharsPerPart?: number;
    maxParts?: number;
    maxPagesPerPart?: number;
  },
): MaterialFileCorpus[][] {
  const maxChars = options?.maxCharsPerPart ?? ONESHOT_FORCE_SPLIT_PART_CHARS;
  const maxParts = options?.maxParts ?? ONESHOT_FORCE_SPLIT_MAX_PARTS;
  const totalPages = files.reduce((n, f) => n + f.pages.length, 0);
  const maxPages =
    options?.maxPagesPerPart ??
    Math.max(80, Math.ceil(totalPages / maxParts));
  const parts: MaterialFileCorpus[][] = [];
  let current: MaterialFileCorpus[] = [];
  let currentChars = 0;
  let currentPages = 0;

  const flush = () => {
    if (!current.length) return;
    parts.push(current);
    current = [];
    currentChars = 0;
    currentPages = 0;
  };

  const pageChars = (page: { text: string }) =>
    (page.text ?? "").replace(/\s+/g, " ").trim().length + 24;

  const wouldExceed = (addChars: number, addPages: number) =>
    (current.length > 0 &&
      (currentChars + addChars > maxChars || currentPages + addPages > maxPages)) ||
    false;

  for (const file of files) {
    const fileHeader = 40 + file.fileName.length;
    let fileChars = fileHeader;
    for (const page of file.pages) fileChars += pageChars(page);
    const filePageCount = file.pages.length;

    // Whole file fits in the current / a fresh part.
    if (
      fileChars <= maxChars &&
      filePageCount <= maxPages &&
      !wouldExceed(fileChars, filePageCount)
    ) {
      current.push(file);
      currentChars += fileChars;
      currentPages += filePageCount;
      if (
        parts.length < maxParts - 1 &&
        (currentChars >= maxChars * 0.85 || currentPages >= maxPages)
      ) {
        flush();
      }
      continue;
    }
    if (
      fileChars <= maxChars &&
      filePageCount <= maxPages &&
      wouldExceed(fileChars, filePageCount)
    ) {
      flush();
      if (parts.length >= maxParts - 1) {
        current.push(file);
        currentChars += fileChars;
        currentPages += filePageCount;
        continue;
      }
      current.push(file);
      currentChars = fileChars;
      currentPages = filePageCount;
      continue;
    }

    // Split this file across page boundaries.
    let pageBuf: MaterialFileCorpus["pages"] = [];
    let pageBufChars = fileHeader;
    const flushPages = () => {
      if (!pageBuf.length) return;
      const addPages = pageBuf.length;
      if (wouldExceed(pageBufChars, addPages)) flush();
      current.push({ ...file, pages: pageBuf });
      currentChars += pageBufChars;
      currentPages += addPages;
      pageBuf = [];
      pageBufChars = fileHeader;
      if (
        parts.length < maxParts - 1 &&
        (currentChars >= maxChars * 0.85 || currentPages >= maxPages)
      ) {
        flush();
      }
    };
    for (const page of file.pages) {
      const add = pageChars(page);
      if (
        pageBuf.length &&
        (pageBufChars + add > maxChars || pageBuf.length + 1 > maxPages)
      ) {
        flushPages();
      }
      if (parts.length >= maxParts - 1) {
        pageBuf.push(page);
        pageBufChars += add;
        continue;
      }
      pageBuf.push(page);
      pageBufChars += add;
    }
    flushPages();
  }
  flush();

  if (parts.length > maxParts) {
    const head = parts.slice(0, maxParts - 1);
    const tail = parts.slice(maxParts - 1).flat();
    return [...head, tail];
  }
  return parts.length ? parts : [files];
}

/** One grounding index per file, built lazily and only once per validation. */
function groundingIndex(texts: PageTextMap | undefined) {
  const cache = new Map<number, GroundingFile | null>();
  return (fileIndex: number): GroundingFile | null => {
    if (!texts) return null;
    if (cache.has(fileIndex)) return cache.get(fileIndex) ?? null;
    const pages = new Map<number, string>();
    const lookup = texts as Map<string | number, string>;
    for (const [key, text] of lookup) {
      if (typeof key === "number") {
        if (fileIndex === 0) pages.set(key, text);
        continue;
      }
      const [f, p] = key.split(":").map(Number);
      if (f === fileIndex && Number.isFinite(p)) pages.set(p!, text);
    }
    const file = pages.size ? buildGroundingFile(pages) : null;
    cache.set(fileIndex, file);
    return file;
  };
}

export type OneShotValidationIssue =
  | { code: "unit_count"; units: number }
  | { code: "topic_count"; topics: number }
  | { code: "empty_title" }
  | { code: "empty_unit"; title: string }
  | { code: "duplicate_topic"; title: string }
  | {
      code: "page_range";
      title: string;
      fileIndex: number;
      pageStart: number;
      pageEnd: number;
    }
  | {
      code: "ungrounded_topic";
      title: string;
      fileIndex: number;
      pageStart: number;
      pageEnd: number;
      /** Why grounding failed (outline-grounding.ts verdict); logged per stage. */
      reason?: string;
    }
  | { code: "diger_bucket"; title: string }
  /** Not a drop: a unit with a single ungrounded topic survived under its own title. */
  | { code: "unit_rescued"; title: string }
  /** Kurtarılacak aralık tek konu için fazla geniş: birleştirme yapılmaz, onarım istenir. */
  | { code: "unit_rescue_blocked"; title: string; fileIndex: number; pageStart: number; pageEnd: number }
  /** Birden çok alt başlık tek konuya indirilmez; onarım her başlığı ayrı konu yazar. */
  | { code: "unit_split_required"; title: string; fileIndex: number; pageStart: number; pageEnd: number; topics: number };

/** Issue codes → counts, for the stage log ("ungrounded:absent_word": 12). */
export function outlineIssueCounts(issues: OneShotValidationIssue[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const issue of issues) {
    const key = issue.code === "ungrounded_topic" ? `ungrounded:${issue.reason ?? "?"}` : issue.code;
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

export type OneShotValidationOptions = {
  /** Highest valid page number per file, indexed by 0-based file index. */
  filePageCounts: number[];
  pageTexts?: PageTextMap;
};

export type OneShotValidationTarget =
  | number
  | { fileIndex: number; maxPage: number }[]
  | OneShotValidationOptions;

export type OneShotValidationResult =
  | { ok: true; normalized: OutlineUnitDraft[]; dropped: OneShotValidationIssue[] }
  | { ok: false; issues: OneShotValidationIssue[] };

function resolveValidationTarget(
  target: OneShotValidationTarget,
  pageTexts?: PageTextMap,
): { filePageCounts: number[]; pageTexts?: PageTextMap } {
  if (typeof target === "number") {
    return { filePageCounts: [Math.max(1, target)], pageTexts };
  }
  if (Array.isArray(target)) {
    const counts: number[] = [];
    for (const entry of target) {
      counts[Math.max(0, entry.fileIndex)] = Math.max(1, entry.maxPage);
    }
    for (let i = 0; i < counts.length; i += 1) {
      if (!counts[i]) counts[i] = 1;
    }
    return { filePageCounts: counts.length ? counts : [1], pageTexts };
  }
  const counts = target.filePageCounts.length ? target.filePageCounts.slice() : [1];
  return { filePageCounts: counts, pageTexts: target.pageTexts ?? pageTexts };
}

/**
 * Drop what is provably wrong, keep the rest. A single hallucinated topic must
 * not throw away a book's worth of correct ones — only an outline that keeps
 * nothing is a failure worth escalating.
 */
export function validateOneShotOutline(
  draft: OneShotOutlineDraft,
  target: OneShotValidationTarget,
  pageTexts?: PageTextMap,
): OneShotValidationResult {
  const resolved = resolveValidationTarget(target, pageTexts);
  const filePageCounts = resolved.filePageCounts;
  const groundingFor = groundingIndex(resolved.pageTexts);
  const singleFile = filePageCounts.length === 1;

  const issues: OneShotValidationIssue[] = [];
  const units = draft.units.slice(0, MAX_UNITS);
  if (draft.units.length > MAX_UNITS) {
    issues.push({ code: "unit_count", units: draft.units.length });
  }

  const seen = new Set<string>();
  const idToTitle = new Map<string, string>();
  let autoId = 0;
  for (const unit of draft.units) {
    for (const topic of unit.topics) {
      const title = topic.title.trim();
      if (!title) continue;
      const id = (topic.id?.trim() || `t${++autoId}`).slice(0, MAX_ID_CHARS);
      if (!idToTitle.has(id)) idToTitle.set(id, title);
    }
  }

  const normalized: OutlineUnitDraft[] = [];
  let kept = 0;

  for (const unit of units) {
    const unitTitle = unit.title.trim();
    if (!unitTitle) {
      issues.push({ code: "empty_title" });
      continue;
    }
    if (/^di[gğ]er\s+konular$/i.test(unitTitle)) {
      issues.push({ code: "diger_bucket", title: unitTitle });
      continue;
    }
    const topics: OutlineUnitDraft["topics"] = [];
    /** Topics of this unit that grounding dropped — the unit may survive under its own title. */
    const ungroundedInUnit: {
      fileIndex: number;
      start: number;
      end: number;
      id: string | undefined;
      why: string | undefined;
      likelyAsked: string[];
    }[] = [];
    for (const topic of unit.topics) {
      if (kept >= MAX_TOPICS_TOTAL) {
        issues.push({ code: "topic_count", topics: MAX_TOPICS_TOTAL + 1 });
        break;
      }
      const rawTitle = topic.title.trim();
      // Devam sayfasının konusu ("Hücre Zarı (devam 2)") ayrı konu değildir (31 Ekim 2026; 320 sayfalık kitapta her
      // sayfa ayrı konu oluyordu): sayfaları aynı ünitedeki ana konuya katılır, ana konu yoksa ekten arınmış adla sürer.
      const base = continuationBase(rawTitle);
      const title = base ?? rawTitle;
      if (!title) {
        issues.push({ code: "empty_title" });
        continue;
      }
      if (/^di[gğ]er\s+konular$/i.test(title)) {
        issues.push({ code: "diger_bucket", title });
        continue;
      }
      const key = title.toLocaleLowerCase("tr");
      if (seen.has(key) && !base) {
        issues.push({ code: "duplicate_topic", title });
        continue;
      }

      const rawFileIndex = Math.trunc(topic.fileIndex ?? 0);
      const fileIndex = singleFile ? 0 : rawFileIndex;
      const maxPage = filePageCounts[fileIndex];
      let start = Math.min(topic.pageStart, topic.pageEnd);
      let end = Math.max(topic.pageStart, topic.pageEnd);
      if (
        maxPage === undefined ||
        fileIndex < 0 ||
        start < 1 ||
        end > maxPage ||
        !Number.isFinite(start) ||
        !Number.isFinite(end)
      ) {
        issues.push({
          code: "page_range",
          title,
          fileIndex: rawFileIndex,
          pageStart: topic.pageStart,
          pageEnd: topic.pageEnd,
        });
        continue;
      }
      start = Math.max(1, Math.min(start, maxPage));
      end = Math.max(start, Math.min(end, maxPage));

      if (base) {
        const host = topics.find((kept) => kept.fileIndex === fileIndex && kept.title.toLocaleLowerCase("tr") === key);
        if (host) {
          const pages = new Set(host.pageNumbers);
          for (let p = start; p <= end; p += 1) pages.add(p);
          host.pageNumbers = [...pages].sort((a, b) => a - b);
          continue;
        }
        if (seen.has(key)) {
          issues.push({ code: "duplicate_topic", title });
          continue;
        }
      }

      const why =
        (topic.whyLearn || topic.description || "").trim().slice(0, MAX_TEXT_CHARS) ||
        undefined;
      const likelyAsked = [
        ...new Set((topic.likelyAsked ?? []).map((s) => s.trim()).filter(Boolean)),
      ].slice(0, MAX_LIKELY_ASKED);

      const grounding = groundingFor(fileIndex);
      const curriculum = topic.origin === "curriculum";
      const verdict = curriculum || !grounding ? null : groundTopic(grounding, { title, pageStart: start, pageEnd: end });
      if (verdict && !verdict.grounded) {
        issues.push({
          code: "ungrounded_topic",
          title,
          fileIndex,
          pageStart: start,
          pageEnd: end,
          reason: verdict.reason,
        });
        ungroundedInUnit.push({ fileIndex, start, end, id: topic.id?.trim() || undefined, why, likelyAsked });
        continue;
      }

      seen.add(key);
      kept += 1;
      const pageNumbers: number[] = [];
      for (let p = start; p <= end; p += 1) pageNumbers.push(p);
      const prerequisiteTitles = [
        ...new Set(
          (topic.prerequisiteIds ?? [])
            .map((id) => idToTitle.get(id.trim()) ?? "")
            .filter((t) => t && t.toLocaleLowerCase("tr") !== key),
        ),
      ].slice(0, MAX_PREREQS);
      topics.push({
        id: topic.id?.trim() || undefined,
        title,
        sourceTitles: [title],
        fileIndex,
        pageNumbers,
        description: why,
        whyLearn: why,
        examWeight: topic.examWeight ?? "medium",
        likelyAsked,
        prerequisiteIds: topic.prerequisiteIds ?? [],
        prerequisiteTitles,
        ...(curriculum ? { origin: "curriculum" as const } : { origin: "document" as const }),
      });
    }
    if (!topics.length && ungroundedInUnit.length === 1 && kept < MAX_TOPICS_TOTAL) {
      // Birim kurtarma yalnız gerçekten tek konulu ünitede (27 Ekim 2026). Birden çok ana alt
      // başlık temellendirmede düşünce hepsi tek konuya indirilmez — o kısayol Newton/Vergi/
      // Poisson/Rüzgâr gibi üniteleri yutuyordu. Tek konu, başlığı sayfada duruyorsa kalır.
      const first = ungroundedInUnit[0]!;
      const same = ungroundedInUnit.filter((t) => t.fileIndex === first.fileIndex);
      const start = Math.min(...same.map((t) => t.start));
      const end = Math.max(...same.map((t) => t.end));
      const unitKey = unitTitle.toLocaleLowerCase("tr");
      const grounding = groundingFor(first.fileIndex);
      const filePages = filePageCounts[first.fileIndex] ?? 0;
      if (spanTooWide(end - start + 1, filePages)) {
        issues.push({ code: "unit_rescue_blocked", title: unitTitle, fileIndex: first.fileIndex, pageStart: start, pageEnd: end });
      } else if (
        grounding &&
        !seen.has(unitKey) &&
        groundTopic(grounding, { title: unitTitle, pageStart: start, pageEnd: end }).grounded
      ) {
        seen.add(unitKey);
        kept += 1;
        const pageNumbers: number[] = [];
        for (let p = start; p <= end; p += 1) pageNumbers.push(p);
        topics.push({
          id: first.id,
          title: unitTitle,
          sourceTitles: [unitTitle],
          fileIndex: first.fileIndex,
          pageNumbers,
          description: first.why,
          whyLearn: first.why,
          examWeight: unit.examWeight ?? "medium",
          likelyAsked: [...new Set(same.flatMap((t) => t.likelyAsked))].slice(0, MAX_LIKELY_ASKED),
          prerequisiteIds: [],
          prerequisiteTitles: [],
        });
        issues.push({ code: "unit_rescued", title: unitTitle });
      }
    }
    if (!topics.length) {
      if (ungroundedInUnit.length > 1) {
        const first = ungroundedInUnit[0]!;
        const same = ungroundedInUnit.filter((t) => t.fileIndex === first.fileIndex);
        const start = Math.min(...same.map((t) => t.start));
        const end = Math.max(...same.map((t) => t.end));
        const filePages = filePageCounts[first.fileIndex] ?? 0;
        if (spanTooWide(end - start + 1, filePages)) {
          issues.push({
            code: "unit_rescue_blocked",
            title: unitTitle,
            fileIndex: first.fileIndex,
            pageStart: start,
            pageEnd: end,
          });
        }
        issues.push({
          code: "unit_split_required",
          title: unitTitle,
          fileIndex: first.fileIndex,
          pageStart: start,
          pageEnd: end,
          topics: same.length,
        });
      }
      issues.push({ code: "empty_unit", title: unitTitle });
      continue;
    }
    normalized.push({
      title: unitTitle,
      examWeight: unit.examWeight ?? "medium",
      ...(asStage(unit.stage) ? { stage: asStage(unit.stage)! } : {}),
      topics,
    });
  }

  if (!kept) {
    issues.push({ code: "unit_count", units: 0 });
    return { ok: false, issues };
  }
  return { ok: true, normalized, dropped: issues };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function clampText(value: unknown, max: number): string {
  return asText(value).replace(/\s+/g, " ").trim().slice(0, max).trim();
}

function clampList(value: unknown, max: number, itemMax: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (out.length >= max) break;
    const text = clampText(item, itemMax);
    if (!text) continue;
    out.push(text);
  }
  return out;
}

function asInteger(value: unknown): number | undefined {
  const n = typeof value === "number" ? value : Number.parseInt(asText(value), 10);
  if (!Number.isFinite(n)) return undefined;
  return Math.trunc(n);
}

function asWeight(value: unknown): "high" | "medium" | "low" {
  const text = asText(value).trim().toLowerCase();
  return text === "high" || text === "low" ? text : "medium";
}

/** Öğrenme basamağı 1–4; geçersiz ya da yoksa undefined (sıra değişmez). */
export function asStage(value: unknown): 1 | 2 | 3 | 4 | undefined {
  const n = asInteger(value);
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : undefined;
}

/**
 * Soft trim before zod. A 130-character title or a fifth likelyAsked item is a
 * formatting slip, not a reason to throw away the whole map and pay for
 * another call — cut it down to the schema and let validation judge content.
 */
export function trimOneShotDraft(raw: unknown): { units: Record<string, unknown>[] } {
  const root = asRecord(raw);
  const rawUnits = Array.isArray(root?.units) ? (root.units as unknown[]) : [];
  const units: Record<string, unknown>[] = [];
  let totalTopics = 0;

  for (const rawUnit of rawUnits) {
    if (units.length >= MAX_UNITS) break;
    if (totalTopics >= MAX_TOPICS_TOTAL) break;
    const unit = asRecord(rawUnit);
    if (!unit) continue;
    const unitTitle = clampText(unit.title, MAX_TITLE_CHARS);
    if (!unitTitle) continue;

    const rawTopics = Array.isArray(unit.topics) ? (unit.topics as unknown[]) : [];
    const topics: Record<string, unknown>[] = [];
    for (const rawTopic of rawTopics) {
      if (topics.length >= MAX_TOPICS_PER_UNIT) break;
      if (totalTopics >= MAX_TOPICS_TOTAL) break;
      const topic = asRecord(rawTopic);
      if (!topic) continue;
      const title = clampText(topic.title, MAX_TITLE_CHARS);
      if (!title) continue;
      const pageStart = asInteger(topic.pageStart);
      const pageEnd = asInteger(topic.pageEnd) ?? pageStart;
      if (pageStart === undefined || pageEnd === undefined) continue;
      const id = clampText(topic.id, MAX_ID_CHARS);
      topics.push({
        ...(id ? { id } : {}),
        title,
        description: clampText(topic.description, MAX_TEXT_CHARS),
        whyLearn: clampText(topic.whyLearn, MAX_TEXT_CHARS),
        fileIndex: Math.max(0, asInteger(topic.fileIndex) ?? 0),
        pageStart: Math.max(1, pageStart),
        pageEnd: Math.max(1, pageEnd),
        examWeight: asWeight(topic.examWeight),
        likelyAsked: clampList(topic.likelyAsked, MAX_LIKELY_ASKED, MAX_LIKELY_ASKED_CHARS),
        prerequisiteIds: clampList(topic.prerequisiteIds, MAX_PREREQS, MAX_ID_CHARS),
      });
      totalTopics += 1;
    }
    if (!topics.length) continue;
    const stage = asStage(unit.stage);
    units.push({ title: unitTitle, examWeight: asWeight(unit.examWeight), ...(stage ? { stage } : {}), topics });
  }

  return { units };
}

function examContextLine(examLabel?: string | null, examDate?: string | null): string {
  const parts: string[] = [];
  if (examLabel?.trim()) parts.push(examLabel.trim());
  if (examDate?.trim()) parts.push(examDate.trim());
  if (!parts.length) return "bu sınava";
  return `"${parts.join(" / ")}" sınavına`;
}

export function fileGuideBlock(files: { fileName: string }[], bounds: number[]): string {
  if (!files.length) return "";
  const lines = files.map((file, index) => {
    const maxPage = bounds[index] ?? 1;
    return `- d${index + 1} = ${file.fileName} (sayfa 1–${maxPage}, fileIndex: ${index})`;
  });
  return `Dosyalar:\n${lines.join("\n")}`;
}

function previousOutlineBlock(previous?: OutlineUnitDraft[]): string {
  if (!previous?.length) return "";
  const summary = previous
    .map((unit) => `- ${unit.title}: ${unit.topics.map((t) => t.title).join("; ")}`)
    .join("\n");
  return `\n\nHAZIRLIKTA ZATEN OLAN KONULAR:\n${summary}\n\nBu materyal aynı derse eklenen yeni bir dosya. Yeni dosyada zaten olan bir konu geçiyorsa AYNI ADI kullan; yalnızca bu dosyada gerçekten bulunan konuları yaz. Sayfa aralıkları bu dosyanın [d? s.N] işaretlerinden gelmeli.`;
}

function tocBlockSection(tocBlock?: string | null): string {
  const text = tocBlock?.trim();
  if (!text) return "";
  return `\n\nKitabın kendi yapısı (içindekiler — başlık adlandırmasında buna uy, ama sayfa numaralarını [d? s.N] işaretlerinden doğrula):\n${text.slice(0, 6_000)}`;
}

function repairBlock(repairErrors?: string, invalidDraftJson?: string): string {
  if (!repairErrors && !invalidDraftJson) return "";
  const draftPart = invalidDraftJson
    ? `\n\nGeçersiz çıktın (aynen):\n${invalidDraftJson.slice(0, 40_000)}`
    : "";
  const issuePart = repairErrors ? `\n\nDüzeltmen gerekenler:\n${repairErrors}` : "";
  return `\n\nÖnceki çıktı geçersizdi.${draftPart}${issuePart}\n\nAşağıdaki sayfa metni YALNIZCA bu konuların alıntıladığı sayfalardır. Her konuyu bu metinle doğrula: doğrulayamadığını sil, sayfa aralığını düzelt, uydurma ekleme. Yeniden üret.`;
}

/**
 * Kısa çıktı (31 Ekim 2026, canlı ölçüm): 30 fotoğraflık notun haritası tek çağrıda 9.500 jeton çıktı yazdı
 * (normal işlemde ~90 sn): her konu için whyLearn ile aynı şeyi söyleyen bir "description" ve 2-4 uzun madde.
 * Harita yalnız iskelettir (başlık, sayfa, ağırlık, önkoşul); konunun öğretimi derste yazılır.
 */
export const OUTLINE_BREVITY_RULE =
  "- KISA YAZ: konu başına yalnız başlık, sayfa aralığı, ağırlık, tek kısa whyLearn ve en çok iki kısa likelyAsked. Konunun içeriğini, tanımını, açıklamasını ya da sayfadan alıntı YAZMA; açıklama ve öğretim derste yazılır.";

/**
 * Ünitenin öğrenme basamağı (Faz 10, 20 Kasım 2026): fotoğraf setinde ve çok belgeli kursta yol bu basamağa göre dizilir
 * (`topic-consolidation.ts`); tek düzenli belgede belgenin sırası kalır.
 */
export const OUTLINE_STAGE_RULE =
  "- Her ünite için stage (öğrenme basamağı): 1 temel kavramlar ve tanımlar, 2 ana mekanizma / kuram / yapı, 3 hesaplama / uygulama / süreç, 4 istisnalar / özel durumlar / ileri sentez. Ünite hangi basamağın önkoşuluysa o basamak; emin değilsen 2.";

/** Geniş ünite kuralı (25 Ekim 2026): yazar ve onarım turu aynı metni okur; kapı `outline-oversize.ts`. */
export const OUTLINE_GRANULARITY_RULE =
  "- GENİŞ ÜNİTE TEK KONU OLAMAZ: dosyanın sayfa/metin hacminin %15'inden fazlasını tutan ya da içinde birden fazla bağımsız alt başlık, kural/formül ailesi, tarihsel dönem, sınıflandırma veya problem/vaka tipi barındıran bölüm 2-4 ayrı konuya bölünür; her konunun sayfa aralığı ayrıktır.\n" +
  "- 1 ÜNİTE = 1 KONU YASAK: ünitede birden fazla ana alt başlık, kanun, dağılım veya test türü varsa her biri ayrı konu olur. Örnekler (ayrı konular): aynı ünitedeki iki ayrı yasa ya da kavram; bir kavram ve kendi başlığıyla duran özel durumu; her biri ayrı adla geçen dağılım, yöntem ya da test türleri; birlikte anılsa da ayrı tanımı olan olgular. Bunları ünitenin adına indirgeme.\n" +
  "- Şemsiye başlık YASAK: \"Temel Kavramlar\", \"Temel Kavramlar ve İlkeler\", \"Genel Bilgiler\" gibi bir başlık altında alt dalları yutma. Her belirgin alt başlık, mekanizma, teorem/formül grubu ya da problem/analiz türü kendi konusu olur; belgenin hiçbir ana ya da alt dalı haritanın dışında kalmaz.\n" +
  "- Kısa dosyada (9 sayfadan az) sayfa payı tek başına konu açmaz. En az üç bağımsız, içerik taşıyan alt başlık varsa konu metin/karakter payına göre 2-4 ayrı konuya bölünür; sayfa başlığı, tekrar listesi ve hata listesi konu değildir.\n" +
  "- KISA ALT BÖLÜM DE KONUDUR: belgede kendi başlığıyla duran ve kendi tanımı, kuralı, formülü ya da örnek/soru tipi olan alt bölüm 1-2 sayfa bile olsa ayrı konu olur (kendi başlığı ve tanımı olan özel durum ya da alt tür gibi); üst başlığın içinde eritilmez. Yalnız başlığı olup gövdesi olmayan etiket, çözümlü örnek ve tekrar bölümü konu değildir.\n" +
  "- NUMARALI KARDEŞ BÖLÜMLER AYRI KONUDUR: belge bölümlerini açıkça sırayla numaralamışsa (1., 2., 3. …) her numaralı bölüm, gövdesi birkaç satır olsa bile kendi konusudur; iki numaralı bölümü tek konuda birleştirme, adlarını tek konu adında uç uca ekleme. Bir bölümün içinde yeniden 1'den başlayan numaralı adım listesi bölüm değildir.\n" +
  "- DEVAM SAYFASI AYRI KONU DEĞİLDİR: \"(devam)\", \"(devamı)\", \"(devam 2)\", \"– devamı\" ya da \"(cont.)\" ekiyle süren başlık aynı başlığın konusudur; sayfaları o konuya eklenir, başlığa ek yazılmaz.";

function studentOutlinePrompt(input: {
  examLabel?: string | null;
  examDate?: string | null;
  corpus: string;
  fileGuide: string;
  maxPage: number;
  tocBlock?: string | null;
  previousOutline?: OutlineUnitDraft[];
  skeletonBlock?: string;
  repairErrors?: string;
  invalidDraftJson?: string;
}): string {
  const exam = examContextLine(input.examLabel, input.examDate);
  const guide = input.fileGuide ? `\n\n${input.fileGuide}` : "";
  return `Bu materyalle ${exam} hazırlanıyorsun. Tek JSON çıktıda İKİ bakış açısını birlikte kodla.${guide}

1) ÖĞRETMEN bakışı (sınav türü/seviyesi: ${input.examLabel?.trim() || "genel"}):
- Bu sınavda ne sorulması olası?
- Her ünite ve konu için examWeight: "high" | "medium" | "low".
- Her konu için likelyAsked: en çok ${OUTLINE_LIKELY_ASKED_ITEMS} madde, her biri en çok 8 kelime (sınavda sorulabilecek nokta). Her madde alıntılanan sayfalardaki metne dayanmalı; emin değilsen boş dizi.

2) ÖĞRENCİ bakışı:
- Bu içeriği en iyi nasıl anlarım, hangi sırayla çalışırım?
- Ünite/konu sırasını öğrenme sırasına koy (önkoşullar önce; kitap sırasından farklı olabilir).
- Konuları öğrencinin çalışacağı gibi grupla.
${OUTLINE_STAGE_RULE}
- Her konu için whyLearn: öğrenciye seslenen TEK kısa cümle (en çok 14 kelime), ne öğreneceği ve neden önemli ("… ayırt edersin", "… sınavda sık sorulur"). Birinci tekil yazma ("öğreneceğim", "bilgim" yok).
${OUTLINE_BREVITY_RULE}
- Her konuya kısa id ver (ör. "t1") ve prerequisiteIds ile önceki konu id'lerini bağla.

SERT KURAL:
- Belgedeki konu, sayfa aralığı belgedeki gerçek [d? s.N] işaretlerindendir. Olmayan sayfa uydurma.
- Belgede zaten ayrı duran konu origin "document" kalır.
- MÜFREDAT TAMAMLAMA: Belge bir çekirdek alt konuyu tek başlığa sıkıştırmış, üstünkörü geçmiş ya da hiç açmamışsa, o dersin standart akademik, MEB veya üniversite müfredatında sınavda kesin olan alt konularını ayrı konu aç ve origin "curriculum" yaz. Örnekler: devrede Kirchhoff, çevre ve düğüm, Thévenin ve Norton, maksimum güç; tarihte kuruluş, Orhan Bey, İstanbul'un fethi; biyolojide Mendel, kan grupları ve Rh, eşeye bağlı kalıtım; matematikte tam sayılar, rasyonel sayılar, cebirsel ifadeler, denklemler. Yalnız belgenin kendi dersinden. Sayı tavanı yok; haritanın toplam konu sınırı geçilmez. pageStart/pageEnd, konunun bağlandığı belgedeki başlığın gerçek sayfalarıdır.
- Sayfa işaretleri [d1 s.12] biçimindedir: d1 = birinci dosya (fileIndex 0), d2 = ikinci dosya (fileIndex 1). Konunun fileIndex'i alıntıladığın işaretle aynı dosyayı göstermeli.
- pageStart/pageEnd gerçek [d? s.N] işaretlerinden; o dosyanın sayfa aralığı dışında numara uydurma (en fazla ${input.maxPage}).
- Sayfa aralığını dar tut: bir konu 8 sayfadan genişse gerçekten o sayfaların tamamını kapsamalı.
${OUTLINE_GRANULARITY_RULE}
- Kitabın/dosyaların kendi yapısını (içindekiler, bölüm başlıkları) dikkate al ama logolar, seri adları, sayfa üstbilgileri, soru numaraları, şıklar, OCR bozukluklarını konu yapma.
- Konu başlığı içeriği adlandırır, materyalin biçimini değil: "Kartı", "Eşleştirme Kartı", "Şeması", "Tablosu", "Fotoğrafı", "Özet Notu" yazma. Bir dosya (fotoğraf, kart, şema, test sayfası) başka dosyada anlatılan bir konuyu tekrar ediyorsa ayrı konu açma; o konu tek kalır, fileIndex'i konuyu en çok anlatan dosya olur.
- "Diğer Konular" kovası EKLEME. Ünite 1–${MAX_UNITS}, toplam konu ≤${MAX_TOPICS_TOTAL}.

JSON: {"units":[{"title":string,"examWeight":"high|medium|low","stage":1|2|3|4,"topics":[{"id":string,"title":string,"whyLearn":string,"fileIndex":number,"pageStart":number,"pageEnd":number,"examWeight":"high|medium|low","likelyAsked":string[],"prerequisiteIds":string[],"origin":"document|curriculum"}]}]}${tocBlockSection(input.tocBlock)}${input.skeletonBlock ?? ""}${previousOutlineBlock(input.previousOutline)}

Materyal:
${input.corpus}${repairBlock(input.repairErrors, input.invalidDraftJson)}`;
}

const SCHEMA_HINT =
  'JSON: {"units":[{"title":string,"examWeight":"high|medium|low","stage":1|2|3|4,"topics":[{"id":string,"title":string,"whyLearn":string,"fileIndex":number,"pageStart":number,"pageEnd":number,"examWeight":"high|medium|low","likelyAsked":string[0-2],"prerequisiteIds":string[]}]}]}. ' +
  `Öğretmen+öğrenci bakışı. Uydurma yok — her konu alıntılanan sayfa metnine dayanır. fileIndex 0 tabanlı (d1→0). 1–${MAX_UNITS} ünite, ≤${MAX_TOPICS_TOTAL} konu. Diğer Konular yok. Öğrenme sırası (önkoşul önce).`;

type OutlinePromptInput = {
  examLabel?: string | null;
  examDate?: string | null;
  tocBlock?: string | null;
  previousOutline?: OutlineUnitDraft[];
  /** Belgenin kendi başlıkları (`skeletonPromptBlock`); büyük kitabın parçalarına gitmez. */
  skeletonBlock?: string;
};

/** Mevcut haritanın kısa dökümü: onarım bağlamı, değiştirilmesi istenmez. */
function currentMapBlock(units: OutlineUnitDraft[]): string {
  return units
    .map((unit) => {
      const topics = unit.topics.map((topic) => {
        const pages = topic.pageNumbers.length
          ? ` [d${(topic.fileIndex ?? 0) + 1} s.${Math.min(...topic.pageNumbers)}-${Math.max(...topic.pageNumbers)}]`
          : "";
        return `${topic.title}${pages}`;
      });
      return `- ${unit.title}: ${topics.join("; ")}`;
    })
    .join("\n");
}

/**
 * Yutulan başlık onarımı (Paket I): model yalnız haritada ayrı konu olmayan bölümleri okur ve onlar için
 * konu yazar; haritanın geri kalanı olduğu gibi kalır. Kural `OUTLINE_GRANULARITY_RULE` ile aynı.
 */
export function skeletonPatchPrompt(input: {
  examLabel?: string | null;
  examDate?: string | null;
  fileGuide: string;
  units: OutlineUnitDraft[];
  gaps: readonly SkeletonGap[];
  corpus: string;
}): string {
  const exam = examContextLine(input.examLabel, input.examDate);
  const guide = input.fileGuide ? `\n\n${input.fileGuide}` : "";
  return `Bu materyalle ${exam} hazırlanıyorsun. Aşağıdaki konu haritası belgenin kendi başlığıyla duran bazı bölümlerini ayrı konu olarak açmamış.${guide}

YUTULAN BAŞLIKLAR — AYRI KONU YAZ:
${skeletonRepairLines(input.gaps)}

KURAL:
- Haritanın geri kalanına DOKUNMA; yalnız yukarıdaki bölümler için konu yaz. Bölüm başına bir konu.
- Başlık belgedeki başlığa dayanır (numarasız, tek başına okununca anlaşılır); uydurma ekleme.
- pageStart/pageEnd yalnız o bölümün [d? s.N] sayfaları; fileIndex o bölümün dosyası (d1 → 0).
- Konuyu koyacağın ünitenin adını unit title olarak yaz: uyuyorsa mevcut ünite adlarından birini AYNEN kullan.
- Bölümün kendi tanımı, kuralı, formülü ya da örnek/soru tipi yoksa (yalnız etiket, çözümlü örnek, tekrar) o bölüm için konu yazma.
${OUTLINE_GRANULARITY_RULE.split("\n").filter((line) => line.includes("KISA ALT BÖLÜM")).join("\n")}

MEVCUT HARİTA (bağlam; değiştirme, tekrar yazma):
${currentMapBlock(input.units)}

JSON: {"units":[{"title":string,"examWeight":"high|medium|low","stage":1|2|3|4,"topics":[{"id":string,"title":string,"whyLearn":string,"fileIndex":number,"pageStart":number,"pageEnd":number,"examWeight":"high|medium|low","likelyAsked":string[],"prerequisiteIds":string[],"origin":"document"}]}]}

Materyal (yalnız bu bölümlerin sayfaları):
${input.corpus}`;
}

export type OutlineCallResult = {
  draft: OneShotOutlineDraft | null;
  /** Pending (deferred) reservation of a parsed draft — commit only if kept. */
  reservationId?: string;
  /** generateJson error when there is no draft (deadline, stalled, …). */
  error?: string;
  model: string;
};

async function callOutlineModel(input: OutlinePromptInput & {
  service: SupabaseClient;
  userId: string;
  corpus: string;
  fileGuide: string;
  maxPage: number;
  model: string;
  idempotencyKey: string;
  deadlineAt: number;
  repairErrors?: string;
  invalidDraftJson?: string;
  /** Hazır istem (yutulan başlık onarımı); yoksa harita istemi kurulur. */
  userPrompt?: string;
  /** Öğrenci kurulumda bekliyor ve hızlı işlem açık (`fastAllowedFor`). */
  fast?: boolean;
  /** Öğrenci kurulumda bekliyor: düşük düşünme (31 Ekim 2026). */
  urgent?: boolean;
}): Promise<OutlineCallResult> {
  try {
    const generated = await generateJson({
      service: input.service,
      userId: input.userId,
      actionCode: "STUDY_PLAN_GENERATE",
      // Konu haritası öğrencinin değil sistemin işi (3 Ekim 2026, ürün
      // sahibinin kararı): belge başına sabit DOCUMENT_PAGE_PROCESS ücreti
      // var. Ücretsiz hesabın günlük hakkı bir ders; harita onu yerse belge
      // yükleyen öğrenci hazırlığını kuramıyordu.
      chargeCredits: false,
      usageCode: "TOPIC_MAP_OUTLINE",
      isPremium: await isPremiumUser(input.service, input.userId),
      verificationMode: "schema",
      deadlineAt: input.deadlineAt,
      maxDraftAttempts: 1,
      modelOverride: input.model,
      callTimeoutMs: OUTLINE_CALL_TIMEOUT_MS,
      stream: true,
      fast: input.fast === true,
      reasoningEffort: input.urgent ? "low" : undefined,
      maxTransientAttempts: OUTLINE_TRANSIENT_ATTEMPTS,
      idempotencyKey: input.idempotencyKey,
      // Charged only when the draft ends up in the saved map.
      deferCommit: true,
      responseFormat: {
        type: "json_schema",
        json_schema: { name: "study_outline", strict: true, schema: oneShotJsonSchema },
      },
      schemaHint: SCHEMA_HINT,
      userPrompt: input.userPrompt ?? studentOutlinePrompt({
        examLabel: input.examLabel,
        examDate: input.examDate,
        corpus: input.corpus,
        fileGuide: input.fileGuide,
        maxPage: input.maxPage,
        tocBlock: input.tocBlock,
        previousOutline: input.previousOutline,
        skeletonBlock: input.skeletonBlock,
        repairErrors: input.repairErrors,
        invalidDraftJson: input.invalidDraftJson,
      }),
      parse: (raw) => {
        const parsed = oneShotOutlineSchema.safeParse(trimOneShotDraft(raw));
        return parsed.success ? parsed.data : null;
      },
    });
    if (generated.ok && generated.data) {
      return { draft: generated.data, reservationId: generated.reservationId, model: input.model };
    }
    return { draft: null, error: generated.ok ? "empty" : generated.error, model: input.model };
  } catch (error) {
    reportPrepError(error, { step: "outline", code: "outline_generation_failed", extra: { model: input.model } });
    return { draft: null, error: "generation_failed", model: input.model };
  }
}

export function fnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/**
 * Time a call needs, from its input size (~3 chars per token). A call is only
 * started when the round has at least this much left; otherwise the stage is
 * checkpointed and the next round starts it with a full budget.
 */
export function estimateOutlineCallMs(promptChars: number): number {
  const tokens = promptChars / 3;
  if (tokens <= 15_000) return 60_000;
  if (tokens <= 60_000) return 100_000;
  if (tokens <= 200_000) return 150_000;
  return 200_000;
}

/** Everything about the course material the outline stages need. */
export type OutlineMaterial = {
  files: MaterialFileCorpus[];
  corpus: string;
  bounds: number[];
  maxPage: number;
  /** Pages summed across every file — routing reads this, not one file. */
  pageCount: number;
  fileGuide: string;
  validation: OneShotValidationOptions;
  routed: OutlineModelChoice;
  /** Huge corpus → parallel parts on file/page boundaries, then one merge. */
  parts: MaterialFileCorpus[][] | null;
  /** 100+ sayfa: model ham metin değil sayfa dizini okur (`outline-page-index.ts`). */
  indexed: boolean;
  contentHash: string;
  /** Belgenin kendi başlıkları ve bölüm sayfaları (modelsiz, `outline-skeleton.ts`). */
  skeleton: DocumentSkeleton;
  /** Belgenin "kapsam dışı / finalde yok" dediği başlıklar. */
  exclusions: string[];
};

export function prepareOutlineMaterial(input: MaterialFileCorpus[]): OutlineMaterial {
  const files = input.map((file, fileIndex) => ({ ...file, fileIndex }));
  const fullCorpus = buildMaterialCorpus(files);
  const bounds = filePageBounds(files);
  const pageCount = files.reduce((total, file) => total + file.pages.length, 0);
  const indexed = usesPageIndex(pageCount);
  const corpus = indexed ? buildPageIndexCorpus(files) : fullCorpus;
  const split = needsForceSplit({ pageCount, corpusChars: corpus.length });
  const parts = split ? splitFilesForOutline(files) : null;
  return {
    files,
    corpus,
    bounds,
    maxPage: Math.max(1, ...bounds),
    pageCount,
    fileGuide: fileGuideBlock(files, bounds),
    validation: { filePageCounts: bounds, pageTexts: pageTextMapFromFiles(files) },
    routed: selectOutlineModel({ pageCount, corpusChars: corpus.length }),
    indexed,
    parts: parts && parts.length > 1 ? parts : null,
    contentHash: fnv1a(fullCorpus),
    skeleton: buildDocumentSkeleton(files),
    exclusions: skeletonExclusions(files),
  };
}

/** Haritanın başlık düzeyindeki kapsamı (iskelete göre). */
export function outlineSkeletonCoverage(
  candidate: OutlineCandidate | null | undefined,
  material: Pick<OutlineMaterial, "skeleton" | "exclusions" | "files">,
): SkeletonCoverage | null {
  if (!candidate) return null;
  return skeletonCoverage(material.skeleton, candidate.units, {
    exclusions: material.exclusions,
    singleFile: material.files.length === 1,
  });
}

/** Yutulan başlık var ve haritada yer var: onarım (patch) turu açılır. */
function needsPatch(candidate: OutlineCandidate | null | undefined, material: OutlineMaterial): boolean {
  if (!candidate || candidate.kept >= MAX_TOPICS_TOTAL) return false;
  return (outlineSkeletonCoverage(candidate, material)?.gaps.length ?? 0) > 0;
}

/** `patch`: yalnız yutulan başlıkların bölümlerine bakan onarım (Paket I); haritanın geri kalanı kalır. */
export type OutlineStage = "first" | "escalate" | "repair" | "fallback" | "merge" | "patch";

/** A validated map candidate and the reservations that produced it. */
export type OutlineCandidate = {
  units: OutlineUnitDraft[];
  kept: number;
  proposed: number;
  dropped: number;
  model: string;
  reservationIds: string[];
};

/** Serializable progress between rounds (lives in the job meta). */
export type OutlineProgress = {
  stage: OutlineStage;
  /** Last draft, for the repair stage (sent back with its errors). */
  draft?: OneShotOutlineDraft;
  draftModel?: string;
  /** Best usable map so far; kept if a later stage does worse. */
  best?: OutlineCandidate;
  /** Force-split part drafts (null = still to do). */
  parts?: ({ draft: OneShotOutlineDraft; reservationId?: string } | null)[];
  /** Repair runs on the fallback model when the strong model is down. */
  viaFallback?: boolean;
};

/**
 * What this stage's model call produced, for the `outline_stage` log. 18 Ekim
 * 2026'da canlıda 30 sayfalık bir not 2 konuya düştü ve kayıtta yalnız
 * "continue" vardı: hangi taslağın kaç konu önerdiği, kaçının hangi sebeple
 * düştüğü görünmüyordu (sebep: glif numaralı metin, 34 başlığın 34'ü
 * "absent_word").
 */
export type OutlineStepDiag = {
  model: string;
  proposed?: number;
  kept?: number;
  issues?: Record<string, number>;
  /** First dropped topics with their cited range and reason. */
  dropped?: string[];
  /** Share of the material's pages the kept topics cite. */
  coverage?: number;
  /** Başlık düzeyinde kapsam: ölçülen / temsil edilen başlık, yutulanlar, kapsam dışı sayılanlar. */
  headings?: { measured: number; represented: number; swallowed: string[]; excluded: string[] };
  error?: string;
};

function headingDiag(coverage: SkeletonCoverage | null): OutlineStepDiag["headings"] {
  if (!coverage) return undefined;
  return {
    measured: coverage.measured,
    represented: coverage.represented,
    swallowed: coverage.gaps.map((gap) => `${gap.heading} [d${gap.fileIndex + 1} s.${gap.pageStart}-${gap.pageEnd}]`),
    excluded: [...coverage.excludedHeadings, ...coverage.excludedTopics.map((item) => item.title)],
  };
}

export type OutlineStepResult =
  | {
      kind: "done";
      map: OutlineCandidate;
      /** Stage that produced the kept map ("kept" = an earlier, better draft). */
      path: OutlineStage | "kept";
      /** Refund now: parsed drafts that are not part of the kept map. */
      release: string[];
      diag?: OutlineStepDiag;
    }
  | { kind: "continue"; progress: OutlineProgress; release: string[]; failed: boolean; diag?: OutlineStepDiag }
  | { kind: "wait"; needMs: number }
  | { kind: "blocked"; error: string; release: string[] }
  /**
   * No usable map. "rejected": our validation turned down every draft of this
   * cycle — final for this attempt. "provider": the model never answered.
   */
  | { kind: "exhausted"; release: string[]; reason: "rejected" | "provider"; diag?: OutlineStepDiag };

function draftTopicCount(draft: OneShotOutlineDraft): number {
  return draft.units.reduce((n, unit) => n + unit.topics.length, 0);
}

function candidateFrom(
  draft: OneShotOutlineDraft,
  validation: OneShotValidationOptions,
  model: string,
  reservationIds: string[],
): { candidate: OutlineCandidate | null; issues: OneShotValidationIssue[] } {
  const result = validateOneShotOutline(draft, validation);
  if (!result.ok) return { candidate: null, issues: result.issues };
  const kept = result.normalized.reduce((n, unit) => n + unit.topics.length, 0);
  return {
    candidate: {
      units: result.normalized,
      kept,
      proposed: draftTopicCount(draft),
      dropped: result.dropped.length,
      model,
      reservationIds,
    },
    issues: result.dropped,
  };
}

/** Kept at least two thirds of what the model proposed. */
function goodEnough(candidate: OutlineCandidate | null): candidate is OutlineCandidate {
  return Boolean(candidate && candidate.kept * 3 >= candidate.proposed * 2);
}

/**
 * Fewest topics a readable corpus of this many pages should yield.
 *
 * 18 Ekim 2026: a 20-page trigonometry note (one heading per page, clean text
 * layer) came back from gpt-4o-mini as ONE topic in 3 s. Validation dropped
 * nothing, so 1/1 passed `goodEnough` and the student got a single-topic path
 * for the whole file while kıyas ürünü built seven from the same PDF. `goodEnough`
 * only compares kept to proposed; it cannot see that the proposal itself was
 * thin. This floor can — and mini's thin map now escalates to the strong model.
 */
export function minTopicsForPages(pageCount: number): number {
  if (pageCount <= 3) return 1;
  if (pageCount <= 8) return 2;
  return Math.min(8, Math.ceil(pageCount / 5));
}

/** Clean text that counts as one full page when judging how much a file holds. */
export const FULL_PAGE_CHARS = 1_200;

/**
 * The floor is judged on full pages of text, not the page count alone: a
 * 20-page scan with two lines per page is not a 20-page book, and a short
 * fixture must not look thin. Whichever is smaller — pages or text pages — wins.
 */
export function minTopicsForMaterial(input: { pageCount: number; corpusChars: number }): number {
  const textPages = Math.max(1, Math.round(input.corpusChars / FULL_PAGE_CHARS));
  return minTopicsForPages(Math.min(Math.max(1, input.pageCount), textPages));
}

/** A kept map too small for the material (page count and text volume). */
export function outlineTooThin(
  candidate: OutlineCandidate | null,
  material: { pageCount: number; corpusChars: number },
): boolean {
  return Boolean(candidate && candidate.kept < minTopicsForMaterial(material));
}

/**
 * Share of the material's pages that the kept topics cite (19 Ekim 2026).
 *
 * A 30-page KPSS note came back from gpt-4o-mini as the ten headings of its
 * table of contents; validation dropped three and the seven survivors all sat
 * on pages 3–11. Six topics on a 27-page corpus passed the topic floor and the
 * kept/proposed ratio, so the student got a path that stopped at "Siyasi
 * Partiler" — Yasama, Yürütme and Yargı (two thirds of the file) had no topic.
 * Topic count cannot see this; cited-page coverage can.
 */
export function outlineCoverage(candidate: OutlineCandidate | null, pageCount: number): number {
  if (!candidate || pageCount <= 0) return 0;
  const cited = new Set<string>();
  for (const unit of candidate.units) {
    for (const topic of unit.topics) {
      for (const page of topic.pageNumbers) cited.add(`${topic.fileIndex}:${page}`);
    }
  }
  return Math.min(1, cited.size / pageCount);
}

/**
 * Mini's map must cite at least this share of the pages, or the strong model looks.
 * 27 Ekim 2026'dan beri her belge güçlü modelle haritalanıyor; bu kapı yalnız eski mini yolunda
 * (`isMini`) bakıyor, güçlü modelin haritasında sayfa kapsamı hiç ölçülmüyordu (Paket I, 30 Ekim 2026'da
 * doğrulandı). Kapsam artık başlık düzeyinde ölçülüyor: `outlineSkeletonCoverage` → "patch" turu.
 */
export const MIN_MINI_COVERAGE = 0.6;
/** Coverage is judged only on material big enough for this many topics (≈11+ pages of text). */
export const COVERAGE_MIN_TOPICS = 3;

/**
 * Mini lost a chapter: on sizeable material a topic it proposed was dropped
 * because its cited pages do not carry it (mini's page numbers drift). The
 * strong model re-reads the file rather than shipping a map with a hole.
 */
export function outlineDroppedByGrounding(
  issues: OneShotValidationIssue[],
  material: { pageCount: number; corpusChars: number },
): boolean {
  if (minTopicsForMaterial(material) < COVERAGE_MIN_TOPICS) return false;
  return issues.some((issue) => issue.code === "ungrounded_topic");
}

/** Mini's map stops well before the end of a sizeable file. */
export function outlineCoverageTooLow(
  candidate: OutlineCandidate | null,
  material: { pageCount: number; corpusChars: number },
): boolean {
  if (!candidate) return false;
  if (minTopicsForMaterial(material) < COVERAGE_MIN_TOPICS) return false;
  return outlineCoverage(candidate, material.pageCount) < MIN_MINI_COVERAGE;
}

/** Geniş konular: aday haritada tek kalamayacak konular (mini ve güçlü modelde onarım ister). */
export function outlineOversized(
  candidate: OutlineCandidate | null,
  files: MaterialFileCorpus[],
): OversizedTopic[] {
  if (!candidate) return [];
  return outlineOversizedTopics(candidate.units, files);
}

/**
 * Haritanın sınırına sığan geniş konu sorunları (31 Ekim 2026). "Kısa alt bölüm de konudur" (Paket G) kuralı ancak
 * belgenin ölçülen başlıkları konu sınırına sığıyorsa ve haritada yer varsa istenir: 65 sayfalık notta 66 alt bölüm
 * vardı, sınır 40; model komşu alt bölümleri birleştirmek zorundaydı, kural her seferinde 66 sn'lik tam onarım açıyor
 * ve onarım da sağlayamıyordu. Öteki sebepler (pay, bölüm, yoğunluk) aynen.
 */
export function outlineSplitNeeds(
  candidate: OutlineCandidate | null,
  material: Pick<OutlineMaterial, "files" | "skeleton" | "exclusions">,
): OversizedTopic[] {
  const all = outlineOversized(candidate, material.files);
  if (!all.some((topic) => topic.reason === "subsection")) return all;
  const measured = measuredSkeletonHeadings(material.skeleton, material.exclusions).measured.length;
  const room = Boolean(candidate && candidate.kept < MAX_TOPICS_TOTAL) && measured <= MAX_TOPICS_TOTAL;
  return room ? all : all.filter((topic) => topic.reason !== "subsection");
}

/** Onarım talimatı: doğrulama sorunları + bölünecek geniş konular + birleştirilmeyen üniteler. */
export function outlineRepairErrors(
  issues: OneShotValidationIssue[],
  oversized: OversizedTopic[],
): string {
  const lines = issues
    .filter((issue) => issue.code !== "unit_rescue_blocked" && issue.code !== "unit_split_required")
    .map((issue) => JSON.stringify(issue));
  const blocked = issues.filter(
    (issue): issue is Extract<OneShotValidationIssue, { code: "unit_rescue_blocked" }> => issue.code === "unit_rescue_blocked",
  );
  for (const issue of blocked) {
    lines.push(
      `- "${issue.title}" ünitesi (d${issue.fileIndex + 1} s.${issue.pageStart}-${issue.pageEnd}) tek konuya birleştirilemez; konularını o sayfalardaki başlıklarla doğrulanabilir 2-4 ayrı konu olarak yeniden yaz.`,
    );
  }
  const split = issues.filter(
    (issue): issue is Extract<OneShotValidationIssue, { code: "unit_split_required" }> => issue.code === "unit_split_required",
  );
  for (const issue of split) {
    lines.push(
      `- "${issue.title}" ünitesinin ${issue.topics} alt başlığı tek konuya indirilemez (d${issue.fileIndex + 1} s.${issue.pageStart}-${issue.pageEnd}). Her ana alt başlığı ayrı konu olarak yeniden yaz.`,
    );
  }
  if (oversized.length) lines.push("GENİŞ KONULAR — BÖL:", oversizeRepairLines(oversized));
  return lines.join("\n");
}

/** First few dropped topics, for the stage log ("Yürütme [20-23] low_title_coverage"). */
export function droppedTitlesFor(issues: OneShotValidationIssue[], limit = 6): string[] {
  const out: string[] = [];
  for (const issue of issues) {
    if (out.length >= limit) break;
    if (issue.code === "ungrounded_topic") out.push(`${issue.title} [${issue.pageStart}-${issue.pageEnd}] ${issue.reason ?? "?"}`);
    else if (issue.code === "page_range") out.push(`${issue.title} [${issue.pageStart}-${issue.pageEnd}] page_range`);
    else if ("title" in issue) out.push(`${issue.title} ${issue.code}`);
  }
  return out;
}

function better(a: OutlineCandidate | undefined, b: OutlineCandidate | null | undefined) {
  if (!a) return b ?? undefined;
  if (!b) return a;
  return b.kept >= a.kept ? b : a;
}

function reservationsOf(candidate: OutlineCandidate | undefined | null): string[] {
  return candidate?.reservationIds ?? [];
}

/** The key that makes a retry of the same call reuse its reservation. */
export type OutlineKeyFor = (stage: OutlineStage, part?: number) => string;

/** Credits bookkeeping errors: re-key and retry, never switch models. */
const BOOKKEEPING_ERRORS = new Set(["operation_completed", "operation_in_progress"]);
const BLOCKING_ERRORS = new Set(["insufficient_credits", "ai_not_configured"]);

/**
 * Run exactly ONE outline stage — one long model call, or the parallel parts
 * of a huge corpus. The caller persists `progress` and calls again in the
 * next round, so a round never chains two long calls.
 *
 * first     → routed model (≤30 pages mini, else gpt-4.1) over the whole corpus
 * escalate  → gpt-4.1 when mini's draft is rejected or mini returned nothing
 * repair    → one targeted pass over the cited pages when gpt-4.1 drops too much
 * fallback  → only when gpt-4.1 itself fails at provider level
 * merge     → one call over the part outlines (huge corpora only)
 * patch     → kabul edilmiş haritada iskeletin yutulan başlıkları varsa yalnız o bölümlerin sayfalarına
 *             bir çağrı; dönen konular haritaya eklenir, geri kalanı değişmez (Paket I). Düşerse harita kalır.
 */
export async function runOutlineStep(input: OutlinePromptInput & {
  service: SupabaseClient;
  userId: string;
  material: OutlineMaterial;
  progress: OutlineProgress;
  keyFor: OutlineKeyFor;
  deadlineAt: number;
  /** Called with the idempotency keys right before the model is called. */
  onCallStart?: (keys: string[]) => Promise<void>;
  now?: () => number;
  /**
   * Hızlı işlem (31 Ekim 2026): kurulumda öğrenci haritayı bekliyor; 30 fotoğraflık notun haritası normal işlemde
   * tek çağrıda ~90 sn sürdü (9.500 jeton çıktı). Yalnız Plus/Sigma ve kurucu; sonradan eklenen materyal normal.
   */
  fast?: boolean;
  /** Öğrenci kurulumda haritayı bekliyor (hızlı işlemden bağımsız): çağrılar düşük düşünmeyle (31 Ekim 2026). */
  urgent?: boolean;
}): Promise<OutlineStepResult> {
  const now = input.now ?? Date.now;
  const { material, progress } = input;
  const strong = outlineStrongModel();
  const fallback = outlineFallbackModel();
  const prompt = {
    service: input.service,
    userId: input.userId,
    fileGuide: material.fileGuide,
    maxPage: material.maxPage,
    examLabel: input.examLabel,
    examDate: input.examDate,
    tocBlock: input.tocBlock,
    previousOutline: input.previousOutline,
    deadlineAt: input.deadlineAt,
    fast: input.fast === true,
    urgent: input.urgent === true,
    skeletonBlock: skeletonPromptBlock(material.skeleton, { exclusions: material.exclusions, maxTopics: MAX_TOPICS_TOTAL }),
  };
  const fits = (chars: number) => {
    const needMs = estimateOutlineCallMs(chars + 6_000);
    return input.deadlineAt - now() >= needMs ? null : needMs;
  };
  const best = progress.best;
  const failWith = (error: string | undefined, next: OutlineProgress, model?: string): OutlineStepResult => {
    if (error && BLOCKING_ERRORS.has(error)) {
      return { kind: "blocked", error, release: reservationsOf(best) };
    }
    return { kind: "continue", progress: next, release: [], failed: true, diag: model ? { model, error } : undefined };
  };

  // ——— Huge corpus: parallel parts, then a merge in the next round ———
  if (progress.stage === "first" && material.parts) {
    const parts = material.parts;
    const done = parts.map((_, i) => progress.parts?.[i] ?? null);
    const todo = parts.map((_, i) => i).filter((i) => !done[i]);
    const corpora = parts.map((files) => (material.indexed ? buildPageIndexCorpus(files) : buildMaterialCorpus(files)));
    const needMs = fits(Math.max(0, ...todo.map((i) => corpora[i]!.length)));
    if (needMs) return { kind: "wait", needMs };
    await input.onCallStart?.(todo.map((i) => input.keyFor("first", i + 1)));
    const results = await Promise.all(
      todo.map((i) =>
        callOutlineModel({
          ...prompt,
          corpus: `--- Parça ${i + 1}/${parts.length} ---\n${corpora[i]}`,
          skeletonBlock: undefined,
          model: strong,
          idempotencyKey: input.keyFor("first", i + 1),
        }),
      ),
    );
    let error: string | undefined;
    todo.forEach((partIndex, j) => {
      const result = results[j]!;
      if (result.draft) done[partIndex] = { draft: result.draft, reservationId: result.reservationId };
      else error ??= result.error;
    });
    if (done.every(Boolean)) {
      return { kind: "continue", progress: { stage: "merge", parts: done }, release: [], failed: false };
    }
    return failWith(error, { stage: "first", parts: done });
  }

  if (progress.stage === "merge") {
    const parts = progress.parts ?? [];
    if (!parts.length || parts.some((p) => !p)) {
      return { kind: "continue", progress: { stage: "first", parts }, release: [], failed: false };
    }
    const mergeCorpus = parts
      .map((p, i) => `=== Kısmi taslak ${i + 1} ===\n${JSON.stringify(p!.draft)}`)
      .join("\n");
    const corpus = `Aşağıdaki kısmi ünite/konu taslaklarını tek bir bütün çalışma yolunda birleştir. Metni yeniden okuma; yalnızca taslakları birleştir, yinele, sıraya koy. fileIndex ve sayfa aralıklarını taslaklardaki gibi koru. Uydurma ekleme.\n\n${mergeCorpus}`;
    const needMs = fits(corpus.length);
    if (needMs) return { kind: "wait", needMs };
    await input.onCallStart?.([input.keyFor("merge")]);
    const merged = await callOutlineModel({ ...prompt, corpus, model: strong, idempotencyKey: input.keyFor("merge") });
    if (!merged.draft) return failWith(merged.error, progress);
    const partReservations = parts.flatMap((p) => (p?.reservationId ? [p.reservationId] : []));
    const { candidate } = candidateFrom(merged.draft, material.validation, strong, [
      ...partReservations,
      ...(merged.reservationId ? [merged.reservationId] : []),
    ]);
    if (goodEnough(candidate) && !outlineSplitNeeds(candidate, material).length) {
      if (needsPatch(candidate, material)) {
        return { kind: "continue", progress: { stage: "patch", best: candidate }, release: [], failed: false };
      }
      return { kind: "done", map: candidate, path: "merge", release: [] };
    }
    return {
      kind: "continue",
      progress: { stage: "repair", draft: merged.draft, draftModel: strong, best: candidate ?? undefined },
      // Parts stay held with the merge only when the merge is kept.
      release: candidate ? [] : [...partReservations, ...(merged.reservationId ? [merged.reservationId] : [])],
      failed: false,
    };
  }

  // ——— Patch: yalnız yutulan başlıkların bölümleri; dönen konular haritaya eklenir ———
  if (progress.stage === "patch") {
    if (!best) return { kind: "exhausted", release: [], reason: "rejected" };
    const coverage = outlineSkeletonCoverage(best, material);
    const gaps = coverage?.gaps ?? [];
    if (!gaps.length || best.kept >= MAX_TOPICS_TOTAL) {
      return { kind: "done", map: best, path: "kept", release: [], diag: { model: best.model, headings: headingDiag(coverage) } };
    }
    const corpus = buildCitedPagesCorpus(
      material.files,
      gaps.map((gap) => ({ fileIndex: gap.fileIndex, pageStart: gap.pageStart, pageEnd: gap.pageEnd })),
    ).slice(0, ONESHOT_MAX_INPUT_CHARS);
    const userPrompt = skeletonPatchPrompt({
      examLabel: input.examLabel,
      examDate: input.examDate,
      fileGuide: material.fileGuide,
      units: best.units,
      gaps,
      corpus,
    });
    const needMs = fits(userPrompt.length);
    if (needMs) return { kind: "wait", needMs };
    const model = progress.viaFallback ? fallback : strong;
    await input.onCallStart?.([input.keyFor("patch")]);
    const patched = await callOutlineModel({
      ...prompt,
      corpus,
      model,
      idempotencyKey: input.keyFor("patch"),
      userPrompt,
    });
    if (!patched.draft) {
      if (patched.error && BLOCKING_ERRORS.has(patched.error)) {
        return { kind: "blocked", error: patched.error, release: reservationsOf(best) };
      }
      // Onarım isteğe bağlı: düşerse doğrulanmış harita kalır.
      return {
        kind: "done",
        map: best,
        path: "kept",
        release: [],
        diag: { model, error: patched.error, headings: headingDiag(coverage) },
      };
    }
    const checked = validateOneShotOutline(patched.draft, material.validation);
    const merged = checked.ok
      ? mergeOutlinePatch(best.units, checked.normalized, gaps, MAX_TOPICS_TOTAL)
      : { units: best.units, added: [] as string[], removed: [] as string[] };
    const patchReservation = patched.reservationId ? [patched.reservationId] : [];
    const issues = checked.ok ? checked.dropped : checked.issues;
    if (!merged.added.length) {
      return {
        kind: "done",
        map: best,
        path: "kept",
        release: patchReservation,
        diag: {
          model,
          proposed: draftTopicCount(patched.draft),
          kept: 0,
          issues: outlineIssueCounts(issues),
          dropped: droppedTitlesFor(issues),
          headings: headingDiag(coverage),
        },
      };
    }
    const map: OutlineCandidate = {
      units: merged.units,
      kept: best.kept + merged.added.length - merged.removed.length,
      proposed: best.proposed + draftTopicCount(patched.draft),
      dropped: best.dropped + issues.length,
      model: best.model,
      reservationIds: [...best.reservationIds, ...patchReservation],
    };
    return {
      kind: "done",
      map,
      path: "patch",
      release: [],
      diag: {
        model,
        proposed: draftTopicCount(patched.draft),
        kept: merged.added.length,
        issues: outlineIssueCounts(issues),
        dropped: droppedTitlesFor(issues),
        coverage: outlineCoverage(map, material.pageCount),
        headings: headingDiag(outlineSkeletonCoverage(map, material)),
      },
    };
  }

  // ——— Repair: one pass over the cited pages only ———
  if (progress.stage === "repair") {
    const draft = progress.draft;
    if (!draft) {
      return best
        ? { kind: "done", map: best, path: "kept", release: [] }
        : { kind: "exhausted", release: [], reason: "rejected" };
    }
    const prior = candidateFrom(draft, material.validation, progress.draftModel ?? strong, []);
    const repairErrors = outlineRepairErrors(prior.issues, outlineSplitNeeds(prior.candidate, material));
    const cited = buildCitedPagesCorpus(
      material.files,
      citedRefsFromDraft(draft, material.files.length === 1),
    );
    // Dizinli büyük belgede alıntılanan sayfaların tam metni de çok büyükse onarım dizini okur.
    const citedText = material.indexed && cited.length > ONESHOT_MAX_INPUT_CHARS ? "" : cited;
    const corpus = (citedText || material.corpus).slice(0, ONESHOT_STRONG_MAX_CHARS);
    const needMs = fits(corpus.length + JSON.stringify(draft).length);
    if (needMs) return { kind: "wait", needMs };
    const model = progress.viaFallback ? fallback : strong;
    await input.onCallStart?.([input.keyFor("repair")]);
    const repaired = await callOutlineModel({
      ...prompt,
      corpus,
      model,
      idempotencyKey: input.keyFor("repair"),
      repairErrors: repairErrors || "Konuların çoğu alıntılanan sayfalarda doğrulanamadı.",
      invalidDraftJson: JSON.stringify(draft),
    });
    const repairedResult = repaired.draft
      ? candidateFrom(repaired.draft, material.validation, model, repaired.reservationId ? [repaired.reservationId] : [])
      : null;
    const fixed = repairedResult?.candidate ?? null;
    const diag: OutlineStepDiag = repaired.draft && repairedResult
      ? {
          model,
          proposed: draftTopicCount(repaired.draft),
          kept: fixed?.kept ?? 0,
          issues: outlineIssueCounts(repairedResult.issues),
          dropped: droppedTitlesFor(repairedResult.issues),
          coverage: outlineCoverage(fixed, material.pageCount),
        }
      : { model, error: repaired.error };
    const chosen = better(best, fixed);
    if (!chosen) {
      return {
        kind: "exhausted",
        release: repaired.reservationId ? [repaired.reservationId] : [],
        // The repair only runs after a draft was rejected by validation.
        reason: "rejected",
        diag,
      };
    }
    const loser = chosen === best ? fixed : best;
    const release = [
      ...reservationsOf(loser),
      ...(!fixed && repaired.reservationId ? [repaired.reservationId] : []),
    ];
    if (needsPatch(chosen, material)) {
      diag.headings = headingDiag(outlineSkeletonCoverage(chosen, material));
      return {
        kind: "continue",
        progress: { stage: "patch", best: chosen, viaFallback: progress.viaFallback },
        release,
        failed: false,
        diag,
      };
    }
    return { kind: "done", map: chosen, path: chosen === fixed ? "repair" : "kept", release, diag };
  }

  // ——— first / escalate / fallback: one call over the whole corpus ———
  const model =
    progress.stage === "first" ? material.routed.model : progress.stage === "escalate" ? strong : fallback;
  const corpus =
    material.corpus.length > ONESHOT_STRONG_MAX_CHARS
      ? material.corpus.slice(0, ONESHOT_STRONG_MAX_CHARS)
      : material.corpus;
  const needMs = fits(corpus.length);
  if (needMs) return { kind: "wait", needMs };
  const key = input.keyFor(progress.stage);
  await input.onCallStart?.([key]);
  const call = await callOutlineModel({ ...prompt, corpus, model, idempotencyKey: key });
  const isMini = progress.stage === "first" && material.routed.tier === "standard";

  if (!call.draft) {
    if (call.error && BLOCKING_ERRORS.has(call.error)) return failWith(call.error, progress);
    // Credits bookkeeping or our own deadline: same stage next round, new key.
    if (call.error === "deadline" || (call.error && BOOKKEEPING_ERRORS.has(call.error))) {
      return { kind: "continue", progress, release: [], failed: true };
    }
    if (isMini) return failWith(call.error, { ...progress, stage: "escalate" }, model);
    if (progress.stage !== "fallback" && fallback !== strong) {
      return failWith(call.error, { ...progress, stage: "fallback" }, model);
    }
    if (best) return { kind: "done", map: best, path: "kept", release: [], diag: { model, error: call.error } };
    return { kind: "exhausted", release: [], reason: "provider", diag: { model, error: call.error } };
  }

  const { candidate, issues } = candidateFrom(
    call.draft,
    material.validation,
    model,
    call.reservationId ? [call.reservationId] : [],
  );
  const coverage = outlineCoverage(candidate, material.pageCount);
  const diag: OutlineStepDiag = {
    model,
    proposed: draftTopicCount(call.draft),
    kept: candidate?.kept ?? 0,
    issues: outlineIssueCounts(issues),
    dropped: droppedTitlesFor(issues),
    coverage,
  };
  // Mini's thin map is kept as `best` but not accepted: the strong model gets one
  // look at the whole corpus first. A thin map from the strong model is accepted —
  // a genuinely single-topic file exists, and there is no better model to ask.
  // "Thin" is too few topics for the material OR topics that cite only a small
  // part of it (a map that stops a third of the way through the file).
  const size = { pageCount: material.pageCount, corpusChars: material.corpus.length };
  const thinMini =
    isMini &&
    (outlineTooThin(candidate, size) ||
      outlineCoverageTooLow(candidate, size) ||
      outlineDroppedByGrounding(issues, size));
  // Geniş konu (25 Ekim 2026): mini de güçlü de olsa tek konuya sıkışmış ünite kabul edilmez.
  const needsSplit =
    outlineSplitNeeds(candidate, material).length > 0 ||
    issues.some((issue) => issue.code === "unit_rescue_blocked" || issue.code === "unit_split_required");
  if (goodEnough(candidate) && !thinMini && !needsSplit) {
    // Başlık düzeyinde kapsam (Paket I): yutulan başlık varsa yalnız o bölümler için onarım.
    if (needsPatch(candidate, material)) {
      diag.headings = headingDiag(outlineSkeletonCoverage(candidate, material));
      return {
        kind: "continue",
        progress: { stage: "patch", best: candidate, viaFallback: progress.stage === "fallback" },
        release: reservationsOf(best),
        failed: false,
        diag,
      };
    }
    return { kind: "done", map: candidate, path: progress.stage, release: reservationsOf(best), diag };
  }
  const nextBest = better(best, candidate);
  const release = [
    ...(nextBest === best ? reservationsOf(candidate) : reservationsOf(best)),
    ...(!candidate && call.reservationId ? [call.reservationId] : []),
  ];
  if (isMini) {
    return { kind: "continue", progress: { stage: "escalate", best: nextBest }, release, failed: false, diag };
  }
  return {
    kind: "continue",
    progress: {
      stage: "repair",
      draft: call.draft,
      draftModel: model,
      best: nextBest,
      viaFallback: progress.stage === "fallback",
    },
    release,
    failed: false,
    diag,
  };
}

function citedRefsFromDraft(
  draft: OneShotOutlineDraft,
  singleFile: boolean,
): { fileIndex: number; pageStart: number; pageEnd: number }[] {
  return draft.units.flatMap((unit) =>
    unit.topics.map((topic) => ({
      fileIndex: singleFile ? 0 : Math.max(0, Math.trunc(topic.fileIndex ?? 0)),
      pageStart: topic.pageStart,
      pageEnd: topic.pageEnd,
    })),
  );
}
