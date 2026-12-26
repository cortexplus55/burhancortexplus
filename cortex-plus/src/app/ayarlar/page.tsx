import { ConversationModeSetting } from "@/components/settings/conversation-mode-setting";
import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  BookOpenCheck,
  ChevronRight,
  CreditCard,
  FileText,
  Gauge,
  GraduationCap,
  Receipt,
  Scale,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { NO_FEATURE_LOCK_SENTENCE, WELCOME_GIFT_SENTENCE } from "@/lib/billing/free-tier-copy";
import { AppShell } from "@/components/layout/app-shell";
import { AccountDeletionPanel } from "@/components/profile/account-deletion-panel";
import { ACCOUNT_DELETION_COPY } from "@/lib/privacy/account-deletion-copy";
import { CookiePreferencesButton } from "@/components/legal/cookie-banner";
import { EmailChangeCard } from "@/components/profile/email-change-card";
import { EmailPreferencesCard } from "@/components/profile/email-preferences-card";
import { NotificationPreferencesPanel } from "@/components/notifications/notification-preferences-panel";
import { publicPreferences } from "@/lib/notifications/preference-api";
import { loadNotificationPreferences } from "@/lib/notifications/preferences";
import { AppearanceRow } from "@/components/parity/appearance-row";
import { FeedbackSettings } from "@/components/parity/feedback-settings";
import { requireUser } from "@/lib/auth/session";
import { getSessionUserContext } from "@/lib/auth/session-context";
import { formatDate } from "@/lib/format";
import { displayEmail } from "@/lib/auth/apple-relay";
import { oauthOnlyProvider } from "@/lib/auth/find-user";
import { loadAuthProviders } from "@/lib/auth/provider-settings";
import { signInMethodRows } from "@/lib/auth/sign-in-methods";
import { SignInMethodsCard } from "@/components/settings/sign-in-methods-card";
import { getStudentAccountContext } from "@/lib/student/account-context";
import { createServiceClient } from "@/lib/supabase/server";
import { FounderBadge } from "@/components/student/founder-chip";
import { DialogLink } from "@/components/parity/dialog-link";
import { WorkCapacityCard } from "@/components/profile/work-capacity-card";
import { TutorMemoryCard } from "@/components/settings/tutor-memory-card";
import { TeacherCharacterSetting } from "@/components/settings/teacher-character-setting";
import { teacherCharacterFromMetadata } from "@/lib/teacher/characters";
import { AppLockSetting } from "@/components/native/app-lock-setting";
import { DuelBlocksCard } from "@/components/settings/duel-blocks-card";
import { TestimonialConsentCard } from "@/components/settings/testimonial-consent-card";
import { DataExportCard } from "@/components/settings/data-export-card";
import { SafetyConsentCard } from "@/components/settings/safety-consent-card";
import { StoreManageRow } from "@/components/settings/store-manage-row";
import "@/styles/report-card.css";

export const metadata = { title: "Ayarlar" };

/*
  Ayarlar: bütün ayarların tek adresi (8 Kasım 2026, ürün sahibi: "hangisi daha mantıklı ve premium ise").
  Önce üç yer vardı: profil sayfası, Ayarlar penceresi ve bu sayfa; tema seçimi üçünde ayrı ayrıydı. Şimdi profil
  sayfasındaki "Ayarlar" düğmesi, üst menü ve sohbetin "Tüm ayarlar"ı buraya gelir. Ad, avatar, rol, okul ve öğrenme
  tercihleri satırları düzenleme penceresini doğru sekmeyle açar (`?dialog=profile&sekme=…`).
*/
type Row = { href: string; icon: LucideIcon; title: string; hint: string };

function SettingsRows({ rows }: { rows: Row[] }) {
  return (
    <ul className="cp-set-rows">
      {rows.map(({ href, icon: Icon, title, hint }) => {
        const RowLink = href.includes("dialog=") ? DialogLink : Link;
        return (
        <li key={href}>
          <RowLink href={href} className="cp-set-row">
            <span className="cp-set-row-icon" aria-hidden>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="cp-set-row-text">
              <strong>{title}</strong>
              <span>{hint}</span>
            </span>
            <ChevronRight className="cp-set-row-chev h-4 w-4" aria-hidden />
          </RowLink>
        </li>
        );
      })}
    </ul>
  );
}

