export type OfflineEntry =
  | { kind: "summary"; title: string; lines: readonly string[] }
  | { kind: "cards"; title: string; cards: readonly { front: string; back: string }[] };

export const STORAGE_KEY: string;
export function compactEntry(entry: OfflineEntry): OfflineEntry;
export function addEntry(items: OfflineEntry[], item: OfflineEntry): OfflineEntry[];
export function encryptStudy(items: OfflineEntry[], password: string): Promise<string>;
export function decryptStudy(value: string, password: string): Promise<OfflineEntry[]>;
export function bindOfflineOwner(userId: string | null): Promise<void>;
export function offlineSnapshot(): Promise<string | null>;
export function clearOfflineStudy(): Promise<void>;
export function openOfflineStudy(options: {
  entry?: OfflineEntry;
  snapshot?: string;
  onClose?: () => void;
}): () => void;
