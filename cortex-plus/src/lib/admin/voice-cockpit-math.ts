import { priceForModel, type ModelPrice } from "@/lib/billing/model-price";
import { WINDOW_KEYS, type WindowKey, type Windows } from "@/lib/admin/cockpit-math";

/*
  Kokpitin "Canlı sesli öğretmen" kartının saf hesapları (21 Kasım 2026). Veritabanı yok; `voice-cockpit.ts` okur, burası
  sayar. Pencereler kokpitinkiler (Türkiye günü: bugün, son 7, son 30 gün).

  Tanımlar:
  - Sesli dakika: ödenen dakika (kesinleşmiş `REALTIME_VOICE_MINUTE` ayırması; kurucunun dakikası da, SQL onu 0 kredi
    yazar) + ücretsiz deneme oturumu başına bir dakika (deneme en çok 60 sn). İade edilen ve henüz bekleyen dakika yok.
  - Oturum: ilk dakikası kesinleşmiş ücretli oturum (anahtar `realtime_voice:<oturum>:m1`) + kalan deneme kaydı
    (bağlantı kurulamayan denemenin kaydı silinir, sayılmaz).
  - Tahmini maliyet ($): `REALTIME_VOICE` kullanım satırları × fiyat satırı (`ai_model_prices`); fiyat satırı yoksa satırın
    kendi tahmini; ikisi de yoksa "fiyatsız" sayılır ve ekranda söylenir.
  - Hediyeyi kullanan kişi (11 Aralık 2026'dan beri ilk 2 dakika hediye; eski 1 dk deneme aynı kayıtla): penceredeki
    hediye kaydının farklı öğrencileri. Hediyeden sonra kredi harcayan: hediyesinden SONRAKİ ilk kredi kesintisi pencerede.
  - Hediyeden sonra paket alan: denemesinden SONRAKİ ilk başarılı paket ödemesi (Plus, Sınav Haftası, Sigma; ek paket
    değil) pencerede olan kişi. Kişi = hakkın sahibi (veli ödemesinde öğrenci).
*/

export type VoiceCount = Record<WindowKey, number | null>;
export type VoiceMoney = Record<WindowKey, number | null>;

export type VoiceReservation = { userId: string; key: string; status: string; at: string };
export type VoiceTrialMark = { userId: string; at: string };
export type VoiceUsage = { model: string; tokensIn: number; tokensOut: number; estimate: number | null; at: string };
export type VoicePayment = { userId: string; beneficiaryId: string | null; status: string; at: string; planSlug: string | null };
/** Kredi harcaması (defterde kesinti): hediyeden sonra kredi harcayanı saymak için (11 Aralık 2026). */
export type VoiceSpend = { userId: string; at: string };

export type VoiceCockpit = {
  minutes: VoiceCount;
  sessions: VoiceCount;
  /** Yalnız tüm satırların tutarı bilinen dolu pencerelerde toplam gösterilir. */
  costUsd: VoiceMoney;
  knownCostUsd: VoiceMoney;
  /** Fiyatı bulunamayan kullanım satırı (penceredeki). */
  unpriced: VoiceCount;
  trialUsers: VoiceCount;
  convertedAfterTrial: VoiceCount;
  /** Hediyesinden (ilk 2 dakika) sonra ilk kez kredi harcayan öğrenci; harcama pencerede. */
  spentAfterTrial: VoiceCount;
};

const FIRST_MINUTE = /^realtime_voice:[^:]+:m1$/;

/** Ücretli plan mı (ek paket değil). */
export function subscriptionPlan(slug: string | null | undefined): boolean {
  return typeof slug === "string" && /^(plus|sigma)/.test(slug);
}

function inWindow(at: string, since: string): boolean {
  const time = Date.parse(at);
  return Number.isFinite(time) && time >= Date.parse(since);
}

function perWindow<T>(windows: Windows, fn: (since: string, key: WindowKey) => T): Record<WindowKey, T> {
  const out = {} as Record<WindowKey, T>;
  for (const key of WINDOW_KEYS) out[key] = fn(windows[key], key);
  return out;
}

const rounded = (value: number) => Math.round(value * 1e9) / 1e9;

