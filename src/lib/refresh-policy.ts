export const PULL_RESISTANCE = 0.45;
export const PULL_MAX_PX = 96;
export const PULL_THRESHOLD_PX = 68;
export const PULL_HOLD_PX = 56;
export const RESUME_REFRESH_MIN_HIDDEN_MS = 30_000;

/**
 * Aplica resistência suave ao puxão vertical de pull-to-refresh.
 */
export function computeDampedPull(deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY <= 0) {
    return 0;
  }
  return Math.min(PULL_MAX_PX, deltaY * PULL_RESISTANCE);
}

/**
 * Decide se a app deve refrescar os dados da tab ativa ao regressar
 * de segundo plano (`visibilitychange` -> `visible`).
 */
export function shouldRefreshOnResume(params: {
  hiddenAtMs: number | null;
  nowMs: number;
  unlockedLockTimeUtcs: Array<string | null | undefined>;
  minHiddenMs?: number;
}): boolean {
  const {
    hiddenAtMs,
    nowMs,
    unlockedLockTimeUtcs,
    minHiddenMs = RESUME_REFRESH_MIN_HIDDEN_MS,
  } = params;

  if (hiddenAtMs !== null && nowMs - hiddenAtMs >= minHiddenMs) {
    return true;
  }

  for (const iso of unlockedLockTimeUtcs) {
    if (!iso) continue;
    const lockMs = Date.parse(iso);
    if (Number.isFinite(lockMs) && lockMs <= nowMs) {
      return true;
    }
  }

  return false;
}
