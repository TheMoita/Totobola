export const VERSION_CHECK_THROTTLE_MS = 60_000;

export function resolveAppVersion(
  env?: Record<string, string | undefined>
): string {
  return (
    env?.VERCEL_GIT_COMMIT_SHA?.trim() ||
    env?.NEXT_PUBLIC_APP_VERSION?.trim() ||
    "dev"
  );
}

/**
 * Returns true when both local and remote versions are non-dev build IDs
 * and they differ (indicating a newer deploy is live on the server).
 */
export function isNewerVersionAvailable(
  localVersion: string | undefined,
  remoteVersion: string | undefined
): boolean {
  const local = localVersion?.trim();
  const remote = remoteVersion?.trim();

  if (!local || local === "dev") return false;
  if (!remote || remote === "dev") return false;

  return local !== remote;
}

/**
 * Enforces a minimum interval (default 60s) between automatic version checks
 * on app focus / visibilitychange.
 */
export function shouldRunVersionCheck(
  lastCheckedAtMs: number | null,
  nowMs: number,
  throttleMs: number = VERSION_CHECK_THROTTLE_MS
): boolean {
  if (lastCheckedAtMs === null) return true;
  return nowMs - lastCheckedAtMs >= throttleMs;
}
