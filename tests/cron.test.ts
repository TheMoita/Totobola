import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyCronAuthorization } from "@/lib/cron-auth";
import { selectSmartPollingMatches } from "@/lib/domain/smart-polling";

const mockGenerateRound = vi.fn();
const mockSyncResults = vi.fn();

vi.mock("@/lib/services/round-service", () => ({
  generateRoundForCategory: (...args: unknown[]) => mockGenerateRound(...args),
  syncResultsFromEspn: (...args: unknown[]) => mockSyncResults(...args),
}));

import {
  GET as getGenerateEuropean,
  POST as postGenerateEuropean,
} from "@/app/api/cron/generate-european/route";
import {
  GET as getGenerateWeekend,
  POST as postGenerateWeekend,
} from "@/app/api/cron/generate-weekend/route";
import {
  GET as getSyncResults,
  POST as postSyncResults,
} from "@/app/api/cron/sync-results/route";

describe("Cron auth, routes & Smart Polling", () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    process.env.CRON_SECRET = "super-secret-cron-token-123456";
    mockGenerateRound.mockReset();
    mockSyncResults.mockReset();
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalSecret;
    }
  });

  it("enforces fail-closed Bearer CRON_SECRET auth (401 when missing, wrong, or unset)", async () => {
    // Missing header
    const resMissing = await getGenerateWeekend(
      new Request("https://example.com/api/cron/generate-weekend")
    );
    expect(resMissing.status).toBe(401);

    // Wrong token (different & same length)
    const resWrong = await postGenerateEuropean(
      new Request("https://example.com/api/cron/generate-european", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-token-1234567890123456" },
      })
    );
    expect(resWrong.status).toBe(401);

    // Unset CRON_SECRET env var
    delete process.env.CRON_SECRET;
    expect(
      verifyCronAuthorization(
        new Request("https://example.com/api/cron/sync-results", {
          headers: { Authorization: "Bearer anything" },
        })
      )
    ).toBe(false);

    const resUnset = await getSyncResults(
      new Request("https://example.com/api/cron/sync-results", {
        headers: { Authorization: "Bearer super-secret-cron-token-123456" },
      })
    );
    expect(resUnset.status).toBe(401);
  });

  it("handles generate-weekend idempotency and generate-european no_matches on GET and POST", async () => {
    mockGenerateRound.mockResolvedValueOnce({
      created: false,
      reason: "already_exists",
      roundId: "r-1",
      roundNumber: 4,
      weekKey: "DOMESTIC-2026-12-11",
    });

    const weekendRes = await getGenerateWeekend(
      new Request("https://example.com/api/cron/generate-weekend", {
        headers: { Authorization: "Bearer super-secret-cron-token-123456" },
      })
    );
    expect(weekendRes.status).toBe(200);
    const weekendBody = await weekendRes.json();
    expect(weekendBody).toMatchObject({
      ok: true,
      created: false,
      reason: "already_exists",
      weekKey: "DOMESTIC-2026-12-11",
    });
    expect(typeof weekendBody.durationMs).toBe("number");

    mockGenerateRound.mockResolvedValueOnce({
      created: false,
      reason: "no_matches",
      weekKey: "EUROPEAN-2026-12-15",
      errors: [],
    });

    const euroRes = await postGenerateEuropean(
      new Request("https://example.com/api/cron/generate-european", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-cron-token-123456" },
      })
    );
    expect(euroRes.status).toBe(200);
    const euroBody = await euroRes.json();
    expect(euroBody).toMatchObject({
      ok: true,
      created: false,
      reason: "no_matches",
      weekKey: "EUROPEAN-2026-12-15",
    });
    expect(typeof euroBody.durationMs).toBe("number");
  });

  it("returns HTTP 200 with ok=false when ESPN fails so cron-job.org does not auto-disable, and 500 only on internal DB errors", async () => {
    mockGenerateRound.mockResolvedValueOnce({
      created: false,
      reason: "espn_unavailable",
      weekKey: "DOMESTIC-2026-12-11",
      espnFailed: true,
      errors: ["por.1: timeout"],
    });

    const espnFailRes = await postGenerateWeekend(
      new Request("https://example.com/api/cron/generate-weekend", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-cron-token-123456" },
      })
    );
    expect(espnFailRes.status).toBe(200);
    const espnFailBody = await espnFailRes.json();
    expect(espnFailBody).toMatchObject({
      ok: false,
      warning: "espn_error",
      created: false,
      reason: "espn_unavailable",
    });
    expect(typeof espnFailBody.durationMs).toBe("number");

    mockSyncResults.mockResolvedValueOnce({
      synced: 3,
      skipped: false,
      updatedMatches: 0,
      affectedRounds: 0,
      lockedRounds: 1,
      remindersSent: 1,
      remindersSkipped: false,
      espnFailed: true,
      errors: ["eng.1: HTTP 503"],
    });

    const syncEspnFailRes = await getSyncResults(
      new Request("https://example.com/api/cron/sync-results", {
        headers: { Authorization: "Bearer super-secret-cron-token-123456" },
      })
    );
    expect(syncEspnFailRes.status).toBe(200);
    const syncEspnFailBody = await syncEspnFailRes.json();
    expect(syncEspnFailBody).toMatchObject({
      ok: false,
      warning: "espn_error",
      lockedRounds: 1,
      remindersSent: 1,
    });

    mockSyncResults.mockRejectedValueOnce(new Error("Neon connection lost"));
    const dbErrorRes = await getSyncResults(
      new Request("https://example.com/api/cron/sync-results", {
        headers: { Authorization: "Bearer super-secret-cron-token-123456" },
      })
    );
    expect(dbErrorRes.status).toBe(500);
    const dbErrorBody = await dbErrorRes.json();
    expect(dbErrorBody.ok).toBe(false);
    expect(typeof dbErrorBody.durationMs).toBe("number");
  });

  it("sync-results returns fast-exit skipped=true when no eligible matches exist without invoking ESPN", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    mockSyncResults.mockResolvedValueOnce({
      synced: 0,
      skipped: true,
      updatedMatches: 0,
      affectedRounds: 0,
      lockedRounds: 0,
      remindersSent: 2,
      remindersSkipped: false,
      espnFailed: false,
      errors: [],
    });

    const res = await postSyncResults(
      new Request("https://example.com/api/cron/sync-results", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-cron-token-123456" },
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      skipped: true,
      updatedMatches: 0,
      remindersSent: 2,
      remindersSkipped: false,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("selectSmartPollingMatches filters strictly by status, manualOverride, 100min floor, and 48h ceiling", () => {
    const now = new Date("2026-12-12T20:00:00Z");

    const candidates = [
      // Eligible: started 110 min ago, SCHEDULED
      {
        id: "eligible-sched",
        status: "SCHEDULED" as const,
        manualOverride: false,
        kickoffUtc: new Date("2026-12-12T18:10:00Z"),
      },
      // Eligible: started 100 min ago exactly, IN_PROGRESS
      {
        id: "eligible-live-boundary",
        status: "IN_PROGRESS" as const,
        manualOverride: false,
        kickoffUtc: new Date("2026-12-12T18:20:00Z"),
      },
      // Excluded: started only 95 min ago (< 100 min)
      {
        id: "too-recent",
        status: "IN_PROGRESS" as const,
        manualOverride: false,
        kickoffUtc: new Date("2026-12-12T18:25:00Z"),
      },
      // Excluded: started 49 hours ago (> 48h)
      {
        id: "too-old",
        status: "IN_PROGRESS" as const,
        manualOverride: false,
        kickoffUtc: new Date("2026-12-10T19:00:00Z"),
      },
      // Excluded: POSTPONED
      {
        id: "postponed",
        status: "POSTPONED" as const,
        manualOverride: false,
        kickoffUtc: new Date("2026-12-12T15:00:00Z"),
      },
      // Excluded: CANCELED
      {
        id: "canceled",
        status: "CANCELED" as const,
        manualOverride: false,
        kickoffUtc: new Date("2026-12-12T15:00:00Z"),
      },
      // Excluded: FINISHED
      {
        id: "finished",
        status: "FINISHED" as const,
        manualOverride: false,
        kickoffUtc: new Date("2026-12-12T15:00:00Z"),
      },
      // Excluded: manualOverride = true
      {
        id: "manual",
        status: "SCHEDULED" as const,
        manualOverride: true,
        kickoffUtc: new Date("2026-12-12T15:00:00Z"),
      },
    ];

    const selected = selectSmartPollingMatches(candidates, now);
    expect(selected.map((m) => m.id)).toEqual([
      "eligible-sched",
      "eligible-live-boundary",
    ]);
  });
});
