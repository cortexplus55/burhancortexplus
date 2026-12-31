import { voiceHistoryTag } from "@/lib/tutor/realtime/retention";
import { savedPdfSource } from "@/lib/teacher/pdf-intro";
import { GENERAL_PDF_PROMPT } from "@/lib/teacher/lesson-path";
import { samplePrompt } from "@/lib/platform/guest-plan-transfer";
import { isVoiceConversationTitle } from "@/lib/tutor/realtime/voice-recap";
import { randomUUID } from "node:crypto";
import { draftScope } from "@/lib/student/draft-scope";
import { emailUnverifiedFromMetadata } from "@/lib/auth/email-unverified-flag";
import { ChatPanel } from "@/components/chat/chat-panel";
import { loadTeacherDocument } from "@/lib/tutor/teacher-document";
import { STUDIO_EXAM_TYPE } from "@/lib/learning/studio-exam";
import { ParitySorShell } from "@/components/parity/sor-shell";
import {
  parityGreetingName,
  parityTimeGreeting,
  parityShellName,
  parityUserInitial,
} from "@/components/parity/app-utils";
import { uploadRoot } from "@/lib/learning/local-practice/uploads";
import { duePractice } from "@/lib/learning/local-practice/server";
import { practiceRoot } from "@/lib/learning/local-practice/store";
import { requireStudentArea } from "@/lib/auth/session";
import { getCreditCost } from "@/lib/credits/rules";
import { parseTutorStyle, tutorStyleLabel } from "@/lib/learning/tutor-style";
import { messageFeedbackEnabled } from "@/lib/learning/message-feedback";
import { turkishLower } from "@/lib/text/turkish";
import { homeLine, startGreeting as companionStartGreeting } from "@/lib/companion/voice";
import { loadActivityDays, loadTodayMood } from "@/lib/companion/today-mood";
import { istanbulDay } from "@/lib/istanbul-day";
import { getSessionUserContext } from "@/lib/auth/session-context";
import { loadRecentConversations } from "@/lib/student/recent-conversations";
import { getUserStreak } from "@/lib/streak/record-activity";
import { FirstStepLauncher } from "@/components/parity/first-step-launcher";
import { loadNearestExamCountdown } from "@/lib/learning/exam-countdown-load";
import { loadContinueStep, loadLastStudiedPrepId } from "@/lib/learning/prep-cards";
import { readNativeRequest, readPhoneWebRequest } from "@/lib/platform/native-request";
import { MobileHome } from "@/components/mobile/mobile-home";
import { homePrepsFromCockpit } from "@/lib/mobile/home-server";
import { examStripItems, initialHomePrepId } from "@/lib/mobile/home";
import { MobileFirstScreen } from "@/components/mobile/mobile-first-screen";
import { firstStepPlan } from "@/lib/student/first-step";
import { teacherCharacter, preferredTeacher } from "@/lib/teacher/characters";
import { TEACHER_FACE_FLAG } from "@/lib/teacher/teacher-face";
import { FOCUS_PREP_COOKIE } from "@/lib/learning/focus-prep";
import { cookies } from "next/headers";
import { pathSkipKindsForView } from "@/lib/billing/node-free-meter";
import { createServiceClient } from "@/lib/supabase/server";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { TEACHER_V2_FLAG } from "@/lib/ai/teacher-v2";
import { ContinueLine } from "@/components/parity/continue-line";
import { TutorHistoryPanel } from "@/components/parity/tutor-history-panel";
import { HomeCockpit, HomeSelectionProvider, HomeToolsTray } from "@/components/parity/home-cockpit";
import { loadHomeCockpit } from "@/lib/learning/home-cockpit";
import { uiV2 } from "@/lib/ui-v2/flags";
import { InviteStrip } from "@/components/growth/invite-strip";
import { loadInviteLink } from "@/lib/credits/invite-code";
import "@/styles/ui-v2-buyume.css";
import "@/styles/ui-v2-ogretmen.css";
import { dailyMoodFromStored } from "@/lib/companion/daily-mood";

export const metadata = { title: "Sor" };

