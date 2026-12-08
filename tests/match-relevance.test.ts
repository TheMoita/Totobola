import { describe, expect, it } from "vitest";
import {
  isBigClub,
  scoreMatchRelevance,
  selectMatchesByRelevance,
  type RelevanceCandidate,
} from "@/lib/domain/match-relevance";
import { createSeededRng } from "@/lib/domain/round-generator";
import { normalizeClubName, type LeagueStandingsLookup } from "@/lib/providers/espn";

function buildStandingsLookup(
  teams: Array<{
    teamId: string;
    teamName: string;
    rank: number;
    points: number;
    gamesPlayed: number;
  }>
): LeagueStandingsLookup {
  const totalTeams = teams.length;
  const byTeamId: LeagueStandingsLookup["byTeamId"] = {};
  const byNormalizedName: LeagueStandingsLookup["byNormalizedName"] = {};

  for (const t of teams) {
    const entry = { ...t, totalTeams };
    byTeamId[t.teamId] = entry;
    byNormalizedName[normalizeClubName(t.teamName)] = entry;
  }
  return { byTeamId, byNormalizedName };
}

function makeMatch(
  id: string,
  leagueSlug: string,
  homeTeam: string,
  awayTeam: string,
  kickoffIso = "2026-12-12T18:00:00Z",
  homeTeamId?: string,
  awayTeamId?: string
): RelevanceCandidate {
  return {
    espnEventId: id,
    leagueSlug,
    homeTeamId: homeTeamId ?? null,
    awayTeamId: awayTeamId ?? null,
    homeTeam,
    awayTeam,
    kickoffUtc: new Date(kickoffIso),
  };
}

