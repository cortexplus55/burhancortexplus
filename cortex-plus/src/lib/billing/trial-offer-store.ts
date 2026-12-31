"use client";

import { useSyncExternalStore } from "react";

/**
 * Deneme teklifinin istemci durumu (11 Aralık 2026, L-2). Kabuktaki tek ev sahibi (`TrialOfferHost`) teklifi sunucudan ve
 * mağazadan doğrular, durumu buraya yazar; "Yetersiz Kredi" penceresi teklif varsa düğme gösterir ve açar.
 */

export type TrialOfferInfo = {
  productId: string;
  priceKurus: number;
  storePrice?: string;
  days: number;
  credits: number;
  apiKey: string;
  userId: string;
};

export type TrialOfferSource = "signup" | "credits";

export type TrialOfferState = { info: TrialOfferInfo | null; open: boolean; source: TrialOfferSource | null };

const EMPTY: TrialOfferState = { info: null, open: false, source: null };
let state: TrialOfferState = EMPTY;
const listeners = new Set<() => void>();

function set(next: TrialOfferState) {
  state = next;
  for (const listener of listeners) listener();
}

export function subscribeTrialOffer(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getTrialOfferState(): TrialOfferState {
  return state;
}

/** Mağaza denemeyi bu hesaba sunuyor (ya da artık sunmuyor: `null`). */
export function setTrialOfferInfo(info: TrialOfferInfo | null) {
  if (!info) {
    set(EMPTY);
    return;
  }
  const sameOffer = state.info?.userId === info.userId && state.info.productId === info.productId;
  set({ ...(sameOffer ? state : EMPTY), info });
}

/** Teklif açılır; sunulmuyorsa hiçbir şey olmaz. */
export function openTrialOffer(source: TrialOfferSource): boolean {
  if (!state.info) return false;
  set({ ...state, open: true, source });
  return true;
}

export function closeTrialOffer() {
  set({ ...state, open: false, source: null });
}

export function useTrialOffer(): TrialOfferState {
  return useSyncExternalStore(subscribeTrialOffer, getTrialOfferState, () => EMPTY);
}

/** Testler için. */
export function resetTrialOfferStore() {
  set(EMPTY);
}
