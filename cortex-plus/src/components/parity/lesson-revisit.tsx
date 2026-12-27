"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { academicPlainText } from "@/lib/learning/academic-text";
import { exampleStepRows } from "@/lib/learning/tutor-rhythm";
import type { RevisitItem } from "@/lib/learning/lesson-revisit";
import { RichBody } from "./lesson-rich-text";
import { Listen } from "./lesson-listen";

const reason = {
  review: "Bu noktada zorlandın. Önce nasıl düşündüğünü gözden geçir.",
  partial: "Yanıtının bir kısmı doğru. Eksik kalan bağlantıyı bulmaya çalış.",
  recovered: "Tekrarda doğru yanıtladın. İlk denemeye göre neyi farklı yaptığını düşün.",
  correct: "Doğru yanıtladın. Emin değilsen nedenini kendi sözlerinle anlatmayı dene.",
};

const scheduleText = {
  marked: "Ders bitince yarın için farklı bir örnek arayacağım.",
  saving: "Farklı bir örnek aranıyor…",
  saved: "Yarın farklı bir örnekle çalışacaksın. Puanın değişmedi.",
  unavailable: "Bu soru için farklı bir örnek bulunamadı. Yarına eklenmedi.",
  expired: "Sınav tarihinden sonra tekrar planlanmadı.",
  failed: "Yarına eklenemedi. Tekrar deneyebilirsin.",
};
type Schedule = keyof typeof scheduleText;

