import { describe, expect, it } from "vitest";
import {
  computeDampedPull,
  PULL_MAX_PX,
  PULL_RESISTANCE,
  RESUME_REFRESH_MIN_HIDDEN_MS,
  shouldRefreshOnResume,
} from "@/lib/refresh-policy";

describe("refresh-policy", () => {
  it("aplica resistência ao puxão e respeita o limite máximo", () => {
    expect(computeDampedPull(-20)).toBe(0);
    expect(computeDampedPull(0)).toBe(0);
    expect(computeDampedPull(Number.NaN)).toBe(0);

    expect(computeDampedPull(100)).toBeCloseTo(100 * PULL_RESISTANCE, 5);
    expect(computeDampedPull(500)).toBe(PULL_MAX_PX);
  });

  it("decide corretamente refresh no visibilitychange (tempo em background e fecho expirado)", () => {
    const nowMs = Date.parse("2026-12-09T20:00:00.000Z");

    // Voltou em menos de 30s e jornada ainda fecha no futuro -> não refresca
    expect(
      shouldRefreshOnResume({
        hiddenAtMs: nowMs - 10_000,
        nowMs,
        unlockedLockTimeUtcs: ["2026-12-09T21:00:00.000Z"],
      })
    ).toBe(false);

    // Voltou após >= 30s -> refresca mesmo com fecho futuro
    expect(
      shouldRefreshOnResume({
        hiddenAtMs: nowMs - RESUME_REFRESH_MIN_HIDDEN_MS,
        nowMs,
        unlockedLockTimeUtcs: ["2026-12-09T21:00:00.000Z"],
      })
    ).toBe(true);

    // Voltou em menos de 30s, mas lockTimeUtc da jornada desbloqueada já passou -> refresca
    expect(
      shouldRefreshOnResume({
        hiddenAtMs: nowMs - 5_000,
        nowMs,
        unlockedLockTimeUtcs: [
          "2026-12-10T20:00:00.000Z",
          "2026-12-09T19:59:59.000Z",
        ],
      })
    ).toBe(true);

    // Sem timestamps nem lockTimeUtcs expirados -> não refresca
    expect(
      shouldRefreshOnResume({
        hiddenAtMs: null,
        nowMs,
        unlockedLockTimeUtcs: [],
      })
    ).toBe(false);
  });
});
