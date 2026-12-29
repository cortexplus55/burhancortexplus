import { SettingsSearch } from "./settings-search";
import { ConversationModeSetting } from "@/components/settings/conversation-mode-setting";
import { FounderBadge } from "@/components/student/founder-chip";
import { DialogLink } from "@/components/parity/dialog-link";

type SettingsOverviewProps = {
  avatar: string;
  name: string;
  subtitle: string | null | undefined;
  planLabel: string | null;
  premium: boolean;
  admin: boolean;
};

export function SettingsOverview({ avatar, name, subtitle, admin, premium, planLabel }: SettingsOverviewProps) {
  return (
    <>
      <nav className="v2-settings-tabs" aria-label="Ayarlara hızlı erişim">
        <a href="#ses">Ses</a>
        <a href="#bildirimler">Bildirimler</a>
        <a href="#hesap">Hesap</a>
      </nav>
      <SettingsSearch />
      <ConversationModeSetting />

      <section className="cp-set-hero" aria-label="Hesabın">
        <span className="cp-set-avatar" aria-hidden>
          {avatar}
        </span>
        <span className="cp-set-hero-text">
          <strong>{name}</strong>
          <span>{subtitle}</span>
          <span className="cp-set-hero-plan">
            {admin ? (
              <FounderBadge />
            ) : (
              <span className={premium ? "cp-set-plan cp-set-plan--plus" : "cp-set-plan"}>{planLabel}</span>
            )}
          </span>
        </span>
        <DialogLink href="/ayarlar?dialog=profile&sekme=hesap" className="cp-set-hero-edit">
          Profili düzenle
        </DialogLink>
      </section>
    </>
  );
}
