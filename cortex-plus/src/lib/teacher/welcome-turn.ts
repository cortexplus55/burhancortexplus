import { detectChatIntent } from "@/lib/ai/chat-material-link";
import { lessonPathRequested, noExamRequested } from "@/lib/teacher/lesson-path";
import { mistakeRunRequested } from "@/lib/teacher/mistake-run";
import { moreCommandFromMessage } from "@/lib/teacher/more-commands";
import { sequentialSolveRequested } from "@/lib/solve/multi-question";

/*
  Karşılama cevabı yalnız öğrenci kendini anlatınca (30 Kasım 2026, canlı test). Karşılama ekranında yazılan ilk mesaj
  istemciden `welcomeAnswer: true` ile gelir; öğrenci orada "Mitoz için 8 kavram kartı hazırla" gibi bir iş isteyince
  öğretmen "nasıl öğrenmek istediğini anlattığın için teşekkürler" diye açıyordu. Mesaj bir iş isteği (stüdyo aracı,
  özet, ders yolu, yanlışlar defteri, sırayla çözüm, "Daha fazla" komutu) ya da soruysa tur karşılama cevabı sayılmaz,
  bugünkü normal tur gibi işlenir. Haplar ("En iyi pratik yaparak öğreniyorum" …) karşılama cevabı kalır. Saf, modelsiz.
*/
export function welcomeAnswerApplies(message: string): boolean {
  const text = message.trim();
  if (!text || text.includes("?")) return false;
  const intent = detectChatIntent(text);
  if (intent.tool || intent.summary) return false;
  if (noExamRequested(text) || lessonPathRequested(text) || mistakeRunRequested(text) || sequentialSolveRequested(text)) return false;
  return !moreCommandFromMessage(text);
}
