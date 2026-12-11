"use client";

import { ShareCardButton } from "@/components/share/share-card-button";
import type { ShareProfile } from "@/components/share/share-card-dialog";
import type { ShareCardInput } from "@/lib/share/share-card";

const FULL: { label: string; card: ShareCardInput }[] = [
  { label: "Seriyi paylaş", card: { kind: "streak", days: 12 } },
  { label: "Seviyeni paylaş", card: { kind: "level", level: 7, stars: 1240 } },
  { label: "Sınav kartını paylaş", card: { kind: "exam", prepTitle: "Örnek hazırlık", baseline: 42, score: 78 } },
  { label: "Sonucunu paylaş", card: { kind: "activity", activity: "Konu testi", correct: 4, total: 5, topic: "Örnek konu" } },
];

const EMPTY: { label: string; card: ShareCardInput }[] = [
  { label: "Seriyi paylaş", card: { kind: "streak", days: 1 } },
  { label: "Seviyeni paylaş", card: { kind: "level", level: 1, stars: 40 } },
  { label: "Sınav kartını paylaş", card: { kind: "exam", prepTitle: "Örnek hazırlık", baseline: 70, score: 64 } },
  { label: "Sonucunu paylaş", card: { kind: "activity", activity: "Konu testi", correct: 0, total: 5, topic: "Örnek konu" } },
];

export function ShareFixture({ empty, nameAllowed }: { empty: boolean; nameAllowed: boolean }) {
  const profile: ShareProfile = {
    inviteUrl: "https://cortexplus.app/?ref=ORNEK1",
    name: nameAllowed ? "Deniz" : null,
    nameAllowed,
  };
  const items = empty ? EMPTY : FULL;
  return (
    <main className="cp-sor-main" style={{ padding: 24, display: "grid", gap: 12, justifyItems: "start" }}>
      <h1 style={{ fontSize: 20, fontWeight: 700 }}>Paylaşım kartları</h1>
      {items.map((item) => (
        <ShareCardButton key={item.label} card={item.card} label={item.label} profile={profile} />
      ))}
      {empty ? <p data-testid="share-empty">Bu verilerle kart sunulmaz.</p> : null}
    </main>
  );
}
