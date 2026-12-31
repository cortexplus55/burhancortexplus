import Link from "next/link";
import { notFound } from "next/navigation";
import { DuelPlay } from "@/components/duel/duel-play";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { publicQuestions, type DuelQuestion } from "@/lib/learning/duel";
import { isBotLevel } from "@/lib/learning/duel-bot";
import { DUEL_NOTE_SHARE_WARNING, duelSignupHref } from "@/lib/learning/duel-share";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { DUEL_V2_FLAG } from "@/lib/entitlements/config";
import { appOrigin } from "@/lib/app-url";
import { duelAudience } from "@/lib/learning/duel-group";
import { loadDuelBoard } from "@/lib/learning/duel-board";
import "@/styles/duel.css";
import "@/styles/ui-v2-duello.css";
import "@/styles/ui-v2-sik.css";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";
import { MAIN_CONTENT_ID } from "@/lib/ui/main-content";

export const metadata = {
  title: "Düello",
  description: "Aynı sorularda arkadaşınla yarış.",
};
export const dynamic = "force-dynamic";

/**
 * Paylaşılan düello — hesapsız açılıyor (kıyas ürünü: "hesap gerekmiyor").
 * Sayfa servis anahtarıyla okur ama tarayıcıya yalnızca soru metni ve
 * şıklar gider; doğru cevaplar sunucuda kalır.
 */
export default async function DuelPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ bot?: string }>;
}) {
  // Kod küçük harfle üretiliyor; elle büyük harfle yazılan adres de aynı düelloyu açsın.
  const code = (await params).code.toLowerCase();
  if (!/^[a-z0-9]{6,16}$/.test(code)) notFound();
  // Hazırlıktan "AI rakiple hemen başla" (29 Ekim 2026): bot düzeyi seçili açılır.
  const botParam = (await searchParams).bot;
  const initialBot = isBotLevel(botParam) ? botParam : null;

  const service = createServiceClient();
  const { data: duel } = await service
    .from("prep_duels")
    .select("id, title, topic_label, questions, creator_id, exam_prep_id")
    .eq("share_code", code)
    .maybeSingle();
  if (!duel) notFound();

  let signedIn = false;
  let userId: string | null = null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    signedIn = Boolean(data.user);
    userId = data.user?.id ?? null;
  } catch {
    signedIn = false;
  }

  // Sıralama görüntüleyene göre süzülür: gizlenen ve süzgece takılan adlar "Oyuncu", engellenenler yok (26 Kasım 2026).
  const questions = (Array.isArray(duel.questions) ? duel.questions : []) as DuelQuestion[];
  const audience = await duelAudience(service, duel, userId, questions.length).catch(() => null);
  const [{ data: creator }, board] = await Promise.all([
    service.from("profiles").select("full_name, referral_code").eq("id", duel.creator_id).maybeSingle(),
    loadDuelBoard(service, duel, userId, audience),
  ]);
  const [duelloV2, sik] = await Promise.all([uiV2("duello", userId), uiV2("sik", userId)]);
  // Paylaşım uyarısı (15 Kasım 2026, düello 9B, `duel.v2` arkasında): yalnız kurucuya ve düello kendi notundan yazıldıysa.
  let shareWarning: string | null = null;
  if (userId && userId === duel.creator_id && duel.exam_prep_id && (await isFeatureEnabled(service, DUEL_V2_FLAG, userId))) {
    const { data: prep } = await service
      .from("exam_preps")
      .select("document_id")
      .eq("id", duel.exam_prep_id as string)
      .maybeSingle();
    if (prep?.document_id) shareWarning = DUEL_NOTE_SHARE_WARNING;
  }

  const creatorName = String(creator?.full_name ?? "").trim().split(/\s+/)[0] || "Bir arkadaşın";

  return (
    <UiScope keys={[...(duelloV2 ? ["duello"] : []), ...(sik ? ["sik"] : [])]}>
    <main id={MAIN_CONTENT_ID} className="cp-duel-page">
      <header className="cp-duel-top">
        <Link href="/" className="cp-duel-logo">
          cortex<span>plus</span>
        </Link>
      </header>
      <DuelPlay
        code={code}
        title={duel.title as string}
        topic={(duel.topic_label as string | null) ?? null}
        creatorName={creatorName}
        questions={publicQuestions(questions)}
        initialBoard={board}
        signedIn={signedIn}
        viewerId={userId}
        study={userId ? { owner: userId === duel.creator_id, active: !!audience?.entry } : undefined}
        initialBot={initialBot}
        shareUrl={`${appOrigin()}/duello/${code}`}
        signupHref={duelSignupHref((creator as { referral_code?: string | null } | null)?.referral_code)}
        neutralBot={duelloV2}
        shareWarning={shareWarning}
      />
    </main>
    </UiScope>
  );
}
