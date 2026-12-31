/** Soru başındaki kişisel geri sayımdan bağımsız, paylaşılan iki kronometre. */
export type StudyMode = "study" | "break" | "stopped";
export type StudyClock = {
  revision: number;
  mode: StudyMode;
  since: number;
  studyMs: number;
  breakMs: number;
};

export type StudySnapshot = StudyClock & { serverNow: number; paired: boolean };

export function studyTimes(clock: StudyClock, now: number) {
  const elapsed = Math.max(0, now - clock.since);
  return {
    studyMs: clock.studyMs + (clock.mode === "study" ? elapsed : 0),
    breakMs: clock.breakMs + (clock.mode === "break" ? elapsed : 0),
  };
}

export function changeStudy(clock: StudyClock, mode: StudyMode, now: number): StudyClock {
  if (mode === clock.mode) return clock;
  return { ...studyTimes(clock, now), revision: clock.revision + 1, mode, since: Math.max(now, clock.since) };
}

export function clockText(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}
