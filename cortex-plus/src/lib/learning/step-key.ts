import { nodeWorkKey } from "@/lib/learning/exam-schedule-v2";

/**
 * Hazırlık Motoru Aşama 2 (12 Aralık 2026): adımın kalıcı anahtarı = tarihten bağımsız iş anahtarı (`nodeWorkKey`):
 * "<konu>:<rol>:<tür>:<ders parçası>[:v<varyant>]". Uyarlamalı, öğrencinin eklediği ya da kimliksiz eski adımda null.
 */
export function stepKeyForNode(kind: string, sessionMeta: unknown): string | null {
  return nodeWorkKey(kind, sessionMeta);
}

/** Doldurma betiğinin yazacakları: yalnız anahtarı hesaplanabilen satırlar. Saf. */
export function stepKeyUpdates(rows: ReadonlyArray<{ id: string; kind: string; session_meta: unknown }>): Array<{ id: string; step_key: string }> {
  const updates: Array<{ id: string; step_key: string }> = [];
  for (const row of rows) {
    const key = stepKeyForNode(row.kind, row.session_meta);
    if (key) updates.push({ id: row.id, step_key: key });
  }
  return updates;
}
