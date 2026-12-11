"use client";

import { useRef, useState } from "react";
import { Bell, Flame, Zap } from "lucide-react";
import { MobileHome } from "@/components/mobile/mobile-home";
import { PlusSheet } from "@/components/mobile/plus-sheet";
import { StudentBottomNav } from "@/components/parity/student-bottom-nav";
import type { HomePrep } from "@/lib/mobile/home";
import { fixtureCallback } from "../../fixture-callback";

/**
 * Galeri (PR-4A; T-1 ile son hâli): ana ekranın, alt çubuğun ve "+" sayfasının sabit örnek veriyle çizimi. Üst satır
 * kabuğun "Merhaba {Ad}" + seri + kredi + çan satırının benzeri; alt çubuk kabuğun kendi parçası.
 */
export function GalleryHome({
  preps,
  plusOpen: initialPlus = false,
  emptyState,
}: {
  preps: HomePrep[];
  plusOpen?: boolean;
  emptyState?: React.ReactNode;
}) {
  const [plusOpen, setPlusOpen] = useState(initialPlus);
  const plusRef = useRef<HTMLButtonElement | null>(null);
  return (
    <div className="cp-sor-root cp-sor-root--home cxm-gallery-shell">
      <header className="cxm-hometop">
        <strong>Merhaba Deniz</strong>
        <span className="cxm-hometop-pills">
          <span className="cxm-hometop-pill" aria-label="Seri: 5 gün">
            <Flame aria-hidden /> 5
          </span>
          <span className="cxm-hometop-pill" aria-label="Kredi: 25">
            <Zap aria-hidden /> 25
          </span>
          <span className="cxm-hometop-pill cxm-hometop-bell" aria-label="Bildirimler">
            <Bell aria-hidden />
          </span>
        </span>
      </header>
      <MobileHome preps={preps} lastPrepId={preps[0]?.prepId ?? null} characterName="Bilge" emptyState={emptyState} />
      <StudentBottomNav
        pathname="/ogretmen"
        profileLabel="Profil"
        plusOpen={plusOpen}
        onPlus={() => setPlusOpen((open) => !open)}
        plusRef={plusRef}
        onLibrary={fixtureCallback("onLibrary")}
      />
      <PlusSheet open={plusOpen} onOpenChange={setPlusOpen} lastPrepId={preps[0]?.prepId ?? null} returnFocusRef={plusRef} />
    </div>
  );
}
