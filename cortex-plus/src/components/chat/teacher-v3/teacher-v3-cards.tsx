"use client";

import type { ChatAction } from "@/lib/ai/chat-material-link";
import { V3StudioActions } from "@/components/chat/teacher-v3/teacher-v3-reply";
import { solveAllLabel, solveOneLabel } from "@/lib/solve/multi-question";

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
 * Çok sorulu sayfa (Merkezi Kredi, 3 Aralık 2026): KREDİ DÜŞMEDEN ÖNCE soru sayısı ve toplam kredi ("2 soru bulundu ·
 * Toplam 4 Kredi"). Öğrenci hepsini (tek onay, tek kesinti) ya da soruları tek tek seçer ("Yalnız 1. soruyu çöz (2
 * Kredi)"). Kullanılınca (ya da öbür kart çözerken) düğmeler kapanır.
 */
export function V3SequenceOffer({
  line,
  numbers,
  busy,
  done,
  textMode,
  onAll,
  onPick,
  onChat,
}: {
  line: string;
  /** Kalan soruların numaraları, sayfadaki sırayla (numarasız kalan soru için boş dizgi). */
  numbers: readonly string[];
  busy: boolean;
  done: boolean;
  /** Yazılı sorular (çözülmeden önce teklif): "Sohbette sor" seçeneği de var. */
  textMode?: boolean;
  onAll: () => void;
  onPick: (n: string) => void;
  onChat?: () => void;
}) {
  const many = numbers.length > 1;
  return (
    <article className="cx-v3-turn cx-v3-turn--teacher cx-v3-card" data-card="sequence" aria-label="Sıradaki sorular">
      <p className="cx-v3-card-text">{line}</p>
      {done ? null : (
        <div className="cx-v3-card-actions" role="group" aria-label="Kaç soru çözülsün?">
          {many ? (
            <button type="button" className="cx-v3-card-btn" data-primary="" disabled={busy} onClick={onAll}>
              {solveAllLabel(numbers.length)}
            </button>
          ) : null}
          {numbers.map((n, index) => (
            <button
              key={`${n}-${index}`}
              type="button"
              className="cx-v3-card-btn"
              data-primary={many ? undefined : ""}
              disabled={busy}
              onClick={() => onPick(n)}
            >
              {solveOneLabel(n || null)}
            </button>
          ))}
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