export function voiceCockpit(input: {
  windows: Windows;
  /** null: kaynak okunamadı (o sayılar "okunamadı"). */
  reservations: VoiceReservation[] | null;
  trials: VoiceTrialMark[] | null;
  usage: VoiceUsage[] | null;
  prices: ReadonlyMap<string, ModelPrice> | null;
  payments: VoicePayment[] | null;
  /** Hediyeyi kullananların kredi kesintileri; verilmezse (eski çağıran) sayı okunamadı. */
  spends?: VoiceSpend[] | null;
}): VoiceCockpit {
  const { windows } = input;
  const committed = input.reservations?.filter((row) => row.status === "committed") ?? null;

  const minutes = perWindow(windows, (since) =>
    committed && input.trials
      ? committed.filter((row) => inWindow(row.at, since)).length + input.trials.filter((row) => inWindow(row.at, since)).length
      : null,
  );
  const sessions = perWindow(windows, (since) =>
    committed && input.trials
      ? committed.filter((row) => FIRST_MINUTE.test(row.key) && inWindow(row.at, since)).length +
        input.trials.filter((row) => inWindow(row.at, since)).length
      : null,
  );

  const costs = perWindow(windows, (since) => {
    if (!input.usage) return null;
    let known = 0;
    let missing = 0;
    for (const row of input.usage) {
      if (!inWindow(row.at, since)) continue;
      const price = input.prices ? priceForModel(row.model, input.prices) : null;
      const valid = Number.isSafeInteger(row.tokensIn) && row.tokensIn >= 0 &&
        Number.isSafeInteger(row.tokensOut) && row.tokensOut >= 0;
      const cost = valid && price && price.input >= 0 && price.output >= 0 &&
        (!row.tokensIn || price.input > 0) && (!row.tokensOut || price.output > 0)
        ? (row.tokensIn * price.input + row.tokensOut * price.output) / 1000 : null;
      if (cost != null && Number.isFinite(cost) && cost > 0) known += cost;
      else if (row.estimate != null && Number.isFinite(row.estimate) && row.estimate > 0) known += row.estimate;
      else missing++;
    }
    return { known: known > 0 ? rounded(known) : null, missing };
  });
  const costUsd = perWindow(windows, (_, key) => costs[key]?.missing ? null : costs[key]?.known ?? null);
  const knownCostUsd = perWindow(windows, (_, key) => costs[key]?.known ?? null);
  const unpriced = perWindow(windows, (_, key) => costs[key]?.missing ?? null);

  const trialUsers = perWindow(windows, (since) =>
    input.trials ? new Set(input.trials.filter((row) => inWindow(row.at, since)).map((row) => row.userId)).size : null,
  );

  // Kişinin denemesi (en eskisi) ve denemesinden sonraki ilk başarılı paket ödemesi.
  const trialAt = new Map<string, number>();
  for (const row of input.trials ?? []) {
    const at = Date.parse(row.at);
    if (!Number.isFinite(at)) continue;
    const known = trialAt.get(row.userId);
    if (known == null || at < known) trialAt.set(row.userId, at);
  }
  const firstPaidAfterTrial = new Map<string, number>();
  for (const payment of input.payments ?? []) {
    if (payment.status !== "paid" || !subscriptionPlan(payment.planSlug)) continue;
    const owner = payment.beneficiaryId ?? payment.userId;
    const trial = trialAt.get(owner);
    const at = Date.parse(payment.at);
    if (trial == null || !Number.isFinite(at) || at <= trial) continue;
    const known = firstPaidAfterTrial.get(owner);
    if (known == null || at < known) firstPaidAfterTrial.set(owner, at);
  }
  const convertedAfterTrial = perWindow(windows, (since) =>
    input.trials && input.payments
      ? [...firstPaidAfterTrial.values()].filter((at) => at >= Date.parse(since)).length
      : null,
  );

  const firstSpendAfterTrial = new Map<string, number>();
  for (const spend of input.spends ?? []) {
    const trial = trialAt.get(spend.userId);
    const at = Date.parse(spend.at);
    if (trial == null || !Number.isFinite(at) || at <= trial) continue;
    const known = firstSpendAfterTrial.get(spend.userId);
    if (known == null || at < known) firstSpendAfterTrial.set(spend.userId, at);
  }
  const spentAfterTrial = perWindow(windows, (since) =>
    input.trials && input.spends
      ? [...firstSpendAfterTrial.values()].filter((at) => at >= Date.parse(since)).length
      : null,
  );

  return { minutes, sessions, costUsd, knownCostUsd, unpriced, trialUsers, convertedAfterTrial, spentAfterTrial };
}
