import { z } from "zod";
import { MARKER } from "./context";

export const evidenceSchema = z.object({
  diagnostic: z.object({ size: z.enum(["telefon","tablet","bilgisayar"]), online: z.boolean() }).strict().optional(),
  layout: z.string().regex(/^[01]{240}$/).optional(),
}).strict();

export function readEvidence(message: string) {
  const split = message.lastIndexOf(MARKER);
  if (split >= 0) {
    try {
      const evidence = evidenceSchema.parse(JSON.parse(message.slice(split + MARKER.length)));
      return { message: message.slice(0, split), ...evidence };
    } catch {
      // Untrusted text, including older tickets, is rendered as plain text.
    }
  }
  return { message, diagnostic: undefined, layout: undefined };
}
