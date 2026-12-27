"use client";

import { useState } from "react";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { ExamNodeSession } from "@/components/parity/exam-node-session";
import { fixtureAccount } from "../ana-ekran/fixture";

/** Eğitmene giden istekler; e2e testi okur (hangi sorunun konuşması gitti). */
declare global {
  interface Window {
    __coachCalls?: { itemText?: string; messages?: { role: string; content: string }[] }[];
  }
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** Sahte ağ: eğitmen kısa bir gecikmeyle cevap verir (yazıyor göstergesi görünsün); oturum eylemleri başarı döner. */
function installFetch(voice: boolean) {
  if (typeof window === "undefined") return;
  const real = window.fetch.bind(window);
  window.__coachCalls = [];
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/api/learning/exam-prep/coach")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { itemText?: string; messages?: { role: string; content: string }[] };
      window.__coachCalls!.push(body);
      await new Promise((resolve) => setTimeout(resolve, 400));
      const last = body.messages?.at(-1)?.content ?? "";
      const reply = last.includes("ipucu")
        ? "Kökteki **anahtar ifadeye** bak: hangi değişim insanları bir yere bağladı?"
        : "Bu soru **yerleşik yaşamı** yokluyor.\n\n- Tarımla insanlar toprağa bağlandı.\n- Toprak sahiplenilince mülkiyet güçlendi.\n\nSence hangi şık bu bağı anlatıyor?";
      return json({ reply });
    }
    if (!url.includes("/api/learning/exam-prep/node")) return real(input, init);
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    if (body.action === "complete") return json({ ok: true, score: 0, total: voice ? 0 : 2 });
    return json({ ok: true, contentVersion: 2, generationId: "fixture-gen" });
  };
}

const QUIZ = {
  type: "quiz",
  title: "Konu testi",
  questions: [
    {
      text: "Tarım topluluklarında mülkiyet anlayışı hangi gelişmeyle güçlenmiştir?",
      options: ["Yerleşik yaşamın yaygınlaşmasıyla", "Göçebe hayvancılığın artmasıyla", "Avcılığın yasaklanmasıyla", "Ticaret yollarının kapanmasıyla", "Yazının unutulmasıyla"],
      correct: ["Yerleşik yaşamın yaygınlaşmasıyla"],
      multi: false,
      explanation: "Tarımla birlikte insanlar toprağa bağlandı; toprak sahiplenildi.",
    },
    {
      text: "Yazının bulunmasının doğrudan sonucu hangisidir?",
      options: ["Tarih çağlarının başlaması", "Tarımın sona ermesi", "Kentlerin dağılması", "Göçebeliğin artması", "Madenciliğin durması"],
      correct: ["Tarih çağlarının başlaması"],
      multi: false,
      explanation: "Yazı, tarih çağlarının başlangıcı kabul edilir.",
    },
  ],
};

const TRUE_FALSE = {
  type: "true_false",
  title: "Doğru / Yanlış",
  items: [
    { text: "Yazının bulunması tarih çağlarını başlatmıştır.", correct: true, explanation: "Yazı, tarih çağlarının başlangıcıdır." },
    { text: "Göçebe topluluklar ilk kentleri kurmuştur.", correct: false, explanation: "İlk kentler yerleşik tarım topluluklarınca kuruldu.", correctedStatement: "İlk kentleri yerleşik tarım toplulukları kurmuştur." },
  ],
};

/** Yalnız test fikstürü (E2E_FIXTURE=1). Veritabanı ve model yok. */
export function EgitmeneSorFixture({ kind }: { kind: "quiz" | "true_false" | "qa" }) {
  useState(() => {
    installFetch(kind === "qa");
    return true;
  });
  return (
    <ParitySorShell userInitial="Ö" streak={0} account={fixtureAccount(false)} chrome="session">
      <ExamNodeSession
        prepId="fixture-prep"
        nodeId="fixture-node"
        kind={kind}
        prepTitle="9. sınıf Tarih"
        topicLabel={kind === "qa" ? "Döviz kurları ve açık ekonomi" : "İlk çağ uygarlıkları"}
        todayMood={null}
        initialFamiliarity="basics"
        resumeEnabled
        initialResume={{
          ok: true,
          resumed: true,
          attemptId: "fixture-attempt",
          generationId: "fixture-gen",
          contentVersion: 1,
          payload: kind === "qa" ? { type: "voice" } : kind === "quiz" ? QUIZ : TRUE_FALSE,
          voiceMode: kind === "qa",
        }}
      />
    </ParitySorShell>
  );
}
