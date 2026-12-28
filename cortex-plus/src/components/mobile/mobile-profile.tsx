"use client";

import { SettingsSearch } from "@/components/settings/settings-search";
import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { ChevronRight, Flame, ListTodo, Star, Zap } from "lucide-react";
import { OPEN_STREAK_EVENT, ProfileRing, ProfileShareRow } from "@/components/parity/profile-identity";
import { useCreditWallet } from "@/lib/credits/wallet-store";
import { meterValue, type WalletSummary } from "@/lib/credits/wallet-view";
import { levelInfo } from "@/lib/stars/level";
import { weekLessonsLine, type ProfileWeekStats } from "@/lib/mobile/profile-week";
import type { PlanIdentity } from "@/lib/student/plan-identity";
import type { ProfileDay } from "@/lib/student/profile-dashboard";
import { cn } from "@/lib/utils";
import "@/styles/mobile.css";

/**
 * Uygulamadaki profilin üst blokları (10 Aralık 2026, mobil kalite paketi PR-5): kimlik ve kredi, günlük hedef,
 * seviye ve yıldız (günlük görev kısayolu), bu hafta. Hepsi gerçek kayıttan; veri yoksa blok çizilmez ya da dürüst
 * boş durum. Altında bugünkü profil listesi (ayarlar, plan, hesap) aynen kalır.
 */
export function MobileProfile({
  memoryAvailable = false,
  name,
  initial,
  identity,
  meta,
  credits,
  stars,
  streak,
  week,
  stats,
}: {
  memoryAvailable?: boolean;
  name: string;
  initial: string;
  identity: PlanIdentity;
  meta: string;
  credits: WalletSummary | null;
  stars: number | null;
  streak: number | null;
  /** Bu haftanın yedi günü (pazartesi başlar), çalışılan gün dolu. */
  week: readonly ProfileDay[];
  stats: ProfileWeekStats;
}) {
  const wallet = useCreditWallet(credits).summary;
  const level = typeof stars === "number" ? levelInfo(stars) : null;
  const max = Math.max(1, ...stats.days.map((day) => day.count));
  const openStreak = () => window.dispatchEvent(new Event(OPEN_STREAK_EVENT));

  return (
    <div {...studioScreen(117)} className="cxm-profile">
      <section className="cxm-profile-id" aria-label="Hesabın">
        <ProfileRing initial={initial} identity={identity} size="l" />
        <div className="cxm-profile-id-text">
          <h1 className="cxm-profile-name">{name}</h1>
          {meta ? <span className="cxm-profile-meta">{meta}</span> : null}
          <Link href="/krediler" className="cxm-profile-credits">
            <Zap aria-hidden />
            {wallet?.unlimited ? "Sınırsız" : `${meterValue(wallet)} Kredi`}
            <span className="cxm-profile-plan">· {identity.label}</span>
          </Link>
        </div>
      </section>
      <SettingsSearch profile memoryAvailable={memoryAvailable} />

      {stats.goalMinutes ? (
        <section className="cxm-profile-card" aria-labelledby="cxm-profile-goal">
          <div className="cxm-profile-card-head">
            <h2 id="cxm-profile-goal">Günlük hedef</h2>
            <strong className="cxm-profile-goal-min">{stats.goalMinutes} dk</strong>
          </div>
          <ol className="cxm-profile-days" aria-label="Bu hafta çalıştığın günler">
            {week.map((day) => (
              <li key={day.iso} className={cn("cxm-profile-day", day.active && "is-on", day.isToday && "is-today")}>
                <span className="cxm-profile-day-dot" aria-hidden>
                  {day.active ? <Flame /> : null}
                </span>
                <span className="cxm-profile-day-label">{day.label}</span>
                <span className="sr-only">{day.active ? "çalıştın" : "çalışmadın"}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="cxm-profile-card" aria-labelledby="cxm-profile-level">
        <div className="cxm-profile-card-head">
          <h2 id="cxm-profile-level">{level ? `Seviye ${level.level}` : "Seviye"}</h2>
          <span className="cxm-profile-stars">
            <Star aria-hidden />
            {typeof stars === "number" ? `${stars.toLocaleString("tr-TR")} yıldız` : "—"}
          </span>
        </div>
        {level ? (
          <div className="cxm-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={level.pct} aria-label="Sonraki seviyeye">
            <span style={{ width: `${level.pct}%` }} />
          </div>
        ) : null}
        <div className="cxm-profile-row-actions">
          <button type="button" className="cxm-profile-chip" onClick={openStreak}>
            <ListTodo aria-hidden />
            Günlük görevler
          </button>
          <button type="button" className="cxm-profile-chip" onClick={openStreak}>
            <Flame aria-hidden />
            {streak ? `${streak} gün seri` : "Seri"}
          </button>
        </div>
        {/* Paylaşım kartları (L-3): veri yoksa satır yok. */}
        <ProfileShareRow streak={streak} stars={stars} className="cxm-profile-row-actions" itemClassName="cxm-profile-chip" />
      </section>

      <section className="cxm-profile-card" aria-labelledby="cxm-profile-week">
        <div className="cxm-profile-card-head">
          <h2 id="cxm-profile-week">Bu hafta</h2>
        </div>
        <p className="cxm-profile-week-line">{weekLessonsLine(stats.lessonsDone)}</p>
        <ol className="cxm-profile-bars" aria-label="Son 7 günde bitirdiğin etkinlikler">
          {stats.days.map((day) => (
            <li key={day.iso} className={cn("cxm-profile-bar", day.isToday && "is-today")}>
              <span className="cxm-profile-bar-track" aria-hidden>
                <i style={{ height: `${day.count ? Math.max(8, Math.round((day.count / max) * 100)) : 0}%` }} />
              </span>
              <span className="cxm-profile-day-label">{day.label}</span>
              <span className="sr-only">{`${day.count} etkinlik`}</span>
            </li>
          ))}
        </ol>
        <Link href="/ilerleme" className="cxm-profile-more">
          Tüm istatistikler
          <ChevronRight aria-hidden />
        </Link>
      </section>
    </div>
  );
}
