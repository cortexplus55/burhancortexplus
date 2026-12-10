import "server-only";

export { homePrepsFromCockpit } from "@/lib/mobile/home";
import { resumeTopic } from "@/lib/tutor/resume-line";

/** Sor çubuğunun konusu: son 7 günün en yeni konuşmasının konusu (varsayılan başlık sayılmaz). */
export function askTopicFromConversations(
  conversations: readonly { title: string | null; updatedAt: string | null }[],
  now: Date = new Date(),
  days = 7,
): string | null {
  const limit = now.getTime() - days * 86_400_000;
  for (const conversation of conversations) {
    const at = conversation.updatedAt ? Date.parse(conversation.updatedAt) : NaN;
    if (!Number.isFinite(at) || at < limit) continue;
    const topic = resumeTopic(conversation.title);
    if (topic) return topic;
  }
  return null;
}
