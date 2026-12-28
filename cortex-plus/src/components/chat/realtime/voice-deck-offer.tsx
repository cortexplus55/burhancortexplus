"use client";

import { useRef } from "react";
import { CREDIT_COSTS } from "@/lib/credits/config";
import type { DeckRequest } from "@/lib/tutor/deck-types";
import {
  deckIssue, explanationDeckMessage, readDeckCommand, readPdfDeckCommand, resolveDeckTopic,
} from "@/lib/tutor/deck-intent";

/** Oturumun komut kimliğini koru. Anlatım ve kart üretimi ayrı işlemlerdir. */
export function VoiceDeckOffer({ request, onDecision, balance }: {
  request: DeckRequest;
  balance?: number;
  onDecision: (accepted: DeckRequest | null) => void;
}) {
  const answered = useRef(false);
  const message = explanationDeckMessage(request.message) ?? request.message;
  const pdf = readPdfDeckCommand(message);
  const command = pdf ?? readDeckCommand(message);
  if (!command || deckIssue(command) || Boolean(request.documentId) !== Boolean(pdf)) return null;
  const topic = pdf ? "Seçili PDF" : resolveDeckTopic(command, request.history);
  if (!topic) return null;
  const approvedCredits = CREDIT_COSTS[command.kind];
  const decide = (accept: boolean) => {
    if (answered.current) return;
    answered.current = true;
    onDecision(accept ? { ...request, message, approvedCredits } : null);
  };
  return (
    <div className="min-w-0 shrink-0" role="group" aria-label="Kart üretimi onayı">
      <p className="truncate text-sm" title={topic}>{topic}</p>
      {balance !== undefined ? <p className="text-sm">
        Bakiye {balance} Kredi · {balance < approvedCredits ? "Kredi yetersiz" :
          "İşlem sonrası " + (balance - approvedCredits) + " Kredi"}
      </p> : null}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <button type="button" className="cx-deck-retry text-sm" onClick={() => decide(true)}>
          {command.count} {command.kind === "true_false" ? "doğru yanlış sorusu" : "kart"} hazırla · {approvedCredits} Kredi
        </button>
        <button type="button" className="min-h-11 px-2 text-sm" onClick={() => decide(false)}>Vazgeç</button>
      </div>
    </div>
  );
}
