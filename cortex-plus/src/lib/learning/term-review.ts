import { istanbulDay } from "@/lib/istanbul-day";
import type { PrepProgressView } from "./prep-progress-view";

export type StudyTerm = {
  ownerId: string;
  prepId: string;
  examDate: string;
  renderedAt: number;
  topics: string[];
};

const styles = [
  ["Çoktan seçmeli", /çoktan seçmeli|aşağıdakilerden hangisi|doğru seçeneği/],
  ["Doğru veya yanlış", /doğru (?:veya |ya da )?yanlış/],
  ["Boşluk doldurma", /boşlukları doldur|boşluk doldur|boş bırakılan yere/],
  ["Açık uçlu", /açık uçlu|açıklayınız|gerekçelendiriniz|ispatlayınız/],
] as const;
const clean = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export type PaperOutline = { topics: string[]; styles: string[] };

/** Öğrencinin kâğıdından metin kopyalama. Yalnız mevcut plan ve sabit soru türleriyle eşleştir. */
export function paperOutline(raw: string, topics: string[]): PaperOutline | null {
  const text = " " + clean(raw) + " ";
  const matches = [...new Set(topics.filter(topic => {
    const phrase = clean(topic);
    return phrase.length >= 3 && phrase.length <= 100 && text.includes(" " + phrase + " ");
  }))].slice(0, 12);
  const kinds = styles.filter(([, re]) => re.test(text)).map(([label]) => label);
  return matches.length && kinds.length ? { topics: matches, styles: kinds } : null;
}

const validDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const validId = (s: unknown): s is string => typeof s === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(s);
const valid = (term: StudyTerm) => validId(term.ownerId) && validId(term.prepId) &&
  validDay(term.examDate) && Number.isFinite(new Date(term.renderedAt).getTime());
export const beforeExam = (term: StudyTerm) => valid(term) && istanbulDay(new Date(term.renderedAt)) < term.examDate;
const key = (term: StudyTerm, type: "forecast" | "pending" | "plan") =>
  "cp:term:" + term.ownerId + ":" + type + (type === "pending" ? "" : ":" + term.prepId + ":" + term.examDate);
const percent = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100;
const local = (term: StudyTerm, type: "forecast" | "pending" | "plan") => {
  if (!valid(term)) return null;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key(term, type)) ?? "null");
    return value && typeof value === "object" ? value as Record<string, unknown> : null;
  } catch { return null; }
};

function previousForecast(term: StudyTerm) {
  const f = local(term, "forecast");
  if (!f || typeof f.at !== "number" || !Number.isFinite(new Date(f.at).getTime()) ||
      istanbulDay(new Date(f.at)) >= term.examDate || !percent(f.low) || !percent(f.high) || f.low > f.high) return null;
  return { at: f.at, low: f.low, high: f.high };
}

/** Sunucunun sayfayı çizdiği an esastır. Güncel hazırlık puanını geçmiş tahmin yerine yazma. */
export function rememberForecast(term: StudyTerm, forecast: PrepProgressView["forecast"]) {
  if (!beforeExam(term) || forecast.kind === "waiting") return;
  const low = forecast.kind === "ready" ? forecast.pct : forecast.lowPct;
  const high = forecast.kind === "ready" ? forecast.pct : forecast.highPct;
  const prior = previousForecast(term);
  if (!percent(low) || !percent(high) || high < low || (prior && prior.at >= term.renderedAt)) return;
  try { localStorage.setItem(key(term, "forecast"), JSON.stringify({ at: term.renderedAt, low, high })); }
  catch { /* Yerel kayıt kapalıysa karşılaştırma gösterilmez. */ }
}

export function forecastComparison(term: StudyTerm, score: number) {
  const f = previousForecast(term);
  if (!f || !percent(score) || term.renderedAt <= f.at || istanbulDay(new Date(term.renderedAt)) <= term.examDate) return null;
  const range = f.low === f.high ? "%" + f.low : "%" + f.low + "–%" + f.high;
  const gap = score < f.low ? f.low - score + " puan altında" : score > f.high ? score - f.high + " puan üstünde" :
    f.low === f.high ? "tahminle aynı" : "tahmin aralığında";
  return "Bu cihazda sınavdan önceki son tahmin " + range + ". Notun " + score + ", " + gap + ".";
}

export type SavedOutline = PaperOutline & { source: string; day: string };
export function keepOutline(term: StudyTerm, outline: PaperOutline): boolean {
  if (!valid(term) || istanbulDay(new Date(term.renderedAt)) <= term.examDate) return false;
  const chosen = term.topics.filter(topic => outline.topics.includes(topic)).slice(0, 12);
  const kinds = styles.map(([label]) => label).filter(label => outline.styles.includes(label));
  if (!chosen.length || !kinds.length) return false;
  try {
    localStorage.setItem(key(term, "pending"), JSON.stringify({
      source: term.prepId, day: term.examDate, topics: chosen, styles: kinds,
    }));
    return true;
  } catch { return false; }
}

export function availableOutline(term: StudyTerm, kind: "pending" | "plan"): SavedOutline | null {
  const data = local(term, kind);
  if (!data || !validId(data.source) || data.source === term.prepId || !validDay(data.day) ||
      data.day >= term.examDate || data.day >= istanbulDay(new Date(term.renderedAt))) return null;
  const prior = data.topics, kinds = data.styles;
  if (!Array.isArray(prior) || !Array.isArray(kinds)) return null;
  const topics = term.topics.filter(topic => prior.includes(topic)).slice(0, 12);
  const selected = styles.map(([label]) => label).filter(label => kinds.includes(label));
  return topics.length && selected.length ? { topics, styles: selected, source: data.source, day: data.day } : null;
}

export function changeOutline(term: StudyTerm, current: SavedOutline, action: "apply" | "remove" | "dismiss") {
  if (!valid(term)) return false;
  const type = action === "remove" ? "plan" : "pending";
  if (JSON.stringify(availableOutline(term, type)) !== JSON.stringify(current)) return false;
  try {
    if (action === "apply") {
      if (!beforeExam(term)) return false;
      localStorage.setItem(key(term, "plan"), JSON.stringify(current));
    }
    localStorage.removeItem(key(term, type));
    return true;
  } catch { return false; }
}
