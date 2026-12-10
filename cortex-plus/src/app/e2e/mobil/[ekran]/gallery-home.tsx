"use client";

import { useRef, useState } from "react";
import { Bell, Flame, Zap } from "lucide-react";
import { MobileHome } from "@/components/mobile/mobile-home";
import { MobileTabBar } from "@/components/mobile/mobile-tab-bar";
import { PlusSheet } from "@/components/mobile/plus-sheet";
import type { HomePrep } from "@/lib/mobile/home";

/** Galeri (PR-4A): ana ekranın ve "+" sayfasının sabit örnek veriyle çizimi. Gerçek sayfalar 4B'de bağlanır. */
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
  const top = (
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
  );
  return (
    <>
      <MobileHome
        top={top}
        preps={preps}
        lastPrepId={preps[0]?.prepId ?? null}
        resumeTopic={preps.length ? "Hücre bölünmesi" : null}
        emptyState={emptyState}
      />
      <MobileTabBar ref={plusRef} active="home" plusOpen={plusOpen} onPlus={() => setPlusOpen((open) => !open)} />
      <PlusSheet open={plusOpen} onOpenChange={setPlusOpen} lastPrepId={preps[0]?.prepId ?? null} returnFocusRef={plusRef} />
    </>
  );
}
