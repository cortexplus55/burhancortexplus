// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { VoiceDeckOffer } from "@/components/chat/realtime/voice-deck-offer";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { readDeckCommand } from "@/lib/tutor/deck-intent";
import type { DeckRequest } from "@/lib/tutor/deck-types";

const request: DeckRequest = {
  operationId: "tek-komut", message: "Anlamadım, bir de beş kart hazırla.",
  history: [{ role: "user", text: "Fotosentez nedir?" }],
};
afterEach(cleanup);

it("K015 · yalnız dokunulduğunda aynı işlemden beş kart ister", () => {
  const submit = vi.fn();
  render(<VoiceDeckOffer request={request} onDecision={submit} />);
  expect(readDeckCommand(request.message)).toBeNull();
  expect(screen.getByText("Fotosentez nedir?")).toBeTruthy();
  const confirm = screen.getByRole("button", { name: "5 kart hazırla · " + CREDIT_COSTS.flashcards + " Kredi" });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(submit).toHaveBeenCalledExactlyOnceWith({ ...request, message: "beş kart hazırla.", approvedCredits: CREDIT_COSTS.flashcards });
});

it("K078 · iptalden sonra eski teklif tekrar onaylanamaz", () => {
  const submit = vi.fn();
  const pdf = { ...request, history: [], documentId: "belge", message: "Bu PDF’den, beş kart hazırla." };
  render(<VoiceDeckOffer request={pdf} balance={CREDIT_COSTS.flashcards} onDecision={submit} />);
  expect(screen.getByText("Seçili PDF")).toBeTruthy();
  fireEvent.click(screen.getByText("Vazgeç"));
  fireEvent.click(screen.getByRole("button", { name: /5 kart hazırla/ }));
  expect(submit).toHaveBeenCalledExactlyOnceWith(null);
});

it("K015 · yetersiz bakiyede onayı bekletir, bakiye yenilenince tek dokunuşla devam eder", () => {
  const submit = vi.fn();
  const cost = CREDIT_COSTS.flashcards;
  const offer = (balance: number) => <VoiceDeckOffer request={request} balance={balance} onDecision={submit} />;
  const { rerender } = render(offer(cost - 1));
  const confirm = screen.getByRole<HTMLButtonElement>("button", { name: /5 kart hazırla/ });
  expect(screen.getByText(/Kredi yetersiz/)).toBeTruthy();
  expect(confirm.disabled).toBe(true);
  fireEvent.click(confirm);
  expect(submit).not.toHaveBeenCalled();
  rerender(offer(cost));
  expect(screen.getByText(/İşlem sonrası 0 Kredi/)).toBeTruthy();
  expect(confirm.disabled).toBe(false);
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(submit).toHaveBeenCalledExactlyOnceWith({ ...request, message: "beş kart hazırla.", approvedCredits: cost });
});

it("K078 · yetersiz bakiye iptali engellemez, bakiye yenilense de PDF üretimine geçilmez", () => {
  const submit = vi.fn();
  const pdf = { ...request, history: [], documentId: "belge", message: "Bu PDF’den beş doğru yanlış kartı hazırla." };
  const offer = (balance: number) => <VoiceDeckOffer request={pdf} balance={balance} onDecision={submit} />;
  const { rerender } = render(offer(0));
  const confirm = screen.getByRole<HTMLButtonElement>("button", { name: /5 doğru yanlış/ });
  expect(confirm.disabled).toBe(true);
  fireEvent.click(screen.getByText("Vazgeç"));
  rerender(offer(CREDIT_COSTS.true_false));
  fireEvent.click(confirm);
  expect(submit).toHaveBeenCalledExactlyOnceWith(null);
});

it("konusu veya tek belgesi belirlenemeyen sesli komutu teklif etmez", () => {
  const submit = vi.fn();
  const { rerender } = render(<VoiceDeckOffer request={{ ...request, history: [] }} onDecision={submit} />);
  expect(screen.queryByRole("button")).toBeNull();
  rerender(<VoiceDeckOffer request={{ ...request, message: "Bu PDF’den 5 kart hazırla." }} onDecision={submit} />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(submit).not.toHaveBeenCalled();
});
