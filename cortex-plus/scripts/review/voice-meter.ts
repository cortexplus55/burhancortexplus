/**
 * Offline review only. One input = one logical conversation, including every
 * reconnect. All identifiers are local ordinals. No audio, messages, account
 * identifiers, network, storage, wallet or clock. Nothing imports this in src.
 */
import { LIVE_VOICE_BILLING } from "../../src/lib/credits/config";

type Span = readonly [startMs: number, endMs: number];
type Attempt = {
  turn: number; // stable across retries and devices
  session: number;
  outcome: "played" | "failed" | "unconfirmed" | "safety";
  // Observed student speech and actually played response, excluding model wait.
  spans: readonly Span[];
};
type Exclusion = {
  reason: "silence" | "outage" | "background" | "denied" | "echo" | "safety";
  span: Span;
};
type Envelope =
  | { mode: "trial"; remainingMs: number }
  | { mode: "paid"; approvedCredits: number }
  | { mode: "unapproved" };

type Conversation = {
  balanceBefore: number;
  authorization: Envelope;
  close: { atMs: number; reason: "user" | "technical" | "idle" | "limit" | "denied" };
  attempts: readonly Attempt[];
  excluded: readonly Exclusion[];
  // Unique ledger postings. A refund has a negative amount.
  posted: readonly { posting: number; credits: number }[];
};

const minute = LIVE_VOICE_BILLING.minuteSeconds * 1000;
const rate = LIVE_VOICE_BILLING.minuteCredits;
const grace = LIVE_VOICE_BILLING.graceSeconds * 1000;

function checked(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw Error("invalid_quantity");
  return value;
}

function validate([lo, hi]: Span) {
  if (checked(lo) >= checked(hi)) throw Error("invalid_interval");
}

// Sweep half-open intervals. Union overlapping devices, with exclusion taking
// precedence regardless of delivery order. No rounding of individual spans.
function eligibleMs(active: Span[], exclusions: readonly Exclusion[], close: number) {
  const points: [number, number, number][] = [];
  function add(span: Span, mask: number) {
    validate(span);
    points.push([Math.min(span[0], close), 1 - mask, mask], [Math.min(span[1], close), mask - 1, -mask]);
  }
  for (const span of active) add(span, 0);
  for (const item of exclusions) add(item.span, 1);
  let count = 0, blocked = 0, last = 0, total = 0;
  for (const [at, change, excluded] of points.sort((a, b) => a[0] - b[0])) {
    if (count > 0 && blocked === 0) total += at - last;
    count += change;
    blocked += excluded;
    last = at;
  }
  return total;
}

export function auditVoice(input: Conversation) {
  const balance = checked(input.balanceBefore);
  const end = checked(input.close.atMs);
  const auth = input.authorization;
  const maxCredits = auth.mode === "paid"
    ? Math.floor(Math.min(balance, checked(auth.approvedCredits)) / rate) * rate : 0;
  const availableMs = auth.mode === "trial" ? checked(auth.remainingMs) : checked(maxCredits / rate * minute);
  const protectedTurns = new Set<number>();
  const first = new Map<number, Attempt>();
  const seen = new Map<string, string>();
  for (const attempt of input.attempts) {
    checked(attempt.turn);
    checked(attempt.session);
    for (const span of attempt.spans) validate(span);
    if (attempt.outcome === "safety") protectedTurns.add(attempt.turn);
    if (attempt.outcome !== "played" || !attempt.spans.length) continue;
    if (attempt.spans.some(([start], i) => i > 0 && start < attempt.spans[i - 1][0])) throw Error("invalid_order");
    const key = attempt.turn + "/" + attempt.spans[0][0];
    const intervals = JSON.stringify(attempt.spans);
    if (seen.has(key) && seen.get(key) !== intervals) throw Error("conflicting_receipt");
    seen.set(key, intervals);
    const previous = first.get(attempt.turn);
    // Each receipt describes a whole playback, not an incremental progress update.
    if (!previous || attempt.spans[0][0] < previous.spans[0][0]) first.set(attempt.turn, attempt);
  }
  const spans = [...first.values()].filter((item) => !protectedTurns.has(item.turn)).flatMap((item) => item.spans);
  const activeMs = eligibleMs(spans, input.excluded, end);
  const waived = input.close.reason === "denied" || (input.close.reason === "technical" && end < grace);
  const eligible = waived ? 0 : activeMs;
  const coveredMs = Math.min(eligible, availableMs);
  const expectedCredits = auth.mode === "paid" ? Math.ceil(coveredMs / minute) * rate : 0;
  const unique = new Map<number, number>();
  let observed = 0;
  for (const { posting, credits } of input.posted) {
    checked(posting);
    checked(Math.abs(credits));
    if (unique.has(posting)) {
      if (unique.get(posting) !== credits) throw Error("conflicting_posting");
      continue;
    }
    unique.set(posting, credits);
    observed += credits;
    checked(Math.abs(observed));
  }
  return {
    activeMs, coveredMs, waived, maxCredits, expectedCredits,
    previewBalance: balance - expectedCredits, observedCredits: observed,
    differenceCredits: observed - expectedCredits,
    remainingTrialMs: auth.mode === "trial" ? availableMs - coveredMs : null,
    beyondConsentMs: eligible - coveredMs,
    requiresNewConsent: auth.mode !== "paid" || eligible >= availableMs,
    closedAtMs: end,
  };
}

