import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { TeacherCharacterSetting } from "@/components/settings/teacher-character-setting";
import { teacherCharacter } from "@/lib/teacher/characters";
import "@/styles/ui-v2-ayarlar.css";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (10 Aralık 2026, PR-3): Ayarlar → "Profil ve öğrenme" → "Öğretmenin" satırı, giriş gerektirmeden.
 * Satır ve pencere gerçek bileşen; kayıt ucu (`/api/teacher/character`) testte taklit edilir. `?karakter=` başlangıç.
 */
export default async function E2eTeacherCharacterPage({ searchParams }: { searchParams: Promise<{ karakter?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  return (
    <div className="cs-app cp-sor-root">
      <main className="cp-sor-main">
        <div className="cp-set-page">
          <section className="cp-set-group">
            <h2 className="cp-set-group-title">Profil ve öğrenme</h2>
            <div className="cp-set-group-body">
              <TeacherCharacterSetting initial={teacherCharacter(params.karakter).id} />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
