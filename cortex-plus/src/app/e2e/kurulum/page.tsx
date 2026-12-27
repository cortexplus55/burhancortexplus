import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { ExamNodeSession } from "@/components/parity/exam-node-session";
import { LearnedSkipBar, TargetedFirstBar } from "@/components/parity/learned-skip-bar";
import { KurulumFixture } from "./fixture";
import "@/styles/exam-create-wizard.css";

export const dynamic = "force-dynamic";

/** Uçtan uca fikstür (8 Kasım 2026): tarih adımı, zorluk seçimi ve eğitmen kutusu, veritabanısız. */
export default async function E2eKurulumPage({ searchParams }: { searchParams: Promise<{ tekrar?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const { tekrar } = await searchParams;
  if (tekrar === "hedefli" || tekrar === "atla" || tekrar === "yok") {
    const prepId = "fixture-prep";
    const nodeId = "fixture-node";
    return (
      <ParitySorShell userInitial="Ö" streak={0} chrome="session">
        <ExamNodeSession
          prepId={prepId}
          nodeId={nodeId}
          kind="focused"
          prepTitle="Makroekonomik Göstergeler ve Politikalar"
          topicLabel="Para, LM ve Maliye-Para Politikası Etkileşimi"
          initialFamiliarity="basics"
          reviewOffer={tekrar === "hedefli" ? <TargetedFirstBar prepId={prepId} /> :
            tekrar === "atla" ? <LearnedSkipBar prepId={prepId} nodeId={nodeId} /> : null}
        />
      </ParitySorShell>
    );
  }
  return <KurulumFixture />;
}
