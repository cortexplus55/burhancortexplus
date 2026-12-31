import { voiceHistoryTag } from "@/lib/tutor/realtime/retention";
import { isVoiceConversationTitle } from "@/lib/tutor/realtime/voice-recap";
import { emailUnverifiedFromMetadata } from "@/lib/auth/email-unverified-flag";
import { cramConcepts, cramPrompt } from "@/lib/learning/cram-concepts";
import { loadCramSheet } from "@/lib/learning/cram-sheet-load";
import { cramSheetUnlocked } from "@/lib/learning/cram-sheet-unlock";
import { examPrepCramSheetHref } from "@/lib/learning/cram-sheet";
import { notFound, redirect } from "next/navigation";
import { ChatPanel } from "@/components/chat/chat-panel";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { parityShellName, parityUserInitial } from "@/components/parity/app-utils";
import { requireStudentArea } from "@/lib/auth/session";
import { getCreditCost } from "@/lib/credits/rules";
import { isPremiumUser } from "@/lib/ai/generate";
import { parseTutorStyle, tutorStyleLabel } from "@/lib/learning/tutor-style";
import { messageFeedbackEnabled } from "@/lib/learning/message-feedback";
import { getStudentAccountContext } from "@/lib/student/account-context";
import { getUserStreak } from "@/lib/streak/record-activity";
import { examChatGreeting, loadExamChatContext } from "@/lib/learning/exam-chat-context";
import { EXAM_CHAT_STARTERS } from "@/lib/learning/exam-chat-chrome";
import { loadPrepDocumentIds } from "@/lib/documents/teacher-analysis-run";
import { createServiceClient } from "@/lib/supabase/server";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { TEACHER_V2_FLAG } from "@/lib/ai/teacher-v2";
import { preferredTeacher } from "@/lib/teacher/characters";
import { TEACHER_FACE_FLAG } from "@/lib/teacher/teacher-face";

/**
 * Sınavın içinden açılan sohbet.
 *
 * Kabuk sınav sohbetine özel: geri, seri, menü, avatar. Karşılama cümlesi
 * kaç gün kaldığını söyler; boş ekrandaki dört çip ve oluşturucunun üstündeki
 * hızlı komutlar sabit metindir. Geçmiş, öğrencinin kendi konuşma kayıtlarıdır.
 */
export const metadata = { title: "Sınav sohbeti" };
export const dynamic = "force-dynamic";