/** Ders sürerken yalnızca işaretle. Kayıt için sonuçta sunucunun doğruladığı yanıtı bekle. */
export function LessonRevisit({ items, language = "tr", completed, onUncertain }: {
  items: RevisitItem[];
  language?: string;
  completed?: { prepId: string; attemptId: string };
  onUncertain?: (sectionIndex: number) => void;
}) {
  const [selection, select] = useState<number | null>(null);
  const item = selection === null ? null : items[selection];
  const { prepId, attemptId } = completed ?? {};
  const [scheduled, setScheduled] = useState<Record<number, Schedule>>({});
  const requested = useRef(new Set<number>());
  const schedule = useCallback(async (sectionIndex: number, retry = false) => {
    if (!attemptId || !prepId || (requested.current.has(sectionIndex) && !retry)) return;
    requested.current.add(sectionIndex);
    setScheduled(old => ({ ...old, [sectionIndex]: "saving" }));
    let status: Schedule = "failed";
    try {
      const response = await fetch("/api/learning/exam-prep/review/uncertain", {
        method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
        body: JSON.stringify({ prepId, attemptId, sectionIndex }),
      });
      const data = await response.json();
      if (response.ok && data?.ok === true) status = "saved";
      else if (data?.code === "different_example_unavailable") status = "unavailable";
      else if (data?.code === "exam_over") status = "expired";
    } catch { /* Açıkça yeniden denenebilir. */ }
    setScheduled(old => ({ ...old, [sectionIndex]: status }));
  }, [prepId, attemptId]);
  useEffect(() => {
    if (!attemptId) return;
    for (const choice of items) {
      if (choice.status === "correct" && choice.uncertain && choice.sectionIndex != null) void schedule(choice.sectionIndex);
    }
  }, [attemptId, items, schedule]);
  function mark(choice: RevisitItem) {
    if (choice.status !== "correct" || choice.sectionIndex == null) return;
    if (attemptId) void schedule(choice.sectionIndex, scheduled[choice.sectionIndex] === "failed");
    else onUncertain?.(choice.sectionIndex);
  }
  if (!items.length) return null;
  const state = item?.sectionIndex == null ? null : scheduled[item.sectionIndex] ?? (item.uncertain ? "marked" : null);
  const hasFailure = Object.values(scheduled).some(s => s === "failed" || s === "unavailable" || s === "expired");
  const rows = item?.example ? exampleStepRows(item.example) : [];
  const needsSupport = items[0].status === "review" || items[0].status === "partial";
  return (
    <section className="mt-3 mb-3 min-w-0 text-left [overflow-wrap:anywhere]" aria-label="Dersine dön">
      <button type="button" className="als-reexplain-btn !min-h-11" aria-expanded={Boolean(item)}
        onClick={() => {
          if (!item && items.length === 1 && !items[0].uncertain) mark(items[0]);
          select(item ? null : 0);
        }}>
        {item ? "Tekrarı kapat" : needsSupport ? "Zorlandığım yere dön" : "Doğru yaptım ama emin değilim"}
      </button>
      {!item && hasFailure && <p role="status" className="als-hint">Bazı sorular yarına eklenemedi. Tekrarı açarak kontrol edebilirsin.</p>}
      {item && (
        <div className="als-reexplain-box mt-2 space-y-3 text-sm">
          {items.length > 1 && (
            <label className="block">Gözden geçirmek istediğin soru
              <select className="block mt-1 w-full min-w-0 min-h-11 rounded-lg bg-[var(--cp-surface-2)] px-2 text-ellipsis"
                value={selection ?? 0} onChange={e => select(Number(e.target.value))}>
                {items.map((choice, i) => <option key={i} value={i}>
                  {i + 1}. {academicPlainText(choice.title)} · {academicPlainText(choice.prompt, choice.title)}
                </option>)}
              </select>
            </label>
          )}
          <div aria-live="polite">
            <strong><RichBody text={item.title} inline /></strong>
            {state ? <>
              <p className="font-semibold">Doğru, tekrar gerekli</p>
              <p>{scheduleText[state]}</p>
              {item.reason && <RichBody text={item.reason} topicHint={item.title} />}
            </> : <p>{reason[item.status]}</p>}
            {item.status === "correct" && item.sectionIndex != null && (attemptId || onUncertain) && (!state || state === "failed") && (
              <button type="button" className="als-reexplain-btn !min-h-11" onClick={() => mark(item)}>
                {state === "failed" ? "Tekrar dene" : "Emin değilim · Yarın tekrar sor"}
              </button>
            )}
          </div>
          <div key={selection} className="min-w-0 space-y-3">
            {item.prompt && <p><RichBody text={item.prompt} topicHint={item.title} inline /></p>}
            {item.reason && (
              <label className="block">
                Kendi cümlenle açıkla <small>(isteğe bağlı)</small>
                <textarea rows={2} maxLength={420} autoComplete="off"
                  placeholder="Bu sonuca nasıl ulaştım?"
                  className="als-write mt-1 w-full min-w-0 text-base" />
                <small>Bu not gönderilmez. Soruyu değiştirince veya kapatınca silinir.</small>
              </label>
            )}
            {item.text && <div><RichBody text={item.text} topicHint={item.title} /></div>}
            {language === "tr" && item.text && <Listen text={academicPlainText(item.text, item.title)} />}
            {item.example && (
              <div className="als-solution">
                <span className="als-tag">Dersindeki örnek</span>
                <p><RichBody text={item.example.prompt} topicHint={item.title} inline /></p>
                {rows.length ? (
                  <ol className="als-list als-board-steps">
                    {rows.map((row, index) => (
                      <li key={index}>
                        {index + 1}. <RichBody text={row.text} topicHint={item.title} />
                        {row.reason && <span className="als-board-why">
                          <span className="als-board-why-tag">Neden?</span> <RichBody text={row.reason} topicHint={item.title} />
                        </span>}
                      </li>
                    ))}
                  </ol>
                ) : <div><RichBody text={item.example.solution} topicHint={item.title} /></div>}
                {item.example.result && <p><strong>Sonuç</strong> <RichBody text={item.example.result} topicHint={item.title} inline /></p>}
              </div>
            )}
            {!state && item.reason && item.reason !== item.text && (
              <details>
                <summary className="cursor-pointer py-3 font-semibold">Gerekçeyle karşılaştır</summary>
                <RichBody text={item.reason} topicHint={item.title} />
              </details>
            )}
            <p className="als-hint">Bu tekrar puanını değiştirmez ve kredi harcamaz.</p>
          </div>
        </div>
      )}
    </section>
  );
}
