import "server-only";
import { after } from "next/server";
import { VOICE_TURN_ERROR_MESSAGE } from "@/lib/tutor/realtime/config";
import type { RealtimeSessionState } from "@/lib/tutor/realtime/store";
import { normalizeTurnSpeed } from "@/lib/tutor/realtime/voice-prefs";
import { runVoiceTurn, type VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import { imageDataUrl, type VoiceTurnRequest } from "@/lib/tutor/realtime/voice-turn-request";
import { voiceDelivery } from "./voice-delivery";

/*
  Tur ucunun akışı (4 Aralık 2026): oturum denetiminden geçmiş sözü `runVoiceTurn`'e verir, olayları NDJSON satırı olarak
  akıtır. İstemci isteği keserse (araya girme, Durdur) model, arama ve seslendirme istekleri de kesilir. Gider satırları
  yanıt bitince yazılır (akışı bekletmez). Üretim ucu ve yerel deneme fikstürü aynı akışı kullanır.
*/

export const DEFAULT_VOICE_GREETING = "Merhaba! Seni dinliyorum, ne sormak istersin?";

export async function voiceTurnStream(input: {
  body: VoiceTurnRequest;
  state: RealtimeSessionState;
  deps: VoiceTurnDeps;
  flushUsage: () => Promise<void>;
  requestSignal: AbortSignal;
}): Promise<Response> {
  const { body, state, deps, flushUsage } = input;
  if (body.clientTiming) console.info("voice_client_timing", { sessionId: state.id, ...body.clientTiming });
  const image = body.image ? await imageDataUrl(body.image) : null;
  const abort = new AbortController();
  const cancel = () => abort.abort();
  if (input.requestSignal.aborted) cancel();
  else input.requestSignal.addEventListener("abort", cancel, { once: true });
  const encoder = new TextEncoder();
  let finished: () => void = () => undefined;
  const done = new Promise<void>((resolve) => {
    finished = resolve;
  });
  after(async () => {
    await done;
    await flushUsage();
  });

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const write = (event: unknown) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false;
          cancel();
        }
      };
      if (abort.signal.aborted) {
        finished();
        controller.close();
        return;
      }
      const delivery = voiceDelivery(body.opus === true, write);
      void runVoiceTurn(
        {
          kind: body.kind,
          deckOperationId: body.deckOperationId,
          priorDeckUncertain: body.priorDeckUncertain,
          supportsSpeechCheck: body.supportsSpeechCheck,
          audioParts: body.audioParts,
          priorText: body.priorText,
          imageDataUrl: image,
          history: body.history,
          pointedStep: body.pointedStep,
          prepId: state.prepId,
          source: state.source,
          speed: normalizeTurnSpeed(body.speed),
          // A damaged session can still show text. Never pick a different speaker.
          voice: state.voice ?? "",
          knownLevel: state.knownLevel,
          instructions: state.instructions ?? "",
          seedHistory: state.seedHistory ?? [],
          greeting: state.greeting ?? DEFAULT_VOICE_GREETING,
          teacherRecent: body.teacherRecent,
          afterHoldMs: body.afterHoldMs,
          stream: body.stream,
        },
        // Avoid generating a full-size filler clip for a compact stream.
        body.opus ? { ...deps, filler: async () => null } : deps,
        delivery.send,
        abort.signal,
      )
        .catch((error) => {
          if (abort.signal.aborted) return;
          console.warn("voice_turn_crashed", { cause: error instanceof Error ? error.name : "unknown" });
          write({ t: "error", code: "llm_failed", message: VOICE_TURN_ERROR_MESSAGE.llm_failed, stage: "llm" });
        })
        .finally(() => {
          delivery.close();
          input.requestSignal.removeEventListener("abort", cancel);
          finished();
          if (open) {
            open = false;
            try {
              controller.close();
            } catch {
              // kapanmış
            }
          }
        });
    },
    cancel() {
      abort.abort();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
