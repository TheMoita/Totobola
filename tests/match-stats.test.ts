import { describe, expect, it } from "vitest";
import {
  buildMatchStatsFromDbRows,
  computeComparisonBarShares,
  computeTeamScopeStatsFromRecords,
  extractBoxscoreRowsFromSummary,
  extractHeadToHead,
  extractSummaryMeta,
  type TeamMatchStatRecord,
} from "@/lib/match-stats";

function makeStatRow(
  overrides: Partial<TeamMatchStatRecord> & {
    espnEventId: string;
    matchDate: string | Date;
    goalsFor: number;
    goalsAgainst: number;
  }
): TeamMatchStatRecord {
  const result =
    overrides.goalsFor > overrides.goalsAgainst
      ? "W"
      : overrides.goalsFor < overrides.goalsAgainst
        ? "L"
        : "D";

  return {
    leagueSlug: "por.1",
    competitionType: "LEAGUE",
    season: "2026-27",
    teamId: "1929",
    teamName: "Benfica",
    opponentId: "2994",
    opponentName: "Braga",
    isHome: true,
    result,
    possessionPct: null,
    totalShots: null,
    shotsOnTarget: null,
    blockedShots: null,
    shotPct: null,
    corners: null,
    offsides: null,
    fouls: null,
    yellowCards: null,
    redCards: null,
    saves: null,
    passPct: null,
    accuratePasses: null,
    totalPasses: null,
    totalTackles: null,
    effectiveTackles: null,
    penaltyGoals: null,
    penaltyShots: null,
    ...overrides,
  };
}

