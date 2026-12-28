import "server-only";
import type { ApiContext } from "@/lib/api/guards";
import { withTimeout } from "@/lib/platform/with-timeout";
import { loadTutorNotes, type TutorNote } from "@/lib/tutor/memory-notes";
import { voiceNoteRevision } from "@/lib/tutor/note-permission";
import { readLessonMemory, requestedLessonStyle, styleHint, type LessonStyle } from "./lesson-memory";
import { voiceFocus } from "./voice-topic";

// Notun metni öğrenci tarafından değiştirilebilir. Model, ses, tahta, araçlar ve
// ders kaydı ham gözlemi görmez. Yalnız sabit bir anlatım önerisi seçilir.
function teachingCue({ note, kind }: TutorNote) {
  const body = note.replace(/^\[[^\]]+\]\s*/u, "").toLocaleLowerCase("tr");
  if (requestedLessonStyle(body) === "auto") return "";
  if (/istemiyor|istemiyorum|tercih etmi|faydasız|yardımcı olmuyor|anlamıyor|kullanma|değil/u.test(body)) return "";
  let style: LessonStyle | null = null;
  if (/şekil|çizim|çizerek|görsel|şema|grafik/u.test(body)) style = "visual";
  else if (/adım adım|adımlar|basamak|aşama aşama/u.test(body)) style = "steps";
  else if (/kısa|özlü|özet/u.test(body)) style = "short";
  else if (/örnek|benzetme|somut/u.test(body)) style = "example";
  if (style) return styleHint({ style, resume: false }, []);
  if (kind === "stuck") return "İlk kavramı tek küçük adımla açıkla. Gerekirse yeni ve basit bir örnekle kontrol et.";
  if (kind === "strength") return "Uygunsa farklı bir örnekle bağımsız uygulama fırsatı ver. Çözümü peşinen söyleme.";
  return "";
}

type VoiceAccount = Pick<ApiContext, "userId" | "userMetadata" | "service" | "supabase">;

/** Yalnız doğrulanmış hesap için, tek yanıtın hemen öncesinde. WebSocket açılışı
 * ile son döküm arasında izin, kullanıcı veya kayıt değişmiş olabilir. */
export function voiceTutorNotes(ctx: VoiceAccount) {
  const revision = voiceNoteRevision(ctx.userMetadata);
  if (!revision) return undefined;
  return async (question: string, signal: AbortSignal): Promise<string> => {
    if (signal.aborted || !question.trim() || question.length > 240) return "";
    // Öğrencinin bu turdaki talebi ve açık sesli ders tercihi her zaman öncelikli.
    if (requestedLessonStyle(question) !== undefined) return "";
    const words = question.toLocaleLowerCase("tr").replace(/[^\p{L}]+/gu, " ");
    if (/(?:^| )(?:değil|yerine|istemiyorum|kullanma|unut|genel olarak|bağımsız|notlarım|kayıtlarım|beni tanıma|sadece|yalnızca|araştır|web|internet)(?: |$)/u.test(words)) return "";
    const deadline = Date.now() + 600;
    const stopped = () => signal.aborted || Date.now() >= deadline;
    const permitted = async () => {
      const { data, error } = await ctx.supabase.auth.getUser();
      if (error || stopped() || data.user?.id !== ctx.userId) return false;
      const metadata = data.user.user_metadata;
      const style = readLessonMemory(metadata)?.style;
      return (!style || style === "auto") && voiceNoteRevision(metadata) === revision;
    };
    async function read() {
      if (!await permitted()) return "";
      const notes = await loadTutorNotes(ctx.service, ctx.userId, question);
      if (stopped()) return "";
      const focus = voiceFocus(question, []);
      const latest = notes.find(row => !focus.conflicts(row.note));
      if (!latest) return "";
      const cue = teachingCue(latest);
      if (!cue || !await permitted()) return "";
      return "Yalnız bu yanıt için anlatım önerisi. Öğrencinin güncel isteğine, ipucu sınırına ve ders akışına uyuyorsa uygula. " + cue;
    }
    return withTimeout(read(), 600, "");
  };
}
