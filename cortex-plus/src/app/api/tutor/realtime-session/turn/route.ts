import { after } from "next/server";
import { errorResponse } from "@/lib/api/guards";
import { outcomeResponse, realtimeGuard, routeDeps } from "@/lib/tutor/realtime/route-guard";
import { loadVoiceTurnState } from "@/lib/tutor/realtime/session";
import { normalizeTurnSpeed } from "@/lib/tutor/realtime/voice-prefs";
import { runVoiceTurn } from "@/lib/tutor/realtime/voice-turn";
import { voiceTurnDeps } from "@/lib/tutor/realtime/voice-turn-deps";
import { imageDataUrl, parseVoiceTurnForm } from "@/lib/tutor/realtime/voice-turn-request";

/** Bir söz: yazıya döküm + (gerekirse) araştırma + akışlı cevap + cümle cümle ses. */
export const maxDuration = 60;

/**
 * Canlı sesli öğretmenin bir sözü (yazı tabanlı ses motoru, 4 Aralık 2026). Gövde multipart (`voice-turn-request.ts`);
 * cevap NDJSON akışı (`VoiceTurnEvent`). Oturum öğrencinin, açık ve ödenmiş sürede olmalı (`loadVoiceTurnState`);
 * değilse söz işlenmez (bedava konuşma yok). Kredi burada düşmez: ücret dakikadır (/connected, /tick). İstemci isteği
 * keserse (araya girme, Durdur) model, arama ve seslendirme istekleri de kesilir. Dakikada 40, günde 3000.
 */
export async function POST(request: Request) {
  const guard = await realtimeGuard(request, { scope: "tutor-realtime-turn", limit: 40, dailyLimit: 3000 });
  if (!guard.ok) return guard.response;
  const form = await request.formData().catch(() => null);
  if (!form) return errorResponse(400, "invalid_input");
  const parsed = parseVoiceTurnForm(form);
  if (!parsed.ok) return errorResponse(400, "invalid_input");
  const { userId, service } = guard.ctx;
  const body = parsed.value;
  const session = await loadVoiceTurnState(routeDeps(), { userId, sessionId: body.sessionId });
  if (!session.ok) return outcomeResponse(session.outcome);
  const { state } = session;
  if (body.clientTiming) console.info("voice_client_timing", { sessionId: state.id, ...body.clientTiming });

  const image = body.image ? await imageDataUrl(body.image) : null;
  const { deps, flushUsage } = voiceTurnDeps(service, userId);
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort(), { once: true });
  const encoder = new TextEncoder();
  let finished: () => void = () => undefined;
  const done = new Promise<void>((resolve) => {
    finished = resolve;
  });
  // Gider satırları yanıt bitince yazılır (akışı bekletmez).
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
        }
      };
      void runVoiceTurn(
        {
          kind: body.kind,
          audioParts: body.audioParts,
          priorText: body.priorText,
          imageDataUrl: image,
          history: body.history,
          speed: normalizeTurnSpeed(body.speed),
          voice: state.voice ?? "marin",
          instructions: state.instructions ?? "",
          seedHistory: state.seedHistory ?? [],
          greeting: state.greeting ?? "Merhaba! Seni dinliyorum, ne sormak istersin?",
        },
        deps,
        write,
        abort.signal,
      )
        .catch((error) => {
          console.warn("voice_turn_crashed", { cause: error instanceof Error ? error.name : "unknown" });
          write({ t: "error", code: "llm_failed", message: "Cevabımı şu an hazırlayamadım. Sorunu bir kez daha söyler misin?", stage: "llm" });
        })
        .finally(() => {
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
      "Cache-Control": "private, no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