describe("Match Relevance Ranking", () => {
  it("ranks 1st vs 2nd decisively above 12th vs 15th and 1st vs 18th mismatch, and chooses it for slot 15", () => {
    const engTeams = Array.from({ length: 20 }, (_, i) => ({
      teamId: `eng-${i + 1}`,
      teamName:
        i === 0
          ? "TeamAlpha"
          : i === 1
            ? "TeamBeta"
            : i === 11
              ? "MidA"
              : i === 14
                ? "MidB"
                : i === 17
                  ? "BottomTeam"
                  : `EngClub${i + 1}`,
      rank: i + 1,
      points: 40 - i * 2,
      gamesPlayed: 14,
    }));

    const standingsByLeague = {
      "eng.1": buildStandingsLookup(engTeams),
    };

    const topClash = makeMatch(
      "top-clash",
      "eng.1",
      "TeamAlpha",
      "TeamBeta",
      "2026-12-13T16:30:00Z",
      "eng-1",
      "eng-2"
    );
    const midTable = makeMatch(
      "mid-table",
      "eng.1",
      "MidA",
      "MidB",
      "2026-12-12T15:00:00Z",
      "eng-12",
      "eng-15"
    );
    const mismatch = makeMatch(
      "mismatch",
      "eng.1",
      "TeamAlpha",
      "BottomTeam",
      "2026-12-12T17:30:00Z",
      "eng-1",
      "eng-18"
    );

    const sTop = scoreMatchRelevance(topClash, "DOMESTIC", standingsByLeague);
    const sMid = scoreMatchRelevance(midTable, "DOMESTIC", standingsByLeague);
    const sMis = scoreMatchRelevance(mismatch, "DOMESTIC", standingsByLeague);

    expect(sTop.usedStandings).toBe(true);
    expect(sTop.topClashBonus).toBe(22);
    expect(sTop.balanceBonus).toBe(10);
    expect(sTop.totalScore).toBeGreaterThan(sMis.totalScore);
    expect(sTop.totalScore).toBeGreaterThan(sMid.totalScore);

    const selection = selectMatchesByRelevance({
      category: "DOMESTIC",
      eligible: [midTable, mismatch, topClash],
      standingsByLeague,
      targetMatches: 3,
      rng: createSeededRng(1),
    });

    expect(selection.exactScoreMatch.espnEventId).toBe("top-clash");
  });

  it("applies Top 8 clash bonus in European competitions", () => {
    const uclTeams = Array.from({ length: 36 }, (_, i) => ({
      teamId: `ucl-${i + 1}`,
      teamName: `Club${i + 1}`,
      rank: i + 1,
      points: 18 - Math.floor(i / 2),
      gamesPlayed: 6,
    }));

    const standingsByLeague = {
      "uefa.champions": buildStandingsLookup(uclTeams),
    };

    const top8Match = makeMatch(
      "ucl-top8",
      "uefa.champions",
      "Club3",
      "Club7",
      "2026-12-09T20:00:00Z",
      "ucl-3",
      "ucl-7"
    );
    const bottomUcl = makeMatch(
      "ucl-low",
      "uefa.champions",
      "Club25",
      "Club30",
      "2026-12-09T20:00:00Z",
      "ucl-25",
      "ucl-30"
    );

    const sTop8 = scoreMatchRelevance(top8Match, "EUROPEAN", standingsByLeague);
    const sLow = scoreMatchRelevance(bottomUcl, "EUROPEAN", standingsByLeague);

    expect(sTop8.topClashBonus).toBe(22);
    expect(sLow.topClashBonus).toBe(0);
    expect(sTop8.totalScore).toBeGreaterThan(sLow.totalScore);
  });

  it("falls back cleanly to league weight + big clubs when standings are absent or < 3 games played", () => {
    expect(isBigClub("SL Benfica", "por.1")).toBe(true);
    expect(isBigClub("Sporting CP", "por.1")).toBe(true);
    expect(isBigClub("Real Madrid", "esp.1")).toBe(true);

    // Case 1: Early season (< 3 games played) -> must ignore standings
    const earlyStandings = {
      "por.1": buildStandingsLookup([
        { teamId: "1", teamName: "SL Benfica", rank: 10, points: 3, gamesPlayed: 2 },
        { teamId: "2", teamName: "Sporting CP", rank: 12, points: 2, gamesPlayed: 2 },
        { teamId: "3", teamName: "SmallA", rank: 1, points: 6, gamesPlayed: 2 },
        { teamId: "4", teamName: "SmallB", rank: 2, points: 6, gamesPlayed: 2 },
      ]),
    };

    const classicEarly = makeMatch("classic", "por.1", "SL Benfica", "Sporting CP");
    const minorEarly = makeMatch("minor", "por.1", "SmallA", "SmallB");

    const sClassicEarly = scoreMatchRelevance(classicEarly, "DOMESTIC", earlyStandings);
    const sMinorEarly = scoreMatchRelevance(minorEarly, "DOMESTIC", earlyStandings);

    expect(sClassicEarly.usedStandings).toBe(false);
    expect(sClassicEarly.bigClubBonus).toBe(16);
    expect(sClassicEarly.totalScore).toBeGreaterThan(sMinorEarly.totalScore);

    // Case 2: Standings completely missing (ESPN /standings failed)
    const noStandingsClassic = scoreMatchRelevance(
      makeMatch("real-barca", "esp.1", "Real Madrid", "FC Barcelona"),
      "DOMESTIC",
      undefined
    );
    const noStandingsMinor = scoreMatchRelevance(
      makeMatch("small-bel", "bel.1", "Club X", "Club Y"),
      "DOMESTIC",
      undefined
    );

    expect(noStandingsClassic.usedStandings).toBe(false);
    expect(noStandingsClassic.totalScore).toBeGreaterThan(noStandingsMinor.totalScore);
  });

  it("enforces per-league caps so one league cannot dominate, and relaxes caps only when needed", () => {
    const candidates: RelevanceCandidate[] = [];

    // 10 big eng.1 matches (should be capped at 3 when enough other leagues exist)
    for (let i = 0; i < 10; i += 1) {
      candidates.push(
        makeMatch(
          `eng-${i}`,
          "eng.1",
          "Arsenal",
          "Liverpool",
          `2026-12-12T${String(12 + (i % 8)).padStart(2, "0")}:00:00Z`
        )
      );
    }

    // 3 matches from each of 6 other leagues (18 more matches)
    for (const slug of ["por.1", "esp.1", "ita.1", "ger.1", "fra.1", "ned.1"]) {
      for (let i = 0; i < 3; i += 1) {
        candidates.push(
          makeMatch(
            `${slug}-${i}`,
            slug,
            `Home${slug}${i}`,
            `Away${slug}${i}`,
            "2026-12-13T15:00:00Z"
          )
        );
      }
    }

    const cappedResult = selectMatchesByRelevance({
      category: "DOMESTIC",
      eligible: candidates,
      targetMatches: 15,
      coreCount: 12,
      rng: createSeededRng(10),
    });

    expect(cappedResult.selected).toHaveLength(15);
    const engCount = cappedResult.selected.filter(
      (m) => m.leagueSlug === "eng.1"
    ).length;
    expect(engCount).toBeLessThanOrEqual(3);

    // Relaxation test: only 15 total matches exist (10 in eng.1, 5 in por.1)
    const sparse = candidates.filter(
      (m) => m.leagueSlug === "eng.1" || m.leagueSlug === "por.1"
    ).slice(0, 13);
    const twoPor = [
      makeMatch("por-extra-1", "por.1", "Porto", "Braga"),
      makeMatch("por-extra-2", "por.1", "Benfica", "Sporting"),
    ];
    const relaxedResult = selectMatchesByRelevance({
      category: "DOMESTIC",
      eligible: [...sparse, ...twoPor],
      targetMatches: 15,
      rng: createSeededRng(10),
    });
    expect(relaxedResult.selected).toHaveLength(15);
  });
});