const SOHBET_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ExamPrepChatPage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string }>;
  searchParams: Promise<{ sohbet?: string; kavram?: string; secim?: string }>;
}) {
  const { prepId } = await params;
  const query = await searchParams;
  const { supabase, user } = await requireStudentArea();

  // Bağlam son dersin içeriğini okur (cevap anahtarı taşır): sunucu anahtarıyla; hazırlık sahipliği içeride (user_id).
  const context = await loadExamChatContext(createServiceClient(), user.id, prepId);
  if (!context) notFound();

  const [
    { data: profile },
    isPremium,
    chatCost,
    feedbackOn,
    account,
    streak,
    { data: conversations },
    prepDocumentIds,
    teacherFace,
    teacherV2On,
  ] = await Promise.all([
      supabase
        .from("profiles")
        .select("full_name, avatar_url, tutor_style, grade_level")
        .eq("id", user.id)
        .maybeSingle(),
      isPremiumUser(supabase, user.id),
      getCreditCost("AI_CHAT_STANDARD"),
      messageFeedbackEnabled(supabase),
      getStudentAccountContext(supabase, user.id),
      getUserStreak(supabase, user.id),
      supabase
        .from("conversations")
        .select("id, title, updated_at")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(40),
      // Kaynak modu ("Yalnızca belgem") yalnız hazırlığın belgesi varken (UX tur 2): belgesiz hazırlıkta seçenek yok.
      loadPrepDocumentIds(supabase, prepId).catch(() => [] as string[]),
      // P5 (17 Aralık 2026): öğretmenin yüzü; teacher.v2 de açıksa v3 görünümü hazırlık sohbetinde. Okuma düşerse kapalı.
      isFeatureEnabled(createServiceClient(), TEACHER_FACE_FLAG, user.id).catch(() => false),
      isFeatureEnabled(createServiceClient(), TEACHER_V2_FLAG, user.id).catch(() => false),
    ]);

  const style = parseTutorStyle(profile?.tutor_style);
  const avatar = profile?.avatar_url as string | null | undefined;
  const chatPath = `/deneme-sinavlari/${prepId}/sohbet`;

  let initialMessages: {
    role: "user" | "assistant";
    content: string;
    id?: string;
    voiceHistory?: boolean;
    rating?: 1 | -1 | null;
  }[] = [];
  let conversationId: string | undefined;
  let initialVoiceLesson = false;
  const requested = query.sohbet && SOHBET_ID.test(query.sohbet) ? query.sohbet : undefined;

  let initialStudyPrompt: string | undefined;
  let backHref = `/deneme-sinavlari/${prepId}`;
  if (!query.sohbet && query.kavram) {
    const service = createServiceClient();
    const sheetHref = examPrepCramSheetHref(prepId);
    if (!/^[a-f0-9]{64}$/.test(query.kavram) || !await cramSheetUnlocked(service, user.id, prepId)) redirect(sheetHref);
    const sheet = await loadCramSheet(service, { userId: user.id, prepId, targetScore: null });
    const row = cramConcepts(sheet, user.id, prepId).find(item => item.id === query.kavram);
    if (!row) redirect(sheetHref);
    initialStudyPrompt = cramPrompt(row);
    backHref = sheetHref + "?kavram=" + row.id + (query.secim === "onemli" ? "&secim=onemli" : "");
  }

  if (requested) {
    const { data: conversation } = await supabase
      .from("conversations")
      .select("id, title")
      .eq("id", requested)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (conversation) {
      conversationId = conversation.id;
      initialVoiceLesson = isVoiceConversationTitle(conversation.title);
      const { data: rows } = feedbackOn
        ? await supabase
            .from("messages")
            .select("id, role, content, rating, citations")
            .eq("conversation_id", conversation.id)
            .eq("user_id", user.id)
            .order("created_at")
        : await supabase
            .from("messages")
            .select("id, role, content, citations")
            .eq("conversation_id", conversation.id)
            .eq("user_id", user.id)
            .order("created_at");
      initialMessages = (rows ?? [])
        .filter((row) => row.role === "user" || row.role === "assistant")
        .map((row) => ({
          role: row.role as "user" | "assistant",
          content: row.content as string,
          ...voiceHistoryTag(row.citations),
          id: row.id as string,
          rating: ("rating" in row ? (row.rating as 1 | -1 | null) : null) ?? null,
        }));
    }
  }

  return (
    <ParitySorShell
      chrome="exam"
      renderId={crypto.randomUUID()}
      emailUnverified={emailUnverifiedFromMetadata(user.app_metadata)}
      backHref={backHref}
      conversationBaseHref={chatPath}
      userInitial={parityUserInitial(profile?.full_name, user.email)}
      userName={parityShellName(profile?.full_name, user.email)}
      avatarEmoji={avatar && !avatar.startsWith("http") ? avatar : null}
      streak={streak}
      account={account}
      recentConversations={(conversations ?? []).map((row) => ({
        id: row.id as string,
        title: (row.title as string | null) ?? "Yeni sohbet",
        updatedAt: row.updated_at as string,
      }))}
    >
      <ChatPanel
        key={initialStudyPrompt ? query.kavram : undefined}
        initialStudyPrompt={initialStudyPrompt}
        variant="parity"
        composerMode="parity"
        examChrome
        prepId={prepId}
        prepTitle={context.prepTitle}
        // Bayrak kapalıyken teacher.v2 bu sayfaya hiç verilmez (bugünkü gibi); P5 açıkken v3 görünümü için.
        teacherV2={teacherFace && teacherV2On}
        teacherFace={teacherFace}
        teacherCharacterId={preferredTeacher(user.user_metadata)}
        gradeLevel={profile?.grade_level}
        feedbackEnabled={feedbackOn}
        greetingLine={examChatGreeting(context.prepTitle, context.daysLeft)}
        showEmptyStarter={false}
        showSubjectPicker={false}
        placeholder="Sor, konuş veya dosya gönder"
        hasDocuments={prepDocumentIds.length > 0}
        returnPath={`/deneme-sinavlari/${prepId}`}
        chatCreditCost={chatCost ?? undefined}
        isPremium={isPremium}
        tutorStyleLabel={tutorStyleLabel(style)}
        initialTutorStyle={style}
        starterPrompts={context.starters.length ? context.starters : EXAM_CHAT_STARTERS}
        initialConversationId={conversationId}
        initialVoiceLesson={initialVoiceLesson}
        initialMessages={initialMessages}
      />
    </ParitySorShell>
  );
}
