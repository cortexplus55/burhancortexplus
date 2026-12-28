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
  render(<VoiceDeckOffer request={request} onDecision={submit} />);
  fireEvent.click(screen.getByText("Vazgeç"));
  fireEvent.click(screen.getByRole("button", { name: /5 kart hazırla/ }));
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