function Group({ title, description, children, tone, id, studioId }: { id?: string; studioId?: 124 | 125; title: string; description?: string; children: React.ReactNode; tone?: "danger" }) {
  return (
    <section id={id} {...(studioId && studioScreen(studioId))} className={tone === "danger" ? "cp-set-group cp-set-group--danger" : "cp-set-group"}>
      <h2 className="cp-set-group-title">
        {studioId === 125 ? <span className="v2-gem v2-gem-14" aria-hidden /> : null}
        {title}
      </h2>
      {description ? <p className="cp-set-group-desc">{description}</p> : null}
      <div className="cp-set-group-body">{children}</div>
    </section>
  );
}

export default async function AyarlarPage() {
  const { supabase, user } = await requireUser();

  // Okumalar paralel (2 Kasım 2026, O12). Faz 2: plan ve kredi özeti oturum bağlamından (kabukla aynı istek içi
  // okuma); profilin iki ayrı okuması tek sorgu; kampanya izni de aynı turda (eskiden ayrı, sonraki turdaydı).
  // Faz 6 (20 Kasım 2026): bildirim tercihleri kendi deposundan (sunucu anahtarı + kullanıcı süzgeci); tablo henüz
  // yoksa depo eski hatırlatma sütununu okur. Ad, avatar, okul ve sınıf ayrı profil sorgusu yerine kabukla aynı
  // oturum bağlamından (istekte bir kez; profil güncellemesi bağlamı tazeler): sayfanın sorgu sayısı değişmedi.
  const service = createServiceClient();
  // G-3: Giriş yöntemlerinde "Bağla" yalnız elle bağlama açıkken; açık sağlayıcılar (Supabase'in herkese açık ayar ucu,
  // 5 dk önbellek) yalnız o zaman okunur, kapalıyken sayfanın istek sayısı değişmez.
  const manualLinking = process.env.AUTH_MANUAL_LINKING?.trim().toLowerCase() === "on";
  const [{ data: deletionRequest }, account, sessionContext, { data: marketingPref }, enabledProviders, notificationPrefs] = await Promise.all([
    supabase
      .from("data_deletion_requests")
      .select("id, status, requested_at")
      .eq("user_id", user.id)
      .order("requested_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    getStudentAccountContext(supabase, user.id),
    getSessionUserContext(user.id, { client: supabase }),
    // Kampanya izni yalnız sunucu anahtarıyla okunur (satır güvenliği tarayıcıya kapalı). 7 Kasım 2026.
    service.from("email_preferences").select("marketing").eq("user_id", user.id).maybeSingle(),
    manualLinking ? loadAuthProviders() : Promise.resolve(null),
    loadNotificationPreferences(service, user.id),
  ]);
  // Okuma düşerse ad "Öğrenci" varsayılır.
  const profile = sessionContext.profile;

  const name = (profile?.full_name as string | null)?.trim() || "Öğrenci";
  const avatarRaw = (profile?.avatar_url as string | null) ?? null;
  // Avatar yalnız emoji olarak saklanıyor; adres gibi görünen eski değer baş harfe düşer.
  const avatar = avatarRaw && !/^https?:|\//.test(avatarRaw) ? avatarRaw : name.slice(0, 1).toLocaleUpperCase("tr-TR");
  const school = (profile?.school_name as string | null)?.trim() || null;
  const grade = (profile?.grade_level as string | null)?.trim() || null;
  // Merkezi Kredi (3 Aralık 2026): "Kredin" kartı iki havuzu kredi olarak yazar (adet karşılığı yok).
  const credits = account.credits ?? null;
  const showCapacity = !account.isAdmin && credits !== null && !credits.unlimited;
  const planLabel = account.isAdmin ? null : account.isPremium ? (account.subscriptionBadge ?? "Plus") : "Ücretsiz";

  return (
    <AppShell studioId={122} title="Ayarlar" width="read">
      <div className="cp-set-page">
        <nav className="v2-settings-tabs" aria-label="Ayarlara hızlı erişim">
          <a href="#ses">Ses</a>
          <a href="#bildirimler">Bildirimler</a>
          <a href="#hesap">Hesap</a>
        </nav>
        <ConversationModeSetting />

        <section className="cp-set-hero" aria-label="Hesabın">
          <span className="cp-set-avatar" aria-hidden>
            {avatar}
          </span>
          <span className="cp-set-hero-text">
            <strong>{name}</strong>
            <span>{[grade, school].filter(Boolean).join(" · ") || displayEmail(user.email)}</span>
            <span className="cp-set-hero-plan">
              {account.isAdmin ? (
                <FounderBadge />
              ) : (
                <span className={account.isPremium ? "cp-set-plan cp-set-plan--plus" : "cp-set-plan"}>{planLabel}</span>
              )}
            </span>
          </span>
          <DialogLink href="/ayarlar?dialog=profile&sekme=hesap" className="cp-set-hero-edit">
            Profili düzenle
          </DialogLink>
        </section>

        <Group title="Profil ve öğrenme">
          <SettingsRows
            rows={[
              { href: "/ayarlar?dialog=profile&sekme=hesap", icon: UserRound, title: "Ad ve avatar", hint: name },
              { href: "/ayarlar?dialog=profile&sekme=okul", icon: GraduationCap, title: "Okulum", hint: school ?? "Okulunu seç: okul sıralaması ve paylaşılan hazırlıklar" },
              { href: "/ayarlar?dialog=profile&sekme=tercihler", icon: BookOpenCheck, title: "Öğrenme tercihleri", hint: "Öğretmen stili, günlük hedef, öneriler, okuma ve ses" },
            ]}
          />
          {/* Öğretmen karakteri (10 Aralık 2026, PR-3): seçim oturum kaydında; sayfa ek sorgu yapmaz. */}
          <TeacherCharacterSetting initial={teacherCharacterFromMetadata(user.user_metadata)} />
        </Group>

        {/* Öğretmen v3 (teacher.v2): öğretmen notları. Sorgu bütçesine girmez; bileşen notları açılınca uçtan ister,
            bayrak kapalıyken uç 404 döner ve bölüm hiç görünmez. */}
        <TutorMemoryCard />

        <Group
          title="Plan ve kullanım"
          description={
            account.isAdmin
              ? "Kurucu hesabında kredi sınırı yok."
              : account.isPremium
                ? "Plus aboneliğin aktif."
                : `Ücretsiz plandasın. ${WELCOME_GIFT_SENTENCE} ${NO_FEATURE_LOCK_SENTENCE}`
          }
        >
          {showCapacity && credits ? <WorkCapacityCard credits={credits} /> : null}
          <SettingsRows
            rows={[
              { href: "/krediler", icon: Gauge, title: "Kredi & Kullanım", hint: "Kredin ve son işlemlerin" },
              ...(account.isAdmin
                ? []
                : [
                    {
                      href: "/pay",
                      icon: CreditCard,
                      title: "Abonelik",
                      hint: account.isPremium ? "Planın ve Ek Kredi" : "Paketler ve Ek Kredi",
                    },
                  ]),
              { href: "/odemeler", icon: Receipt, title: "Ödemeler", hint: "Makbuzlar ve sözleşme örnekleri" },
            ]}
          />
          {account.isPremium && !account.isAdmin ? <StoreManageRow /> : null}
        </Group>

        <Group title="Görünüm" description="Uygulamanın teması. Sistem, cihazının ayarını izler.">
          <AppearanceRow />
        </Group>

        {/* Oyunlaştırma (5 Aralık 2026): ses ve titreşim varsayılan açık; kütüphanede ya da sessiz ortamda buradan kapatılır. */}
        <Group title="Ses ve titreşim" description="Doğru cevapta, etkinlik bitince ve seviye atlayınca kısa bir ses ve titreşim. Bu cihazda geçerli.">
          <FeedbackSettings />
        </Group>

        {/*
          Faz 6 (20 Kasım 2026): bildirim ve e-posta tercihlerinin tek yeri. Eski tek "Çalışma hatırlatması" anahtarı
          bu panele katıldı; kampanya izni (yasal onay kanıtıyla) kendi kartında aynen duruyor.
        */}
        <Group
          id="bildirimler"
          studioId={124}
          title="Bildirim ve E-Posta Tercihleri"
          description="Hesabınla ilgili bilgilendirmeler (doğrulama, ödeme, iade) her zaman gelir; aşağıdakileri istediğin gibi ayarla. Günde en fazla bir hatırlatma gönderiyoruz."
        >
          <NotificationPreferencesPanel initial={publicPreferences(notificationPrefs)} mode={{ kind: "session" }} />
          <EmailPreferencesCard initial={{ marketing: marketingPref?.marketing === true }} />
        </Group>

        <Group id="hesap" title="Giriş ve güvenlik" description="Giriş yaptığın adres ve şifren.">
          <EmailChangeCard
            email={user.email ?? null}
            signInProvider={oauthOnlyProvider(user)}
            pendingEmail={(user as { new_email?: string | null }).new_email ?? null}
            hasPasswordLogin={
              (user.identities ?? []).some((identity) => identity.provider === "email") ||
              user.app_metadata?.provider === "email"
            }
          />
          {/* G-3 (10 Aralık 2026): E-posta ve şifre, Google, Apple; elle bağlama açıksa "Bağla" ve "Kaldır". */}
          <SignInMethodsCard
            rows={signInMethodRows({
              identities: user.identities ?? [],
              email: user.email ?? null,
              manualLinking,
              enabled: enabledProviders,
            })}
            nativeOAuth={process.env.MOBILE_NATIVE_OAUTH?.trim().toLowerCase() === "on"}
            appleNative={process.env.MOBILE_APPLE_NATIVE?.trim().toLowerCase() === "on"}
          />
          {/* Mobil uygulamada yüz tanıma / parmak izi kilidi (26 Kasım 2026); web'de ve eski sürümde çizilmez. */}
          <AppLockSetting />
        </Group>

        <Group studioId={125} title="Gizlilik ve yasal" description="Verilerinin nasıl işlendiğini ilgili metinlerden inceleyebilirsin.">
          <SettingsRows
            rows={[
              { href: "/gizlilik", icon: ShieldCheck, title: "Gizlilik politikası", hint: "Hangi veriyi neden tutuyoruz" },
              { href: "/kvkk", icon: FileText, title: "KVKK aydınlatma metni", hint: "Hakların ve başvuru yolu" },
              { href: "/kullanim-kosullari", icon: Scale, title: "Kullanım koşulları", hint: "Hizmetin kuralları" },
              { href: "/cerez-politikasi", icon: FileText, title: "Çerez politikası", hint: "Hangi çerezleri kullanıyoruz" },
              { href: "/destek?konu=kvkk", icon: ShieldCheck, title: "Kişisel veri başvurusu", hint: "Verilerin hakkında talep gönder" },
              { href: "#hesabi-sil", icon: Trash2, title: "Hesabımı kalıcı olarak sil", hint: "Hesabını ve verilerini sil" },
            ]}
          />
          <CookiePreferencesButton className="cp-set-inline-btn" />
          {/* Düelloda engellenen oyuncular (26 Kasım 2026, App Store 1.2): liste açılınca okunur. */}
          <DuelBlocksCard />
          {/* Öğrenci yorumu gösterim izni (11 Aralık 2026, L-4): yalnız yorumu olana görünür, kart kendisi sorar. */}
          <TestimonialConsentCard />
          <SafetyConsentCard />
          {/* G7 (17 Aralık 2026): Verilerimi indir; bayrak `privacy_v2` kapalıyken kart kendisi gizlenir. */}
          <DataExportCard />
        </Group>

        {/*
          Silme bir ekip işi değil: talep anında işleniyor, yarım kalırsa günlük cron yeniden deniyor
          (processPendingDeletionRequests). 26 Kasım 2026 (App Store 5.1.1(v), Google Play): kalıcı silme, silinen ve
          kalan veriler, mağaza aboneliği uyarısı; `#hesabi-sil` ile doğrudan açılır.
        */}
        <div id="hesabi-sil">
          <Group title={ACCOUNT_DELETION_COPY.groupTitle} description={ACCOUNT_DELETION_COPY.groupDescription} tone="danger">
            <AccountDeletionPanel
              request={deletionRequest ? { status: deletionRequest.status ?? null } : null}
              requestedAtLabel={deletionRequest ? formatDate(deletionRequest.requested_at) : null}
            />
          </Group>
        </div>
      </div>
    </AppShell>
  );
}
