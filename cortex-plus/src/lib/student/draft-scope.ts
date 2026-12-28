import "server-only";
import { createHash } from "node:crypto";

// A device namespace only. Never used by the server to authorize access.
export const draftScope = (userId: string) =>
  createHash("sha256").update("study-drafts/v1/" + userId).digest("hex").slice(0, 32);