describe("Match Stats engine (Neon rows + ESPN boxscore & seasonseries)", () => {
  it("computes goals, splits, and nullable boxscore averages ignoring null cup rows", () => {
    const rows: TeamMatchStatRecord[] = [
      // League home game with full boxscore
      makeStatRow({
        espnEventId: "101",
        leagueSlug: "por.1",
        competitionType: "LEAGUE",
        matchDate: "2026-12-06T18:00:00Z",
        isHome: true,
        opponentName: "Braga",
        goalsFor: 3,
        goalsAgainst: 0,
        possessionPct: 60,
        totalShots: 18,
        shotsOnTarget: 8,
        blockedShots: 4,
        shotPct: 44.4,
        corners: 7,
        offsides: 2,
        fouls: 10,
        yellowCards: 1,
        redCards: 0,
        saves: 2,
        passPct: 86,
        accuratePasses: 430,
        totalPasses: 500,
        penaltyGoals: 1,
        penaltyShots: 1,
      }),
      // Cup away game WITHOUT boxscore (all boxscore columns null — must NOT drag averages toward 0!)
      makeStatRow({
        espnEventId: "102",
        leagueSlug: "por.taca.portugal",
        competitionType: "CUP",
        matchDate: "2026-11-22T18:00:00Z",
        isHome: false,
        opponentName: "Chaves",
        goalsFor: 2,
        goalsAgainst: 1,
        possessionPct: null,
        totalShots: null,
        shotsOnTarget: null,
        corners: null,
        passPct: null,
        yellowCards: null,
        redCards: null,
      }),
      // UCL home game with full boxscore
      makeStatRow({
        espnEventId: "103",
        leagueSlug: "uefa.champions",
        competitionType: "EUROPEAN",
        matchDate: "2026-11-05T20:00:00Z",
        isHome: true,
        opponentName: "Ajax",
        goalsFor: 1,
        goalsAgainst: 1,
        possessionPct: 50,
        totalShots: 12,
        shotsOnTarget: 4,
        blockedShots: 2,
        shotPct: 33.3,
        corners: 5,
        offsides: 0,
        fouls: 14,
        yellowCards: 3,
        redCards: 1,
        saves: 4,
        passPct: 82,
        accuratePasses: 328,
        totalPasses: 400,
        penaltyGoals: 0,
        penaltyShots: 0,
      }),
    ];

    const stats = computeTeamScopeStatsFromRecords(rows, {
      teamId: "1929",
      rank: 2,
      points: 34,
    });

    expect(stats.played).toBe(3);
    expect(stats.wins).toBe(2);
    expect(stats.draws).toBe(1);
    expect(stats.losses).toBe(0);
    expect(stats.winPct).toBe(67);
    expect(stats.goalsFor).toBe(6);
    expect(stats.goalsAgainst).toBe(2);
    expect(stats.goalDifference).toBe(4);
    expect(stats.cleanSheets).toBe(1);
    expect(stats.cleanSheetsPct).toBe(33);
    expect(stats.scoredMatches).toBe(3);
    expect(stats.scoredMatchesPct).toBe(100);
    // Over 2.5: 3-0 (3), 2-1 (3) -> 2/3 = 67%
    expect(stats.over25Pct).toBe(67);
    // BTTS: 2-1, 1-1 -> 2/3 = 67%
    expect(stats.bttsPct).toBe(67);

    // Boxscore averages MUST divide by 2 (non-null games), NOT 3!
    expect(stats.boxscoreSampleCount).toBe(2);
    expect(stats.avgPossessionPct).toBe(55);
    expect(stats.avgTotalShots).toBe(15);
    expect(stats.avgShotsOnTarget).toBe(6);
    expect(stats.avgShotPct).toBe(40);
    expect(stats.avgCorners).toBe(6);
    expect(stats.avgPassPct).toBe(84.2);
    expect(stats.avgFouls).toBe(12);
    expect(stats.avgYellowCards).toBe(2);
    expect(stats.totalRedCards).toBe(1);
    expect(stats.totalPenaltyGoals).toBe(1);
    expect(stats.totalPenaltyShots).toBe(1);

    // Home split: #101 & #103
    expect(stats.homeSplit).toMatchObject({
      played: 2,
      wins: 1,
      draws: 1,
      losses: 0,
      goalsForPerGame: 2,
      goalsAgainstPerGame: 0.5,
      avgPossessionPct: 55,
      avgTotalShots: 15,
    });

    // Away split: #102 only (all boxscore fields null -> null averages)
    expect(stats.awaySplit).toMatchObject({
      played: 1,
      wins: 1,
      draws: 0,
      losses: 0,
      goalsForPerGame: 2,
      goalsAgainstPerGame: 1,
      avgPossessionPct: null,
      avgTotalShots: null,
    });
  });

  it("extracts 2 boxscore rows from /summary and preserves null when cup boxscore is absent", () => {
    const summaryWithBoxscore = {
      header: {
        season: { year: 2026 },
        competitions: [
          {
            date: "2026-12-06T20:00Z",
            status: { type: { name: "STATUS_FULL_TIME", state: "post", completed: true } },
            competitors: [
              {
                homeAway: "home",
                score: "2",
                team: { id: "1929", shortDisplayName: "Benfica" },
              },
              {
                homeAway: "away",
                score: "1",
                team: { id: "2994", shortDisplayName: "Braga" },
              },
            ],
          },
        ],
      },
      boxscore: {
        teams: [
          {
            team: { id: "1929" },
            statistics: [
              { name: "possessionPct", displayValue: "58.4" },
              { name: "totalShots", displayValue: "18" },
              { name: "shotsOnTarget", displayValue: "7" },
              { name: "shotPct", displayValue: "0.4" },
              { name: "wonCorners", displayValue: "8" },
              { name: "foulsCommitted", displayValue: "11" },
              { name: "yellowCards", displayValue: "2" },
              { name: "redCards", displayValue: "0" },
              { name: "saves", displayValue: "3" },
              { name: "accuratePasses", displayValue: "409" },
              { name: "totalPasses", displayValue: "458" },
              { name: "passPct", displayValue: "0.9" },
              { name: "penaltyKickGoals", displayValue: "0" },
              { name: "penaltyKickShots", displayValue: "1" },
            ],
          },
          {
            team: { id: "2994" },
            statistics: [
              { name: "possessionPct", displayValue: "41.6" },
              { name: "totalShots", displayValue: "9" },
              { name: "shotsOnTarget", displayValue: "4" },
              { name: "shotPct", displayValue: "0.4" },
              { name: "wonCorners", displayValue: "3" },
              { name: "foulsCommitted", displayValue: "15" },
              { name: "yellowCards", displayValue: "4" },
              { name: "redCards", displayValue: "1" },
              { name: "saves", displayValue: "4" },
              { name: "accuratePasses", displayValue: "260" },
              { name: "totalPasses", displayValue: "350" },
              { name: "passPct", displayValue: "0.7" },
              { name: "penaltyKickGoals", displayValue: "0" },
              { name: "penaltyKickShots", displayValue: "0" },
            ],
          },
        ],
      },
      keyEvents: [
        {
          id: "pe-1",
          scoringPlay: true,
          shootout: false,
          team: { id: "1929" },
          type: { id: "98", text: "Penalty - Scored", type: "penalty---scored" },
        },
        {
          id: "pe-shootout-ignored",
          scoringPlay: true,
          shootout: true,
          team: { id: "2994" },
          type: { id: "98", text: "Penalty - Scored", type: "penalty---scored" },
        },
      ],
    };

    const rows = extractBoxscoreRowsFromSummary(summaryWithBoxscore, {
      espnEventId: "7001",
      leagueSlug: "por.1",
      competitionType: "LEAGUE",
    });

    expect(rows).toHaveLength(2);
    expect(rows?.[0]).toMatchObject({
      espnEventId: "7001",
      teamId: "1929",
      opponentId: "2994",
      isHome: true,
      goalsFor: 2,
      goalsAgainst: 1,
      result: "W",
      possessionPct: 58.4,
      totalShots: 18,
      shotsOnTarget: 7,
      shotPct: 38.9,
      corners: 8,
      passPct: 89.3,
      accuratePasses: 409,
      totalPasses: 458,
      penaltyGoals: 1,
      penaltyShots: 1,
    });
    expect(rows?.[1]).toMatchObject({
      teamId: "2994",
      isHome: false,
      goalsFor: 1,
      goalsAgainst: 2,
      result: "L",
      redCards: 1,
      shotPct: 44.4,
      passPct: 74.3,
      penaltyGoals: 0,
      penaltyShots: 0,
    });

    // Legacy 0..1 ratios in DB rows without counts still normalize to 0..100%
    const legacyNormalized = computeTeamScopeStatsFromRecords([
      makeStatRow({
        espnEventId: "leg-1",
        matchDate: "2026-12-01T18:00:00Z",
        goalsFor: 1,
        goalsAgainst: 0,
        shotPct: 0.36,
        passPct: 0.885,
        totalShots: null,
        shotsOnTarget: null,
        totalPasses: null,
        accuratePasses: null,
      }),
    ]);
    expect(legacyNormalized.avgShotPct).toBe(36.0);
    expect(legacyNormalized.avgPassPct).toBe(88.5);

    // Empty boxscore (e.g. Coupe de France / Taça de Portugal early round)
    const summaryWithoutBoxscore = {
      header: summaryWithBoxscore.header,
      boxscore: { teams: [] },
    };
    const cupRows = extractBoxscoreRowsFromSummary(summaryWithoutBoxscore, {
      espnEventId: "7002",
      leagueSlug: "fra.coupe_de_france",
      competitionType: "CUP",
    });
    expect(cupRows).toHaveLength(2);
    expect(cupRows?.[0].goalsFor).toBe(2);
    expect(cupRows?.[0].possessionPct).toBeNull();
    expect(cupRows?.[0].totalShots).toBeNull();
    expect(cupRows?.[0].corners).toBeNull();
    expect(cupRows?.[0].passPct).toBeNull();
  });

  it("separates competition vs overall scopes and falls back to overall when competition has 0 matches", () => {
    const homeRows: TeamMatchStatRecord[] = [
      makeStatRow({
        espnEventId: "ucl-1",
        leagueSlug: "uefa.champions",
        competitionType: "EUROPEAN",
        matchDate: "2026-09-17T20:00:00Z",
        goalsFor: 2,
        goalsAgainst: 0,
      }),
    ];
    const awayRows: TeamMatchStatRecord[] = [
      makeStatRow({
        espnEventId: "eng-1",
        leagueSlug: "eng.1",
        competitionType: "LEAGUE",
        teamId: "359",
        teamName: "Arsenal",
        matchDate: "2026-09-14T18:00:00Z",
        goalsFor: 1,
        goalsAgainst: 2,
      }),
    ];

    const fallbackPayload = buildMatchStatsFromDbRows({
      matchId: "m-uuid",
      espnEventId: "401999",
      leagueSlug: "por.1",
      leagueName: "Liga Portugal",
      homeTeam: "Benfica",
      awayTeam: "Arsenal",
      homeTeamId: "1929",
      awayTeamId: "359",
      homeOverallRows: homeRows,
      awayOverallRows: awayRows,
      homeStanding: null,
      awayStanding: null,
      h2h: { totalMatches: 0, homeTeamWins: 0, draws: 0, awayTeamWins: 0, matches: [] },
    });

    expect(fallbackPayload.defaultScope).toBe("overall");
    expect(fallbackPayload.autoFallbackToOverall).toBe(true);
    expect(fallbackPayload.competition.home.played).toBe(0);
    expect(fallbackPayload.overall.home.played).toBe(1);

    const normalPayload = buildMatchStatsFromDbRows({
      matchId: "m-uuid-2",
      espnEventId: "401888",
      leagueSlug: "por.1",
      leagueName: "Liga Portugal",
      homeTeam: "Benfica",
      awayTeam: "Arsenal",
      homeTeamId: "1929",
      awayTeamId: "359",
      homeOverallRows: [
        ...homeRows,
        makeStatRow({
          espnEventId: "por-1",
          leagueSlug: "por.1",
          competitionType: "LEAGUE",
          matchDate: "2026-10-01T20:00:00Z",
          goalsFor: 3,
          goalsAgainst: 1,
        }),
      ],
      awayOverallRows: awayRows,
      homeStanding: { teamId: "1929", rank: 2, points: 34 },
      awayStanding: null,
      h2h: { totalMatches: 0, homeTeamWins: 0, draws: 0, awayTeamWins: 0, matches: [] },
    });

    expect(normalPayload.defaultScope).toBe("competition");
    expect(normalPayload.autoFallbackToOverall).toBe(false);
    expect(normalPayload.competition.home.played).toBe(1);
    expect(normalPayload.overall.home.played).toBe(2);
    expect(normalPayload.competition.home.rank).toBe(2);
    expect(normalPayload.overall.home.rank).toBeNull();
  });

  it("extracts H2H from ESPN seasonseries & standings metadata and handles empty H2H", () => {
    const rawSummary = {
      header: {
        season: { year: 2026 },
        competitions: [
          {
            competitors: [
              { homeAway: "home", team: { id: "1929", displayName: "Benfica" } },
              { homeAway: "away", team: { id: "2994", displayName: "Braga" } },
            ],
          },
        ],
      },
      standings: {
        groups: [
          {
            standings: {
              entries: [
                {
                  id: "1929",
                  team: "Benfica",
                  stats: [
                    { name: "rank", value: 2 },
                    { name: "points", value: 34 },
                  ],
                },
              ],
            },
          },
        ],
      },
      seasonseries: [
        {
          type: "head-to-head",
          events: [
            {
              id: "current-match",
              date: "2026-12-14T20:15Z",
              status: "pre",
              statusType: { completed: false },
              competitors: [
                { homeAway: "home", team: { id: "1929", shortDisplayName: "Benfica" }, score: "0" },
                { homeAway: "away", team: { id: "2994", shortDisplayName: "Braga" }, score: "0" },
              ],
            },
            {
              id: "h2h-1",
              date: "2026-05-11T19:15Z",
              status: "post",
              statusType: { completed: true },
              competitionName: "2025-26 Liga Portugal",
              competitors: [
                { homeAway: "home", team: { id: "1929", shortDisplayName: "Benfica" }, score: "2" },
                { homeAway: "away", team: { id: "2994", shortDisplayName: "Braga" }, score: "2" },
              ],
            },
            {
              id: "h2h-2",
              date: "2026-01-07T20:00Z",
              status: "post",
              statusType: { completed: true },
              competitionName: "Taça da Liga",
              competitors: [
                { homeAway: "home", team: { id: "2994", shortDisplayName: "Braga" }, score: "3" },
                { homeAway: "away", team: { id: "1929", shortDisplayName: "Benfica" }, score: "1" },
              ],
            },
            {
              id: "h2h-3",
              date: "2025-12-28T18:00Z",
              status: "post",
              statusType: { completed: true },
              competitionName: "2025-26 Liga Portugal",
              competitors: [
                { homeAway: "home", team: { id: "2994", shortDisplayName: "Braga" }, score: "0" },
                { homeAway: "away", team: { id: "1929", shortDisplayName: "Benfica" }, score: "2" },
              ],
            },
          ],
        },
      ],
    };

    const meta = extractSummaryMeta(rawSummary);
    expect(meta.homeTeamId).toBe("1929");
    expect(meta.awayTeamId).toBe("2994");
    expect(meta.standingsByTeamId.get("1929")).toEqual({
      teamId: "1929",
      rank: 2,
      points: 34,
    });

    const h2h = extractHeadToHead(rawSummary, "1929", "2994", "current-match");
    expect(h2h.totalMatches).toBe(3);
    expect(h2h.homeTeamWins).toBe(1);
    expect(h2h.draws).toBe(1);
    expect(h2h.awayTeamWins).toBe(1);
    expect(h2h.matches[0].eventId).toBe("h2h-1");

    const emptyH2H = extractHeadToHead({}, "1929", "2994", "current-match");
    expect(emptyH2H).toEqual({
      totalMatches: 0,
      homeTeamWins: 0,
      draws: 0,
      awayTeamWins: 0,
      matches: [],
    });
  });

  it("calcula proporções de barras para penáltis (0/X neutro) e diferença de golos com sinais", () => {
    // Penáltis: 0 convertidos vs 0 convertidos -> barra neutra
    expect(computeComparisonBarShares(0, 0)).toEqual({
      homePct: 50,
      awayPct: 50,
      isNeutral: true,
    });
    expect(computeComparisonBarShares(3, 1)).toEqual({
      homePct: 75,
      awayPct: 25,
      isNeutral: false,
    });

    // Diferença de golos com sinal (signed: true)
    expect(computeComparisonBarShares(0, 0, { signed: true })).toEqual({
      homePct: 50,
      awayPct: 50,
      isNeutral: true,
    });
    expect(computeComparisonBarShares(5, 5, { signed: true })).toEqual({
      homePct: 50,
      awayPct: 50,
      isNeutral: false,
    });
    expect(computeComparisonBarShares(12, 4, { signed: true })).toEqual({
      homePct: 75,
      awayPct: 25,
      isNeutral: false,
    });
    expect(computeComparisonBarShares(8, -3, { signed: true })).toEqual({
      homePct: 100,
      awayPct: 0,
      isNeutral: false,
    });
    expect(computeComparisonBarShares(0, -5, { signed: true })).toEqual({
      homePct: 100,
      awayPct: 0,
      isNeutral: false,
    });
    expect(computeComparisonBarShares(-2, -6, { signed: true })).toEqual({
      homePct: 75,
      awayPct: 25,
      isNeutral: false,
    });
  });
});
