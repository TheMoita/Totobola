import { describe, expect, it } from "vitest";
import {
  computeStandings,
  DEFAULT_SCORING_RULES,
  scoreMatchPrediction,
  scorePredictionSlip,
  type ScorableMatch,
  type ScorablePredictionItem,
} from "@/lib/domain/scoring";

describe("Scoring & Standings", () => {
  it("scores 1X2 hits for single picks and Duplas", () => {
    const matchHomeWin: ScorableMatch = {
      id: "m1",
      isExactScore: false,
      status: "FINISHED",
      homeScore90: 2,
      awayScore90: 0,
    };

    const singleHit: ScorablePredictionItem = {
      matchId: "m1",
      pick1: true,
      pickX: false,
      pick2: false,
      exactHome: null,
      exactAway: null,
    };
    const duplaHit: ScorablePredictionItem = {
      matchId: "m1",
      pick1: true,
      pickX: true,
      pick2: false,
      exactHome: null,
      exactAway: null,
    };
    const duplaMiss: ScorablePredictionItem = {
      matchId: "m1",
      pick1: false,
      pickX: true,
      pick2: true,
      exactHome: null,
      exactAway: null,
    };

    expect(scoreMatchPrediction(matchHomeWin, singleHit).pointsEarned).toBe(1);
    expect(scoreMatchPrediction(matchHomeWin, duplaHit).pointsEarned).toBe(1);
    expect(scoreMatchPrediction(matchHomeWin, duplaMiss).pointsEarned).toBe(0);
  });

  it("scores exact score (+5 without stacking), outcome fallback (+1), and wrong outcome (0) with default rules", () => {
    expect(DEFAULT_SCORING_RULES).toEqual({
      points1x2: 1,
      pointsExactScore: 5,
      exactMatchOutcomeFallback: true,
    });

    const match15: ScorableMatch = {
      id: "m15",
      isExactScore: true,
      status: "FINISHED",
      homeScore90: 2,
      awayScore90: 1,
    };

    const exactHit: ScorablePredictionItem = {
      matchId: "m15",
      pick1: false,
      pickX: false,
      pick2: false,
      exactHome: 2,
      exactAway: 1,
    };
    const rightOutcomeWrongScore: ScorablePredictionItem = {
      matchId: "m15",
      pick1: false,
      pickX: false,
      pick2: false,
      exactHome: 3,
      exactAway: 0,
    };
    const wrongOutcomeWrongScore: ScorablePredictionItem = {
      matchId: "m15",
      pick1: false,
      pickX: false,
      pick2: false,
      exactHome: 1,
      exactAway: 1,
    };

    // Exact hit awards +5 only (does not stack +1 outcome)
    const exactRes = scoreMatchPrediction(match15, exactHit, DEFAULT_SCORING_RULES);
    expect(exactRes.pointsEarned).toBe(5);
    expect(exactRes.isExactHit).toBe(true);
    expect(exactRes.isOutcomeFallbackHit).toBe(false);

    // Right 90' outcome with wrong exact score awards +1 fallback by default
    const fallbackRes = scoreMatchPrediction(
      match15,
      rightOutcomeWrongScore,
      DEFAULT_SCORING_RULES
    );
    expect(fallbackRes.pointsEarned).toBe(1);
    expect(fallbackRes.isExactHit).toBe(false);
    expect(fallbackRes.isOutcomeFallbackHit).toBe(true);

    // Wrong outcome awards 0
    expect(
      scoreMatchPrediction(
        match15,
        wrongOutcomeWrongScore,
        DEFAULT_SCORING_RULES
      ).pointsEarned
    ).toBe(0);

    // When fallback is explicitly disabled, right outcome + wrong score awards 0
    expect(
      scoreMatchPrediction(match15, rightOutcomeWrongScore, {
        points1x2: 1,
        pointsExactScore: 5,
        exactMatchOutcomeFallback: false,
      }).pointsEarned
    ).toBe(0);
  });

  it("awards 0 points for POSTPONED, CANCELED, IN_PROGRESS, and SCHEDULED matches", () => {
    const statuses = ["POSTPONED", "CANCELED", "IN_PROGRESS", "SCHEDULED"] as const;
    for (const status of statuses) {
      const match: ScorableMatch = {
        id: `m-${status}`,
        isExactScore: false,
        status,
        homeScore90: null,
        awayScore90: null,
      };
      const item: ScorablePredictionItem = {
        matchId: match.id,
        pick1: true,
        pickX: true,
        pick2: false,
        exactHome: null,
        exactAway: null,
      };
      const res = scoreMatchPrediction(match, item);
      expect(res.pointsEarned).toBe(0);
      expect(res.pending).toBe(true);
    }
  });

  it("aggregates full slip and separates DOMESTIC, EUROPEAN, and OVERALL standings", () => {
    const matches: ScorableMatch[] = [
      { id: "m1", isExactScore: false, status: "FINISHED", homeScore90: 1, awayScore90: 1 },
      { id: "m2", isExactScore: true, status: "FINISHED", homeScore90: 2, awayScore90: 2 },
    ];
    const items: ScorablePredictionItem[] = [
      { matchId: "m1", pick1: false, pickX: true, pick2: false, exactHome: null, exactAway: null },
      { matchId: "m2", pick1: false, pickX: false, pick2: false, exactHome: 2, exactAway: 2 },
    ];

    const slip = scorePredictionSlip(matches, items);
    expect(slip.totalPoints).toBe(6);
    expect(slip.hits1x2).toBe(1);
    expect(slip.exactHits).toBe(1);

    const users = [
      { id: "u1", displayName: "Afonso", avatarColor: "#10b981" },
      { id: "u2", displayName: "Bruno", avatarColor: "#3b82f6" },
      { id: "u3", displayName: "Carlos", avatarColor: "#f59e0b" },
    ];
    const rounds = [
      {
        category: "DOMESTIC" as const,
        predictions: [
          { userId: "u1", totalPoints: 10, hits1x2: 10, exactHits: 0 },
          { userId: "u2", totalPoints: 12, hits1x2: 9, exactHits: 1 },
          { userId: "u3", totalPoints: 8, hits1x2: 8, exactHits: 0 },
        ],
      },
      {
        category: "EUROPEAN" as const,
        predictions: [
          { userId: "u1", totalPoints: 9, hits1x2: 6, exactHits: 1 },
          { userId: "u2", totalPoints: 5, hits1x2: 5, exactHits: 0 },
          { userId: "u3", totalPoints: 9, hits1x2: 9, exactHits: 0 },
        ],
      },
    ];

    const domestic = computeStandings(users, rounds, "DOMESTIC");
    expect(domestic.map((r) => r.userId)).toEqual(["u2", "u1", "u3"]);

    const european = computeStandings(users, rounds, "EUROPEAN");
    // u1 & u3 both have 9 pts, u1 wins tiebreaker with 1 exact hit
    expect(european.map((r) => r.userId)).toEqual(["u1", "u3", "u2"]);

    const overall = computeStandings(users, rounds, "OVERALL");
    expect(overall.map((r) => [r.userId, r.totalPoints])).toEqual([
      ["u1", 19],
      ["u2", 17],
      ["u3", 17],
    ]);
  });
});
