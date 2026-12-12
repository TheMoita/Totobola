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
  it("scores 1X2 hits: 3 pts for single picks, 2 pts for Duplas (1X, 12, X2), 0 on miss", () => {
    const matchHomeWin: ScorableMatch = {
      id: "m1",
      isExactScore: false,
      status: "FINISHED",
      homeScore90: 2,
      awayScore90: 0,
    };
    const matchDraw: ScorableMatch = {
      id: "m2",
      isExactScore: false,
      status: "FINISHED",
      homeScore90: 1,
      awayScore90: 1,
    };
    const matchAwayWin: ScorableMatch = {
      id: "m3",
      isExactScore: false,
      status: "FINISHED",
      homeScore90: 0,
      awayScore90: 1,
    };

    const singleHit: ScorablePredictionItem = {
      matchId: "m1",
      pick1: true,
      pickX: false,
      pick2: false,
      exactHome: null,
      exactAway: null,
    };
    const singleMiss: ScorablePredictionItem = {
      matchId: "m1",
      pick1: false,
      pickX: true,
      pick2: false,
      exactHome: null,
      exactAway: null,
    };
    const dupla1X: ScorablePredictionItem = {
      matchId: "m1",
      pick1: true,
      pickX: true,
      pick2: false,
      exactHome: null,
      exactAway: null,
    };
    const dupla12: ScorablePredictionItem = {
      matchId: "m3",
      pick1: true,
      pickX: false,
      pick2: true,
      exactHome: null,
      exactAway: null,
    };
    const duplaX2: ScorablePredictionItem = {
      matchId: "m2",
      pick1: false,
      pickX: true,
      pick2: true,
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

    expect(scoreMatchPrediction(matchHomeWin, singleHit).pointsEarned).toBe(3);
    expect(scoreMatchPrediction(matchHomeWin, singleMiss).pointsEarned).toBe(0);
    expect(scoreMatchPrediction(matchHomeWin, dupla1X).pointsEarned).toBe(2);
    expect(scoreMatchPrediction(matchDraw, dupla1X).pointsEarned).toBe(2);
    expect(scoreMatchPrediction(matchAwayWin, dupla12).pointsEarned).toBe(2);
    expect(scoreMatchPrediction(matchDraw, duplaX2).pointsEarned).toBe(2);
    expect(scoreMatchPrediction(matchHomeWin, duplaMiss).pointsEarned).toBe(0);
  });

  it("scores 15th match exact score (+5 without stacking), outcome fallback (+3 for win/draw/loss), and wrong outcome (0)", () => {
    expect(DEFAULT_SCORING_RULES).toEqual({
      points1x2: 3,
      pointsDupla: 2,
      pointsExactScore: 5,
      exactMatchOutcomeFallback: true,
    });

    const matchHomeWin: ScorableMatch = {
      id: "m15-home",
      isExactScore: true,
      status: "FINISHED",
      homeScore90: 2,
      awayScore90: 1,
    };
    const matchDraw: ScorableMatch = {
      id: "m15-draw",
      isExactScore: true,
      status: "FINISHED",
      homeScore90: 1,
      awayScore90: 1,
    };
    const matchAwayWin: ScorableMatch = {
      id: "m15-away",
      isExactScore: true,
      status: "FINISHED",
      homeScore90: 0,
      awayScore90: 2,
    };

    // Exact hit on win -> 5 (never 8)
    const exactWinRes = scoreMatchPrediction(
      matchHomeWin,
      {
        matchId: "m15-home",
        pick1: false,
        pickX: false,
        pick2: false,
        exactHome: 2,
        exactAway: 1,
      },
      DEFAULT_SCORING_RULES
    );
    expect(exactWinRes.pointsEarned).toBe(5);
    expect(exactWinRes.isExactHit).toBe(true);
    expect(exactWinRes.isOutcomeFallbackHit).toBe(false);

    // Exact hit on draw -> 5 (never 8)
    const exactDrawRes = scoreMatchPrediction(
      matchDraw,
      {
        matchId: "m15-draw",
        pick1: false,
        pickX: false,
        pick2: false,
        exactHome: 1,
        exactAway: 1,
      },
      DEFAULT_SCORING_RULES
    );
    expect(exactDrawRes.pointsEarned).toBe(5);
    expect(exactDrawRes.isExactHit).toBe(true);
    expect(exactDrawRes.isOutcomeFallbackHit).toBe(false);

    // Outcome-only hit (home win, draw, away win) -> 3
    const rightOutcomeHome = scoreMatchPrediction(
      matchHomeWin,
      {
        matchId: "m15-home",
        pick1: false,
        pickX: false,
        pick2: false,
        exactHome: 3,
        exactAway: 0,
      },
      DEFAULT_SCORING_RULES
    );
    expect(rightOutcomeHome.pointsEarned).toBe(3);
    expect(rightOutcomeHome.isExactHit).toBe(false);
    expect(rightOutcomeHome.isOutcomeFallbackHit).toBe(true);

    const rightOutcomeDraw = scoreMatchPrediction(
      matchDraw,
      {
        matchId: "m15-draw",
        pick1: false,
        pickX: false,
        pick2: false,
        exactHome: 0,
        exactAway: 0,
      },
      DEFAULT_SCORING_RULES
    );
    expect(rightOutcomeDraw.pointsEarned).toBe(3);
    expect(rightOutcomeDraw.isOutcomeFallbackHit).toBe(true);

    const rightOutcomeAway = scoreMatchPrediction(
      matchAwayWin,
      {
        matchId: "m15-away",
        pick1: false,
        pickX: false,
        pick2: false,
        exactHome: 1,
        exactAway: 3,
      },
      DEFAULT_SCORING_RULES
    );
    expect(rightOutcomeAway.pointsEarned).toBe(3);
    expect(rightOutcomeAway.isOutcomeFallbackHit).toBe(true);

    // Wrong outcome -> 0
    expect(
      scoreMatchPrediction(
        matchHomeWin,
        {
          matchId: "m15-home",
          pick1: false,
          pickX: false,
          pick2: false,
          exactHome: 1,
          exactAway: 1,
        },
        DEFAULT_SCORING_RULES
      ).pointsEarned
    ).toBe(0);

    // When fallback is explicitly disabled, right outcome + wrong score awards 0
    expect(
      scoreMatchPrediction(
        matchHomeWin,
        {
          matchId: "m15-home",
          pick1: false,
          pickX: false,
          pick2: false,
          exactHome: 3,
          exactAway: 0,
        },
        {
          points1x2: 3,
          pointsDupla: 2,
          pointsExactScore: 5,
          exactMatchOutcomeFallback: false,
        }
      ).pointsEarned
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

  it("aggregates mixed slips (singles + duplas + 15th exact/fallback) and separates standings", () => {
    const matches: ScorableMatch[] = [
      { id: "m1", isExactScore: false, status: "FINISHED", homeScore90: 1, awayScore90: 1 },
      { id: "m2", isExactScore: false, status: "FINISHED", homeScore90: 2, awayScore90: 0 },
      { id: "m3", isExactScore: false, status: "FINISHED", homeScore90: 0, awayScore90: 1 },
      { id: "m15", isExactScore: true, status: "FINISHED", homeScore90: 2, awayScore90: 2 },
    ];
    const itemsExact: ScorablePredictionItem[] = [
      // m1: simple hit (+3)
      { matchId: "m1", pick1: false, pickX: true, pick2: false, exactHome: null, exactAway: null },
      // m2: dupla 1X hit (+2)
      { matchId: "m2", pick1: true, pickX: true, pick2: false, exactHome: null, exactAway: null },
      // m3: simple miss (0)
      { matchId: "m3", pick1: true, pickX: false, pick2: false, exactHome: null, exactAway: null },
      // m15: exact hit (+5)
      { matchId: "m15", pick1: false, pickX: false, pick2: false, exactHome: 2, exactAway: 2 },
    ];

    const slipExact = scorePredictionSlip(matches, itemsExact);
    expect(slipExact.totalPoints).toBe(10); // 3 + 2 + 0 + 5
    expect(slipExact.hits1x2).toBe(2);
    expect(slipExact.exactHits).toBe(1);
    expect(slipExact.fallbackHits).toBe(0);

    const itemsFallback: ScorablePredictionItem[] = [
      ...itemsExact.slice(0, 3),
      // m15: outcome-only draw 1-1 vs 2-2 (+3)
      { matchId: "m15", pick1: false, pickX: false, pick2: false, exactHome: 1, exactAway: 1 },
    ];
    const slipFallback = scorePredictionSlip(matches, itemsFallback);
    expect(slipFallback.totalPoints).toBe(8); // 3 + 2 + 0 + 3
    expect(slipFallback.hits1x2).toBe(2);
    expect(slipFallback.exactHits).toBe(0);
    expect(slipFallback.fallbackHits).toBe(1);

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
