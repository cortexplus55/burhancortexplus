"use client";

import { useEffect, useRef, useState } from "react";
import {
  currentDraftOwner,
  draftStarted,
  dropExamWizardDraft,
  fetchExamWizardDraft,
  readExamWizardDraft,
  startedDraft,
  writeExamWizardDraft,
  type ExamWizardDraft,
} from "@/lib/learning/exam-wizard-draft";

/**
 * Yarım kurulum taslağı (bu cihazda, yoksa sunucuda). Liste ve uygulamadaki "Taslaklar" sekmesi aynı kaynaktan
 * (10 Aralık 2026).
 */
export function useWizardDraft(): { draft: { name: string } | null; drop: () => void } {
  const owner = currentDraftOwner();
  const request = useRef(0);
  const [draft, setDraft] = useState<{ name: string; owner: string } | null>(null);

  useEffect(() => {
    if (!owner) return;
    const token = ++request.current;
    const show = (saved: ExamWizardDraft) => {
      if (!draftStarted(saved)) return;
      setDraft({ owner, name: saved.title?.trim() || saved.subject.trim() || "Adsız hazırlık" });
    };
    const local = startedDraft(readExamWizardDraft());
    if (local) {
      show(local);
      return;
    }
    let cancelled = false;
    void fetchExamWizardDraft().then((remote) => {
      if (cancelled || token !== request.current || currentDraftOwner() !== owner || !startedDraft(remote) || startedDraft(readExamWizardDraft())) return;
      writeExamWizardDraft(remote!);
      show(remote!);
    });
    return () => {
      cancelled = true;
    };
  }, [owner]);

  return {
    draft: draft?.owner === owner ? draft : null,
    drop: () => {
      request.current++;
      void dropExamWizardDraft(globalThis.fetch, owner);
      setDraft(null);
    },
  };
}
