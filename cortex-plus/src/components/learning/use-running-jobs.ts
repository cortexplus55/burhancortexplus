"use client";

import { useMemo } from "react";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { dropRunningJob, readRunningJobs, settleRunningJob, trackRunningJob } from "@/lib/learning/running-jobs";

// İş başladığı hesabın alanında kalır. Başka sekmede hesap değişse bile geç gelen
// yanıt yeni hesabın aynı kimlikli işini kapatamaz. Sunucu ayrıca sahipliği doğrular.
export function useRunningJobs() {
  const scope = useStudentShellAccount()?.draftScope;
  return useMemo(() => ({
    scope,
    readRunningJobs: () => readRunningJobs(Date.now(), scope),
    trackRunningJob: (job: Parameters<typeof trackRunningJob>[0]) => trackRunningJob(job, scope),
    dropRunningJob: (id: string) => dropRunningJob(id, scope),
    settleRunningJob: (id: string, state: "done" | "failed", href?: string) => settleRunningJob(id, state, href, scope),
  }), [scope]);
}
