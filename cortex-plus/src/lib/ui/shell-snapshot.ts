/**
 * Son görünen öğrenci kabuğunun küçük kopyası (4 Aralık 2026). Anında iskelet (`ShellSkeleton`) sayfa sunucudan
 * gelene kadar üst çubuğu çizer; seri sayısı, profil halkası ve adı bu kopyadan okur, böylece gerçek sayfa gelince
 * çubukta hiçbir şey zıplamaz. Yalnız bu sekmenin belleğinde (sunucuya ve depoya yazılmaz); ilk açılışta yoktur ve
 * iskelet nötr yer tutucu çizer.
 */
import type { PlanIdentity } from "@/lib/student/plan-identity";

export type ShellSnapshot = {
  name: string;
  initial: string;
  identity: PlanIdentity;
  streak: number;
  /** P12 (ui.v2.sakin): iskelet de sakin çizilsin (sonsuz süs ve bulanıklık yok). */
  calm?: boolean;
  /** Titanyum ana düğme (ui.v2.titanyum): iskelet de aynı kökle çizilsin. */
  titanyum?: boolean;
};

let snapshot: ShellSnapshot | null = null;

export function rememberShell(next: ShellSnapshot): void {
  snapshot = next;
}

export function readShellSnapshot(): ShellSnapshot | null {
  return snapshot;
}

/** Yalnız testler. */
export function resetShellSnapshotForTests(): void {
  snapshot = null;
}
