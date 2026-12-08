import { describe, expect, it } from "vitest";
import { serializeRoundForUser } from "@/lib/services/privacy";

describe("Pre-lock privacy serialization", () => {
  const lockTimeUtc = new Date("2026-12-11T20:10:00Z");

  const round = {
    id: "round-1",
    roundNumber: 1,
    category: "DOMESTIC" as const,
    weekKey: "DOMESTIC-2026-12-11",
    status: "OPEN" as const,
    lockTimeUtc,
  };

  const matches = [
    {
      id: "m-1",
      roundId: "round-1",
      slotNumber: 1,
      isExactScore: false,
      espnEventId: "espn-1",
      leagueSlug: "por.1",
      homeTeam: "Benfica",
      awayTeam: "Porto",
      homeLogo: null,
      awayLogo: null,
      kickoffUtc: new Date("2026-12-11T20:15:00Z"),
      status: "SCHEDULED" as const,
      homeScore90: null,
      awayScore90: null,
      manualOverride: false,
    },
  ];

  const allUsers = [
    { id: "u-1", displayName: "Afonso", avatarColor: "#C8102E" },
    { id: "u-2", displayName: "Bruno", avatarColor: "#1D4ED8" },
    { id: "u-3", displayName: "Carlos", avatarColor: "#15803D" },
  ];

  const predictions = [
    {
      id: "p-1",
      roundId: "round-1",
      userId: "u-1",
      submittedAt: new Date("2026-12-10T10:00:00Z"),
      updatedAt: new Date("2026-12-10T10:00:00Z"),
      totalPoints: 0,
    },
    {
      id: "p-2",
      roundId: "round-1",
      userId: "u-2",
      submittedAt: new Date("2026-12-10T11:00:00Z"),
      updatedAt: new Date("2026-12-10T11:00:00Z"),
      totalPoints: 1,
    },
  ];

  const predictionItems = [
    {
      id: "pi-1",
      predictionId: "p-1",
      matchId: "m-1",
      pick1: true,
      pickX: false,
      pick2: false,
      exactHome: null,
      exactAway: null,
      pointsEarned: 0,
    },
    {
      id: "pi-2",
      predictionId: "p-2",
      matchId: "m-1",
      pick1: false,
      pickX: true,
      pick2: false,
      exactHome: null,
      exactAway: null,
      pointsEarned: 1,
    },
  ];

  it("strips all other users' prediction items before lock_time_utc while preserving boolean submitted status", () => {
    const beforeLock = new Date("2026-12-11T20:09:59Z");
    const payload = serializeRoundForUser({
      round,
      matches,
      allUsers,
      predictions,
      predictionItems,
      currentUserId: "u-1",
      nowUtc: beforeLock,
    });

    expect(payload.isLocked).toBe(false);
    expect(payload.comparisonPredictions).toBeNull();
    expect(payload.myPrediction?.items).toHaveLength(1);
    expect(payload.myPrediction?.items[0].pick1).toBe(true);

    // Ensure Bruno's pickX (p-2 / pi-2) never appears anywhere in serialized JSON
    const rawJson = JSON.stringify(payload);
    expect(rawJson).not.toContain('"pickX":true');
    expect(rawJson).not.toContain("pi-2");

    expect(payload.participants).toEqual([
      {
        userId: "u-1",
        displayName: "Afonso",
        avatarColor: "#C8102E",
        submitted: true,
        totalPoints: null,
      },
      {
        userId: "u-2",
        displayName: "Bruno",
        avatarColor: "#1D4ED8",
        submitted: true,
        totalPoints: null,
      },
      {
        userId: "u-3",
        displayName: "Carlos",
        avatarColor: "#15803D",
        submitted: false,
        totalPoints: null,
      },
    ]);
  });

  it("exposes comparisonPredictions for all 3 users once lock_time_utc is reached", () => {
    const atLock = new Date("2026-12-11T20:10:00Z");
    const payload = serializeRoundForUser({
      round,
      matches,
      allUsers,
      predictions,
      predictionItems,
      currentUserId: "u-1",
      nowUtc: atLock,
    });

    expect(payload.isLocked).toBe(true);
    expect(payload.status).toBe("LOCKED");
    expect(payload.comparisonPredictions).toHaveLength(3);
    const bruno = payload.comparisonPredictions?.find((p) => p.userId === "u-2");
    expect(bruno?.submitted).toBe(true);
    expect(bruno?.totalPoints).toBe(1);
    expect(bruno?.items[0].pickX).toBe(true);
  });
});
