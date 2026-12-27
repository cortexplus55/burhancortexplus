export type OfflineEntry = (
  | { kind: "summary" | "lesson" | "podcast"; title: string; lines: readonly string[] }
  | { kind: "cards"; title: string; cards: readonly { front: string; back: string }[] }
) & { ticket?: string; audio?: string };
export type DailyBundle = {
  entries: OfflineEntry[];
  owner: string;
  today: boolean;
  missingAudio: boolean;
  audio: Uint8Array[];
};
export const STORAGE_KEY: string;
export function compactEntry(entry: OfflineEntry): OfflineEntry;
export function addEntry(items: OfflineEntry[], item: OfflineEntry): OfflineEntry[];
export function encryptStudy(items: OfflineEntry[], password: string): Promise<string>;
export function decryptStudy(value: string, password: string): Promise<OfflineEntry[]>;
export function bindOfflineOwner(userId: string | null): Promise<void>;
export function offlineSnapshot(): Promise<string | null>;
export function clearOfflineStudy(): Promise<void>;
export function syncOfflineProgress(): Promise<void>;
export function queueOfflineProgress(ticket: string): Promise<void>;
export function openOfflineStudy(options: {
  entry?: OfflineEntry;
  snapshot?: string;
  prepare?: (size: number, signal: AbortSignal) => Promise<DailyBundle>;
  onClose?: () => void;
}): () => void;
