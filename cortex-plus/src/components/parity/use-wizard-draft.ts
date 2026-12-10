"use client";

import { useEffect, useState } from "react";
import {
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
  const [draft, setDraft] = useState<{ name: string } | null>(null);

  useEffect(() => {
    const show = (saved: ExamWizardDraft) => {
      if (!draftStarted(saved)) return;
      setDraft({ name: saved.title?.trim() || saved.subject.trim() || "Adsız hazırlık" });
    };
    const local = startedDraft(readExamWizardDraft());
    if (local) {
      show(local);
      return;
    }
    let cancelled = false;
    void fetchExamWizardDraft().then((remote) => {
      if (cancelled || !startedDraft(remote)) return;
      writeExamWizardDraft(remote!);
      show(remote!);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    draft,
    drop: () => {
      void dropExamWizardDraft();
      setDraft(null);
    },
  };
}
