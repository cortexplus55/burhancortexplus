"use client";

import type { ChatAction } from "@/lib/ai/chat-material-link";
import { V3StudioActions } from "@/components/chat/teacher-v3/teacher-v3-reply";

/*
  Yalnız ekranda duran öğretmen kartları (30 Kasım 2026, Sor ekranı orkestrasyonu). Model çağrısı yok, sohbete
  kaydedilmez: öğrenci dosya eklerken bir niyet seçince ya da çok sorulu bir sayfa çözülünce burada durur.
*/

/** "Ders yoluna dönüştür": kurulum sihirbazını dosya ekli açan tek düğme. */
export function V3PathCard({ text, action }: { text: string; action: ChatAction }) {
  return (
    <article className="cx-v3-turn cx-v3-turn--teacher cx-v3-card" data-card="path">
      <p className="cx-v3-card-text">{text}</p>
      <V3StudioActions actions={[action]} />
    </article>
  );
}

/**
 * Çok sorulu sayfa: "Bu sayfada N soru var · N çözüm hakkı". Her soru ayrı sayılır (ürün sahibinin kararı); öğrenci
 * hepsini ya da yalnız sıradakini seçer. Kullanılınca (ya da öbür kart çözerken) düğmeler kapanır.
 */
export function V3SequenceOffer({
  line,
  remaining,
  nextNumber,
  busy,
  done,
  textMode,
  onAll,
  onNext,
  onChat,
}: {
  line: string;
  remaining: number;
  nextNumber: string | null;
  busy: boolean;
  done: boolean;
  /** Yazılı sorular (çözülmeden önce teklif): "Sohbette sor" seçeneği de var. */
  textMode?: boolean;
  onAll: () => void;
  onNext: () => void;
  onChat?: () => void;
}) {
  return (
    <article className="cx-v3-turn cx-v3-turn--teacher cx-v3-card" data-card="sequence" aria-label="Sıradaki sorular">
      <p className="cx-v3-card-text">{line}</p>
      {done ? null : (
        <div className="cx-v3-card-actions" role="group" aria-label="Kaç soru çözülsün?">
          {remaining > 1 ? (
            <button type="button" className="cx-v3-card-btn" data-primary="" disabled={busy} onClick={onAll}>
              {`Hepsini sırayla çöz (${remaining})`}
            </button>
          ) : null}
          <button type="button" className="cx-v3-card-btn" data-primary={remaining > 1 ? undefined : ""} disabled={busy} onClick={onNext}>
            {nextNumber ? `Yalnız ${nextNumber}. soruyu çöz` : "Sıradakini çöz"}
          </button>
          {textMode && onChat ? (
            <button type="button" className="cx-v3-card-btn" disabled={busy} onClick={onChat}>
              Sohbette sor
            </button>
          ) : null}
        </div>
      )}
    </article>
  );
}
