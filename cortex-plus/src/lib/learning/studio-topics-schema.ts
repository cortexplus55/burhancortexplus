import { z } from "zod";
import { STUDIO_MAX_TOPICS } from "@/lib/learning/studio-topics";

/** Stüdyo uçlarının konu listesi (2–6 konu). Ayrı dosya: istemci `studio-topics.ts`i okurken zod paketine girmesin. */
export const studioTopicsSchema = z.array(z.string().trim().min(2).max(200)).min(2).max(STUDIO_MAX_TOPICS);