// A failed provider attempt can still cost money. Only duplicate receipts
// for the SAME provider request collapse. All amounts in micro-USD.
const stages = ["stt", "llm", "tts", "search"] as const;
type Stage = typeof stages[number];
type Receipt = { request: number; stage: Stage; micros: number | null };
type Limits = Record<Stage, { requests: number; maxMicros: number }>;

export function auditExposure(limits: Limits, receipts: readonly Receipt[], complete: boolean) {
  const seen = new Map<number, Receipt>();
  const counts = { stt: 0, llm: 0, tts: 0, search: 0 };
  let ceiling = 0, known = 0, unknown = 0, exceeded = false;
  for (const stage of stages) {
    const rule = limits[stage];
    ceiling = checked(ceiling + checked(rule.requests) * checked(rule.maxMicros));
  }
  for (const row of receipts) {
    const { request, stage, micros } = row;
    const prior = seen.get(checked(request));
    if (prior) {
      if (prior.stage !== stage || prior.micros !== micros) throw Error("conflicting_cost");
      continue;
    }
    seen.set(request, row);
    if (!stages.includes(stage)) throw Error("invalid_stage");
    if (++counts[stage] > limits[stage].requests) exceeded = true;
    if (micros === null) unknown++;
    else {
      known = checked(known + checked(micros));
      if (micros > limits[stage].maxMicros) exceeded = true;
    }
  }
  return { modeledMaxMicros: ceiling, knownMicros: known, unknown, exceeded,
    withinModel: complete && !unknown && !exceeded && seen.size > 0, counts };
}

// All costs in the same currency and period, supplied by the reviewer.
// No admission decision: the model requires verified, complete data.
export function marginScenario(input: {
  netReceipts: number; nonVoiceCost: number; trialCostPerPayer: number;
  minuteP95: number; stressedMinuteCost: number; minutes: number;
}) {
  const { netReceipts, nonVoiceCost, trialCostPerPayer, minuteP95, stressedMinuteCost, minutes } = input;
  if (![netReceipts, nonVoiceCost, trialCostPerPayer, minuteP95, stressedMinuteCost].every((n) => Number.isFinite(n) && n >= 0)
      || !netReceipts || !minuteP95 || !stressedMinuteCost || !checked(minutes)) throw Error("missing_economics");
  const room = netReceipts * 0.75 - nonVoiceCost - trialCostPerPayer;
  const conservative = Math.max(minuteP95, stressedMinuteCost);
  return { maxMinutes: Math.max(0, Math.floor(room / conservative)),
    maxMinuteCost: Math.max(0, room / minutes),
    margin: (netReceipts - nonVoiceCost - trialCostPerPayer - conservative * minutes) / netReceipts };
}
