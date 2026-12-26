"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { BookOpenCheck, Layers } from "lucide-react";
import {
  VOICE_RECAP_CARDS_LABEL,
  VOICE_RECAP_QUIZ_LABEL,
  VOICE_RECAP_TITLE,
  voiceRecapHrefs,
} from "@/lib/tutor/realtime/voice-recap";
import "@/styles/realtime-voice.css";

/**
 * Sesli görüşmenin sonundaki iki kısayol (4 Aralık 2026): konuşmadan Kartlar ve Konu Testi. Tıklanana kadar kredi
 * düşmez; bağlantı Çalışma Stüdyosu'nu konuşma kaynağıyla açar ve üretimi başlatır. Görüşme bitince sohbet akışında ve
 * geçmişteki sesli görüşme kaydının altında çizilir.
 */
export function VoiceRecapChips({ conversationId, compact = false }: { conversationId: string; compact?: boolean }) {
  const hrefs = voiceRecapHrefs(conversationId);
  return (
    <nav {...studioScreen(146)} className="cx-rv-recap" data-compact={compact ? "true" : undefined} aria-label={VOICE_RECAP_TITLE}>
      {compact ? null : <p className="cx-rv-recap-title">{VOICE_RECAP_TITLE}</p>}
      <div className="cx-rv-recap-row">
        <Link href={hrefs.cards} className="cx-rv-recap-chip" data-recap="cards">
          <Layers aria-hidden="true" />
          {VOICE_RECAP_CARDS_LABEL}
        </Link>
        <Link href={hrefs.quiz} className="cx-rv-recap-chip" data-recap="quiz">
          <BookOpenCheck aria-hidden="true" />
          {VOICE_RECAP_QUIZ_LABEL}
        </Link>
      </div>
    </nav>
  );
}
