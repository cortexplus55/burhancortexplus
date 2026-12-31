import type { HomePrep, HomeStep } from "./home";

export type DayProgress = {
  ready: HomeStep[];
  done: string[];
  needsReview: boolean;
  needsSupport: boolean;
};
export type DayChoice = { day: string; minutes: number; order: {href: string; minutes: number}[] };

export function readDayChoice(raw: string | null, day: string): DayChoice {
  const initial: DayChoice = { day, minutes: 45, order: [] };
  if (!raw || raw.length > 8_192) return initial;
  try {
    const value = JSON.parse(raw);
    if (!Number.isInteger(value.minutes) || value.minutes < 5 || value.minutes > 180) return initial;
    initial.minutes = value.minutes;
    if (value.day === day && Array.isArray(value.order)) {
      initial.order = value.order.slice(0, 12).filter((v: DayChoice["order"][number]) =>
        typeof v?.href === "string" && Number.isInteger(v.minutes) && v.minutes > 0 && v.minutes <= 180);
    }
  } catch { /* Günlük tercihler olmadan da çalışmaya başlanabilir. */ }
  return initial;
}

// Work only from the server's current ready steps and completed IDs. A stale preference
// can reorder work, but can never grant access, supply a destination or imply completion.
export function studyDay(preps: HomePrep[], choice: DayChoice, priority?: string) {
  const completed = new Set(preps.flatMap(p => p.dayProgress?.done ?? []));
  const done = choice.order.filter(item => completed.has(item.href));
  const candidates = preps.flatMap(p => {
    const progress = p.dayProgress;
    if (!progress || (p.daysLeft != null && p.daysLeft < 0)) return [];
    const due = p.daysLeft == null ? 0 : 10 / (1 + p.daysLeft);
    const urgency = due + (progress.needsReview ? 3 : 0) + (progress.needsSupport ? 4 : 0);
    return progress.ready.flatMap((step, index) => {
      if (!step.minutes || !Number.isFinite(step.minutes) || step.minutes < 1 || completed.has(step.href)) return [];
      const saved = choice.order.findIndex(entry => entry.href === step.href);
      const score = (priority === p.prepId && index === 0 ? 100 : 0) +
        (saved >= 0 ? 40 - saved : 0) + (saved >= 0 ? 0 : urgency - 15 * index);
      return [{ prep: p, step, minutes: Math.ceil(step.minutes), score }];
    });
  }).sort((a,b) => b.score - a.score);
  let used = done.reduce((sum, item) => sum + item.minutes, 0);
  const active: typeof candidates = [];
  const seen = new Set<string>();
  for (const row of candidates) {
    const href = row.step.href;
    if (seen.has(href) || active.length + done.length >= 12 || used + row.minutes > choice.minutes) continue;
    seen.add(href);
    used += row.minutes;
    active.push(row);
  }
  const order = [...done, ...active.map(row => ({ href: row.step.href, minutes: row.minutes }))];
  return { used, active, done, order, progress: order.length ? Math.round(done.length * 100 / order.length) : 0 };
}
