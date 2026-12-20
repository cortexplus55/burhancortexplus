import "server-only";
import { getProgram, readCurriculumRef, topicMapForRef } from "@/lib/curriculum/registry";

/**
 * Öğrencinin konu listesi, dosya adı veya serbest seçim sınavın kapsamını kanıtlamaz.
 * Yalnız kayıt defterinde soru dağılımı bulunan belirli bir yazılı senaryosunu kullan.
 */
export function verifiedExamTopics(preferences: unknown): string[] | null {
  const ref = readCurriculumRef(preferences);
  if (!ref || (ref.examKey !== "d1y1" && ref.examKey !== "d1y2") || typeof ref.scenario !== "number") return null;
  const program = getProgram(ref.programId);
  const exam = program?.exams[ref.examKey];
  if (program?.kind !== "okul" || !exam || exam.national || !exam.scenarios.includes(ref.scenario)) return null;
  const map = topicMapForRef(ref);
  return map?.total && map.quotaByTopic.every((n) => n > 0) ? map.topics : null;
}
