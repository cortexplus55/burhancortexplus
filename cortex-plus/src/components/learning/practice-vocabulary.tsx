"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { clearWords, PRACTICE_WORDS_EVENT, readWords } from "@/lib/lab/practice-words";
import { Button } from "@/components/ui/button";

// Keep this local deck outside the exam scheduler. It has no server set ID.
export function PracticeVocabulary({empty}:{empty?:ReactNode}) {
  const account = useStudentShellAccount();
  const scope = process.env.NEXT_PUBLIC_BILGE_LABS === "on" ? account?.draftScope : undefined;
  const [data,setData] = useState<{scope:string;cards:ReturnType<typeof readWords>} | null>(null);
  const [confirm,setConfirm] = useState(false);
  const [error,setError] = useState(false);
  useEffect(()=>{
    if (!scope) return;
    const refresh = () => setData({scope,cards:readWords(scope)});
    refresh();
    window.addEventListener("storage",refresh);
    window.addEventListener(PRACTICE_WORDS_EVENT,refresh);
    return ()=>{
      window.removeEventListener("storage",refresh);
      window.removeEventListener(PRACTICE_WORDS_EVENT,refresh);
    };
  },[scope]);
  if (!scope || data?.scope !== scope || !data.cards.length) return empty ?? null;
  return <section className="cs-pay-card space-y-3 p-4" aria-label="Dil pratiği kartları">
    <h2 className="font-semibold">Dil pratiği · {data.cards.length} kelime</h2>
    <p className="text-sm text-[var(--cp-muted)]">Anlamını hatırla, sonra kelimeye dokun. Bu kartlar yalnızca bu cihazda 7 gün kalır.</p>
    {data.cards.map(card=><details key={card.id}>
      <summary className="min-h-11 cursor-pointer py-2">{card.front} · {card.language}</summary>
      <p className="font-semibold">{card.back}</p>
    </details>)}
    {confirm ? <div className="flex flex-wrap gap-2">
      <Button type="button" onClick={()=>{
        setError(!clearWords(scope));
        setConfirm(false);
      }}>Evet, kelimeleri sil</Button>
      <Button type="button" variant="outline" onClick={()=>setConfirm(false)}>Vazgeç</Button>
    </div> : <Button type="button" variant="outline" onClick={()=>setConfirm(true)}>Bu cihazdaki kelimeleri sil</Button>}
    {error && <p role="alert">Kelimeler silinemedi.</p>}
  </section>;
}