export default async function OgretmenPage({
  searchParams,
}: {
  searchParams: Promise<{ sohbet?: string; belge?: string; mod?: string; ilk?: string }>;
}) {
  const { supabase, user } = await requireStudentArea();
  const params = await searchParams;
  const hasConversation = Boolean(params.sohbet);

  // Faz 2 (madde 2): profil, plan ve kredi özeti oturum bağlamından (requireUser ile aynı istek içi okuma; 45 sn
  // paylaşımlı önbellek). Birbirine bağlı olmayan bütün okumalar tek turda; eskiden geri bildirim bayrağı, sohbet,
  // mesajlar, ruh hali, bayraklar sırayla bekleniyordu.
  const [
    { count },
    context,
    chatCost,
    streak,
    { data: goal },
    recent,
    { count: prepCount },
    countdown,
    feedbackOn,
    conversationRead,
    todayMood,
    activityRead,
    uiOgretmen,
    teacherV2,
    teacherFace,
  ] = await Promise.all([
    supabase
      .from("documents")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("status", "completed"),
    getSessionUserContext(user.id, { client: supabase }),
    getCreditCost("AI_CHAT_STANDARD"),
    getUserStreak(supabase, user.id),
    // Kayıt sırasında verilen hedef; başlangıç önerilerini buna göre yazıyoruz.
    supabase
      .from("learning_goals")
      .select("goal_text, target_date")
      .eq("user_id", user.id)
      .order("created_at")
      .limit(1)
      .maybeSingle(),
    loadRecentConversations(supabase, user.id),
    // Hiç hazırlığı yoksa selamın altında ilk adım kartı (19 Ekim 2026). "Hedef puan" kaydı sayılmaz.
    supabase
      .from("exam_preps")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .neq("exam_type", "hedef")
      .neq("exam_type", STUDIO_EXAM_TYPE),
    loadNearestExamCountdown(supabase, user.id),
    messageFeedbackEnabled(supabase),
    hasConversation
      ? supabase
          .from("conversations")
          .select("id, title")
          .eq("id", params.sohbet!)
          .eq("user_id", user.id)
          .is("deleted_at", null)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Dost katmanı (8 Kasım 2026): selamın altındaki satır ve öğretmenin ilk sözü gerçek sinyallerden (ruh hali, seri,
    // son çalışmadan beri geçen gün, sınava kalan gün, sıradaki adım). Model çağrısı yok; okuma düşerse sade selam.
    loadTodayMood(supabase, user.id).catch(() => null),
    loadActivityDays(supabase, user.id).catch(() => null),
    // Yeni görünüm bayrağı (Faz 6A, `ui.v2.ogretmen`): KAPALIYKEN sarmalayıcı yok ve sohbet bugünkü gibi kayar.
    uiV2("ogretmen", user.id),
    // Faz 13A (15 Kasım 2026): öğretmen hissi, kişi bazlı bayrak; okuma düşerse kapalı.
    isFeatureEnabled(createServiceClient(), TEACHER_V2_FLAG, user.id).catch(() => false),
    // P5 (17 Aralık 2026): öğretmenin yüzü ve tek kartlı cevap; kişi bazlı, okuma düşerse kapalı.
    isFeatureEnabled(createServiceClient(), TEACHER_FACE_FLAG, user.id).catch(() => false),
  ]);
  const profile = context.profile;
  const account = context.account;
  const isPremium = context.entitlements.isPremium;
  const conversations = recent;
  const activity = activityRead ?? { daysSinceLast: null, streak };

  // Kimlik ve oy da geliyor: eski bir sohbeti açtığında daha önce bastığın
  // başparmak dolu görünsün, ikinci kez oy vermeye kalkmayasın.
  let initialMessages: {
    role: "user" | "assistant";
    content: string;
    id?: string;
    rating?: 1 | -1 | null;
    pdfSource?: string;
    voiceHistory?: boolean;
  }[] = [];
  let conversationId: string | undefined;
  const conversation = (conversationRead as { data: { id: string; title: string | null } | null }).data;

  // Merkezi Kredi (3 Aralık 2026): ücretsiz hesabın konu kilidi ve "ilk ders" durumu kalktı (kilitli adım yok).
  const withPreps = !hasConversation && (prepCount ?? 0) > 0;

  // İkinci tur: yalnız ilk turun sonucuna bağlı okumalar, birlikte.
  // Son tur önce gelir. Aynı işlemde yazılan iki mesajın zamanı eşittir, seçim asistan satırındadır.
  const [rows, skipKinds] = await Promise.all([
    conversation
      ? feedbackOn
        ? supabase
            .from("messages")
            .select("id, role, content, rating, citations")
            .eq("conversation_id", conversation.id)
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .order("role")
            .then(({ data }) => data)
        : supabase
            .from("messages")
            .select("id, role, content, citations")
            .eq("conversation_id", conversation.id)
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .order("role")
            .then(({ data }) => data)
      : Promise.resolve(null),
    // Ana ekran öğretmenle sohbet alanıdır (8 Kasım 2026, ürün sahibi): selam, Başla ve hiç hazırlığı olmayan öğrenciye
    // ilk adım kartları. Hazırlığı olan öğrenciye tek satır "Kaldığın yerden devam" (8 Kasım 2026); okuma düşerse
    // satır yok. 13 Kasım 2026 (ürün sahibinin kararı): hazırlığı olan öğrencinin boş ana ekranı beş parça (sınav
    // şeridi, konu halkası, metin bloğu, ince yazma çubuğu, üst çubuk). Veri devam kartının kaynağından; okuma düşerse
    // eski devam kartına dönülür.
    withPreps ? pathSkipKindsForView(createServiceClient(), user.id, supabase).catch(() => new Set<string>()) : Promise.resolve(new Set<string>()),
  ]);
  const firstLesson = null;
  if (conversation) {
    conversationId = conversation.id;
    // İki ayrı sorgu, çünkü sütun listesi tip düzeyinde sabit olmak zorunda.
    initialMessages = ((rows ?? []) as { id: string; role: string; content: string; rating?: number | null; citations: unknown }[])
      .filter((row) => row.role === "user" || row.role === "assistant")
      .reverse()
      .map((row) => ({
        role: row.role as "user" | "assistant",
        content: row.content as string,
        pdfSource: savedPdfSource(row),
        ...voiceHistoryTag(row.citations),
        id: row.id as string,
        rating: ("rating" in row ? (row.rating as 1 | -1 | null) : null) ?? null,
      }));
  }

  const firstName = parityGreetingName(profile?.full_name ?? user.email);
  const timeGreeting = parityTimeGreeting();
  const moon =
    timeGreeting === "İyi akşamlar" || timeGreeting === "İyi geceler" ? " 🌙" : "";
  // `toLowerCase()` burada "İ"yi "i" + ayrı bir nokta işaretine çeviriyordu:
  // ekranda "i̇yi günler" diye çift noktalı görünüyordu.
  const greetingLine = `${firstName}, ${turkishLower(timeGreeting)}!${moon}`;
  const goalText = goal?.goal_text ?? null;
  // Dost katmanı (8 Kasım 2026): selamın altındaki satır ve öğretmenin ilk sözü gerçek sinyallerden (ruh hali, seri,
  // son çalışmadan beri geçen gün, sınava kalan gün, sıradaki adım). Model çağrısı yok; okuma düşerse sade selam.
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hourCycle: "h23" }).format(new Date()),
  );
  const companionSignals = {
    firstName: firstName === "Merhaba" ? null : firstName,
    mood: todayMood,
    streak: activity.streak || streak,
    daysSinceLast: activity.daysSinceLast,
    examDaysLeft: countdown?.state === "countdown" ? countdown.daysLeft : null,
    examTitle: countdown?.state === "countdown" ? countdown.examTitle : null,
    hour,
    seed: istanbulDay(),
    // Merkezi Kredi (3 Aralık 2026): sınav sabahı kâğıdı herkese açık (ilk açılış 3 Kredi).
    cramSheetLocked: false,
  };
  const startGreeting = companionStartGreeting(companionSignals);
  const style = parseTutorStyle(profile?.tutor_style);
  // Mobil ana ekran (10 Aralık 2026, PR-4B): yalnız uygulamada (tarayıcı kimliği), sohbet açık değilken. Kartlar ana
  // ekranın gösterge verisinden; sıra için son çalışılan hazırlık aynı turda okunur (okuma düşerse ana ekranın sırası).
  const nativeApp = !hasConversation && (await readNativeRequest());
  // P4 (12 Aralık 2026): telefon tarayıcısında da aynı ana ekran, `ui.v2.mobilWeb` arkasında (varsayılan kapalı).
  const native =
    nativeApp || (!hasConversation && (await readPhoneWebRequest()) && (await uiV2("mobilWeb", user.id)));
  const [cockpit, lastStudiedId, document] = await Promise.all([
    withPreps ? loadHomeCockpit(supabase, user.id, skipKinds).catch(() => []) : Promise.resolve([]),
    native && withPreps ? loadLastStudiedPrepId(supabase, user.id) : Promise.resolve(null),
    loadTeacherDocument(supabase, user.id, params.belge, rows ?? undefined).catch(() => ({ status: "unavailable" as const })),
  ]);
  const continueStep =
    withPreps && cockpit.length === 0
      ? await loadContinueStep(supabase, user.id, skipKinds).catch(() => null)
      : null;
  const greetingSubline = params.sohbet
    ? undefined
    : homeLine({
        ...companionSignals,
        nextStep: continueStep
          ? { heading: continueStep.next.heading, kindLabel: continueStep.next.kindLabel, minutes: continueStep.next.minutes }
          : null,
      }).text;
  const heroCards =
    !params.sohbet && prepCount === 0 ? (
      <FirstStepLauncher firstName={firstName} gradeLevel={profile?.grade_level} goalText={goalText} />
    ) : undefined;
  // Kaldığın yerden devam selamla Başla'nın arasında (10 Kasım 2026): Başla'nın altındayken telefonda ilk ekranda
  // hiç görünmüyordu. Dost satırı aynı adımı anıyorsa kartın hemen üstünde kalır, ikisi birlikte okunur.
  const heroLead = continueStep ? <ContinueLine step={continueStep} /> : undefined;
  const avatar = profile?.avatar_url as string | null | undefined;
  // Faz 11C (`ui.v2.buyume`): ilk ders tamamlanınca ana ekranda davet şeridi (ücretsizde ilk dersin durumu, ücretlide
  // yolda biten bir adım). Bağlantı /davet ile aynı kaynaktan; bayrak kapalıyken okunmaz.
  const inviteStrip =
    cockpit.length && cockpit.some((prep) => prep.progress.done > 0) && (await uiV2("buyume", user.id))
      ? await loadInviteLink(supabase, user.id)
          .then(async ({ url }) => {
            const v2 = await isFeatureEnabled(createServiceClient(), "referral_v2", user.id).catch(() => false);
            return <InviteStrip url={url} plan={account?.audience ?? "free"} v2={v2} />;
          })
          .catch(() => undefined)
      : undefined;

  const mobilePreps = native ? homePrepsFromCockpit(cockpit, lastStudiedId) : [];
  // T-1 (10 Aralık 2026): sınav şeridinin hatırlanan seçimi (`cp_focus_prep`), soru çubuğunda öğrencinin öğretmeni,
  // hazırlığı olmayana yeni ilk ekran (eski ilk adım başlatıcısı yalnız web'de).
  const rememberedPrepId = native ? (await cookies()).get(FOCUS_PREP_COOKIE)?.value ?? null : null;
  const firstPlan = native && prepCount === 0 ? firstStepPlan({ gradeLevel: profile?.grade_level, goalText }) : null;
  // U1 (bayrak ui.v2.ilkdeneyim): ilk ekranın ekleri; yalnız ilk ekran çizilecekse okunur.
  const firstExtras = firstPlan ? await uiV2("ilkdeneyim", user.id) : false;
  const mobileHome = native ? (
    <MobileHome
      preps={mobilePreps}
      dayScope={process.env.MOBILE_GUEST_LESSON?.trim().toLowerCase() === "on" ? draftScope(user.id) : undefined}
      lastPrepId={lastStudiedId ?? mobilePreps[0]?.prepId ?? null}
      rememberedPrepId={rememberedPrepId}
      characterName={teacherCharacter(user.user_metadata?.teacher_character).name}
      emptyState={
        firstPlan ? (
          <MobileFirstScreen
            general={firstPlan.general}
            learningGoal={goalText}
            suggestions={firstPlan.chips.map(chip => chip.label)}
            levelLabel={firstPlan.targetLabel}
            curriculumHref={firstPlan.curriculumHref}
            giftGranted={!emailUnverifiedFromMetadata(user.app_metadata)}
            extras={firstExtras}
          />
        ) : undefined
      }
    />
  ) : undefined;

  const panel = (
      <ChatPanel
        mobileHome={mobileHome}
        generalUpload={uploadRoot() ? true : "teacher"}
        homeCockpit={cockpit.length ? <HomeCockpit aside={inviteStrip} /> : undefined}
        homeTools={cockpit.length ? <HomeToolsTray /> : undefined}
        variant="parity"
        composerMode="parity"
        feedbackEnabled={feedbackOn}
        greetingLine={greetingLine}
        greetingSubline={greetingSubline}
        startGreeting={startGreeting}
        showEmptyStarter
        startLabel="Başla"
        heroFooter={heroCards}
        heroLead={heroLead}
        showSubjectPicker
        placeholder="Sor, konuş veya dosya gönder"
        initialConversationId={conversationId}
        initialVoiceLesson={isVoiceConversationTitle(conversation?.title)}
        initialDocumentId={document?.status === "selected" ? document.documentId : undefined}
        initialDocumentTitle={document?.status === "selected" ? document.documentTitle : undefined}
        initialDocumentsOnly={document?.status === "selected" && document.documentsOnly}
        initialPdfIntro={document?.status === "selected" &&
          (document.pdfIntro || Boolean(params.mod === "sinavsiz" && params.belge && !params.sohbet))}
        initialDocumentUnavailable={document?.status === "unavailable"}
        initialMessages={initialMessages}
        initialStudyPrompt={params.mod === "sinavsiz" && params.belge && !params.sohbet && document?.status === "selected"
          ? GENERAL_PDF_PROMPT : !params.sohbet && !params.belge ? samplePrompt(params.ilk) : ""}
        hasDocuments={(count ?? 0) > 0}
        chatCreditCost={chatCost ?? undefined}
        isPremium={isPremium}
        tutorStyleLabel={tutorStyleLabel(style)}
        initialTutorStyle={style}
        followUser={uiOgretmen}
        teacherV2={teacherV2}
        teacherFace={teacherFace}
        teacherCharacterId={preferredTeacher(user.user_metadata)}
        gradeLevel={profile?.grade_level}
        // Öğretmen v3 karşılaması: ad ve (ana ekranda seçili hazırlık yoksa) en son çalışılan hazırlık; ikisi de bu
        // sayfanın zaten okuduğu değerlerden (yeni sorgu yok).
        studentFirstName={teacherV2 ? companionSignals.firstName : undefined}
        fallbackPrep={teacherV2 && continueStep ? { id: continueStep.prepId, title: continueStep.prepTitle } : null}
        // Günlük ruh hali baloncuğu (30 Kasım 2026): günde yalnız bir kez; sunucu bugün kayıt gördüyse sorulmaz.
        dailyMoodAskedToday={teacherV2 ? todayMood != null : undefined}
        todayDailyMood={teacherV2 && todayMood ? dailyMoodFromStored(todayMood) : null}
      />
  );
  const due = !hasConversation && practiceRoot()
    ? await duePractice(createServiceClient(), user.id).catch(() => null) : null;
  const mobileInitialPrepId = native
    ? initialHomePrepId(examStripItems(mobilePreps), mobilePreps, rememberedPrepId, lastStudiedId)
    : null;
  const body = cockpit.length ? (
    <HomeSelectionProvider preps={cockpit} initialPrepId={mobileInitialPrepId}>
      {panel}
    </HomeSelectionProvider>
  ) : (
    panel
  );

  return (
    <ParitySorShell
      home
      homePreps={mobilePreps.map(row => row.prepId)}
      generalUpload
      offerGeneralStudy={nativeApp && prepCount === 0}
      homeGreeting={nativeApp ? (companionSignals.firstName ? `Merhaba ${companionSignals.firstName}` : "Merhaba") : undefined}
      renderId={randomUUID()}
      userInitial={parityUserInitial(profile?.full_name, user.email)}
      userName={parityShellName(profile?.full_name, user.email)}
      avatarEmoji={avatar && !avatar.startsWith("http") ? avatar : null}
      streak={streak}
      account={{ ...account, draftScope: draftScope(user.id) }}
      entitlements={{ firstLesson, examDaysLeft: countdown?.state === "countdown" ? countdown.daysLeft : null }}
      emailUnverified={!account?.isAdmin && emailUnverifiedFromMetadata(user.app_metadata)}
      recentConversations={conversations}
    >
      {/* Faz 11 (teacher.v2): geçmiş paneli, konuşmalar hazırlığa göre. Veriyi kendisi ister (sunucu bütçesine girmez). */}
      {due ? (
        <a className="cp-exam-continue cp-exam-continue--primary" href={due.href}>
          Bugünün uygulaması · {due.concept}
        </a>
      ) : null}
      {teacherV2 ? <TutorHistoryPanel activeConversationId={conversationId ?? null} /> : null}
      {uiOgretmen ? (
        <div className="cx-ui-scope" data-ui="ogretmen">
          {body}
        </div>
      ) : (
        body
      )}
    </ParitySorShell>
  );
}
