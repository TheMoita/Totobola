import { describe, expect, it } from "vitest";
import {
  buildMatchStatsPayload,
  computeTeamScopeStats,
  extractFallbackMatchesFromLastFive,
  extractHeadToHead,
  extractSummaryMeta,
  extractTeamScheduleMatches,
  type TeamCompletedMatch,
} from "@/lib/match-stats";

function makeCompletedMatch(
  overrides: Partial<TeamCompletedMatch> & {
    eventId: string;
    dateUtc: string;
    goalsFor: number;
    goalsAgainst: number;
  }
): TeamCompletedMatch {
  const result =
    overrides.goalsFor > overrides.goalsAgainst
      ? "W"
      : overrides.goalsFor < overrides.goalsAgainst
        ? "L"
        : "D";
  return {
    leagueSlug: "por.1",
    competitionName: "Liga Portugal",
    isHome: true,
    opponentName: "Adversário",
    result,
    ...overrides,
  };
}

describe("Match Stats pure calculation & ESPN parsers", () => {
  it("computes averages, consistency percentages, last 5 form, and home/away splits accurately", () => {
    const matches: TeamCompletedMatch[] = [
      // Home: 3-0 W (clean sheet, scored, over 2.5, no BTTS)
      makeCompletedMatch({
        eventId: "6",
        dateUtc: "2026-12-06T18:00:00Z",
        isHome: true,
        opponentName: "Braga",
        goalsFor: 3,
        goalsAgainst: 0,
      }),
      // Away: 2-1 W (scored, over 2.5, BTTS)
      makeCompletedMatch({
        eventId: "5",
        dateUtc: "2026-11-29T18:00:00Z",
        isHome: false,
        opponentName: "Porto",
        goalsFor: 2,
        goalsAgainst: 1,
      }),
      // Home: 1-1 D (scored, BTTS, under 2.5)
      makeCompletedMatch({
        eventId: "4",
        dateUtc: "2026-11-22T18:00:00Z",
        isHome: true,
        opponentName: "Sporting",
        goalsFor: 1,
        goalsAgainst: 1,
      }),
      // Away: 0-2 L (no score, no clean sheet, under 2.5, no BTTS)
      makeCompletedMatch({
        eventId: "3",
        dateUtc: "2026-11-15T18:00:00Z",
        isHome: false,
        opponentName: "Vitória",
        goalsFor: 0,
        goalsAgainst: 2,
      }),
      // Home: 2-0 W (clean sheet, scored, under 2.5)
      makeCompletedMatch({
        eventId: "2",
        dateUtc: "2026-11-08T18:00:00Z",
        isHome: true,
        opponentName: "Estoril",
        goalsFor: 2,
        goalsAgainst: 0,
      }),
      // Away: 0-0 D (clean sheet, no score) — 6th newest, excluded from lastFive
      makeCompletedMatch({
        eventId: "1",
        dateUtc: "2026-11-01T18:00:00Z",
        isHome: false,
        opponentName: "Rio Ave",
        goalsFor: 0,
        goalsAgainst: 0,
      }),
    ];

    const stats = computeTeamScopeStats(matches, {
      teamId: "1929",
      rank: 2,
      points: 34,
    });

    expect(stats.played).toBe(6);
    expect(stats.wins).toBe(3);
    expect(stats.draws).toBe(2);
    expect(stats.losses).toBe(1);
    expect(stats.winPct).toBe(50);
    expect(stats.rank).toBe(2);
    expect(stats.points).toBe(34);

    // Total GF = 8 (1.33/j), GA = 4 (0.67/j), GD = +4
    expect(stats.goalsFor).toBe(8);
    expect(stats.goalsForPerGame).toBe(1.33);
    expect(stats.goalsAgainst).toBe(4);
    expect(stats.goalsAgainstPerGame).toBe(0.67);
    expect(stats.goalDifference).toBe(4);

    // Clean sheets: matches #6, #2, #1 -> 3/6 = 50%
    expect(stats.cleanSheets).toBe(3);
    expect(stats.cleanSheetsPct).toBe(50);
    // Scored matches: #6, #5, #4, #2 -> 4/6 = 67%
    expect(stats.scoredMatches).toBe(4);
    expect(stats.scoredMatchesPct).toBe(67);
    // Over 2.5: #6 (3), #5 (3) -> 2/6 = 33%
    expect(stats.over25Count).toBe(2);
    expect(stats.over25Pct).toBe(33);
    // BTTS: #5 (2-1), #4 (1-1) -> 2/6 = 33%
    expect(stats.bttsCount).toBe(2);
    expect(stats.bttsPct).toBe(33);

    // Last 5 newest-first
    expect(stats.lastFive).toHaveLength(5);
    expect(stats.lastFive.map((r) => r.result)).toEqual(["W", "W", "D", "L", "W"]);
    expect(stats.lastFive[0]).toMatchObject({
      eventId: "6",
      opponentName: "Braga",
      scoreLabel: "3-0",
      isHome: true,
    });

    // Home split: #6 (3-0), #4 (1-1), #2 (2-0) => 3j, 2-1-0, GF=6 (2/j), GA=1 (0.33/j)
    expect(stats.homeSplit).toEqual({
      played: 3,
      wins: 2,
      draws: 1,
      losses: 0,
      goalsFor: 6,
      goalsAgainst: 1,
      goalsForPerGame: 2,
      goalsAgainstPerGame: 0.33,
    });

    // Away split: #5 (2-1), #3 (0-2), #1 (0-0) => 3j, 1-1-1, GF=2 (0.67/j), GA=3 (1/j)
    expect(stats.awaySplit).toEqual({
      played: 3,
      wins: 1,
      draws: 1,
      losses: 1,
      goalsFor: 2,
      goalsAgainst: 3,
      goalsForPerGame: 0.67,
      goalsAgainstPerGame: 1,
    });
  });

  it("filters official current-season schedule matches and excludes friendlies & uncompleted fixtures", () => {
    const rawSchedule = {
      season: { year: 2026 },
      events: [
        {
          id: "m-league",
          date: "2026-12-05T15:30Z",
          season: { year: 2026 },
          league: { slug: "por.1", shortName: "Liga Portugal" },
          competitions: [
            {
              status: { type: { name: "STATUS_FULL_TIME", state: "post", completed: true } },
              competitors: [
                {
                  homeAway: "home",
                  score: { value: 0, displayValue: "0" },
                  team: { id: "3472", shortDisplayName: "Nacional" },
                },
                {
                  homeAway: "away",
                  score: { value: 4, displayValue: "4" },
                  team: { id: "1929", shortDisplayName: "Benfica" },
                },
              ],
            },
          ],
        },
        {
          id: "m-ucl",
          date: "2026-11-26T20:00Z",
          season: { year: 2026 },
          league: { slug: "uefa.europa", name: "UEFA Europa League" },
          competitions: [
            {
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
                  team: { id: "100", shortDisplayName: "Nice" },
                },
              ],
            },
          ],
        },
        {
          id: "m-friendly",
          date: "2026-07-15T19:00Z",
          season: { year: 2026 },
          league: { slug: "club.friendly", name: "Club Friendly" },
          competitions: [
            {
              status: { type: { name: "STATUS_FULL_TIME", state: "post", completed: true } },
              competitors: [
                { homeAway: "home", score: { value: 5 }, team: { id: "1929", shortDisplayName: "Benfica" } },
                { homeAway: "away", score: { value: 0 }, team: { id: "999", shortDisplayName: "Farense" } },
              ],
            },
          ],
        },
        {
          id: "m-scheduled",
          date: "2026-12-20T19:00Z",
          season: { year: 2026 },
          league: { slug: "por.1", shortName: "Liga Portugal" },
          competitions: [
            {
              status: { type: { name: "STATUS_SCHEDULED", state: "pre", completed: false } },
              competitors: [
                { homeAway: "home", team: { id: "1929", shortDisplayName: "Benfica" } },
                { homeAway: "away", team: { id: "2994", shortDisplayName: "Braga" } },
              ],
            },
          ],
        },
        {
          id: "m-prev-season",
          date: "2026-05-10T18:00Z",
          season: { year: 2025 },
          league: { slug: "por.1", shortName: "Liga Portugal" },
          competitions: [
            {
              status: { type: { name: "STATUS_FULL_TIME", state: "post", completed: true } },
              competitors: [
                { homeAway: "home", score: { value: 1 }, team: { id: "1929", shortDisplayName: "Benfica" } },
                { homeAway: "away", score: { value: 1 }, team: { id: "2994", shortDisplayName: "Braga" } },
              ],
            },
          ],
        },
      ],
    };

    const parsed = extractTeamScheduleMatches(rawSchedule, "1929", 2026);
    expect(parsed).toHaveLength(2);
    expect(parsed.map((m) => m.eventId)).toEqual(["m-league", "m-ucl"]);
    expect(parsed[0]).toMatchObject({
      isHome: false,
      opponentName: "Nacional",
      goalsFor: 4,
      goalsAgainst: 0,
      result: "W",
    });
  });

  it("separates competition vs overall scopes and falls back automatically to overall when competition has 0 matches", () => {
    const uclOnlyHome = [
      makeCompletedMatch({
        eventId: "ucl-1",
        dateUtc: "2026-09-17T20:00:00Z",
        leagueSlug: "uefa.champions",
        competitionName: "Champions League",
        goalsFor: 2,
        goalsAgainst: 0,
      }),
    ];
    const domesticOnlyAway = [
      makeCompletedMatch({
        eventId: "dom-1",
        dateUtc: "2026-09-14T18:00:00Z",
        leagueSlug: "eng.1",
        competitionName: "Premier League",
        goalsFor: 1,
        goalsAgainst: 2,
      }),
    ];

    const fallbackPayload = buildMatchStatsPayload({
      matchId: "m-uuid",
      espnEventId: "401999",
      leagueSlug: "por.1",
      leagueName: "Liga Portugal",
      homeTeam: "Benfica",
      awayTeam: "Arsenal",
      homeTeamId: "1929",
      awayTeamId: "359",
      homeOverallMatches: uclOnlyHome,
      awayOverallMatches: domesticOnlyAway,
      homeStanding: { teamId: "1929", rank: null, points: null },
      awayStanding: null,
      h2h: { totalMatches: 0, homeTeamWins: 0, draws: 0, awayTeamWins: 0, matches: [] },
      partialData: false,
    });

    expect(fallbackPayload.competition.home.played).toBe(0);
    expect(fallbackPayload.competition.away.played).toBe(0);
    expect(fallbackPayload.overall.home.played).toBe(1);
    expect(fallbackPayload.overall.away.played).toBe(1);
    expect(fallbackPayload.defaultScope).toBe("overall");
    expect(fallbackPayload.autoFallbackToOverall).toBe(true);
    expect(fallbackPayload.leagueShortName).toBe("Liga Portugal");

    // When competition HAS matches, defaultScope stays "competition"
    const normalPayload = buildMatchStatsPayload({
      matchId: "m-uuid-2",
      espnEventId: "401888",
      leagueSlug: "por.1",
      leagueName: "Liga Portugal",
      homeTeam: "Benfica",
      awayTeam: "Braga",
      homeTeamId: "1929",
      awayTeamId: "2994",
      homeOverallMatches: [
        ...uclOnlyHome,
        makeCompletedMatch({
          eventId: "por-1",
          dateUtc: "2026-10-01T20:00:00Z",
          leagueSlug: "por.1",
          goalsFor: 3,
          goalsAgainst: 1,
        }),
      ],
      awayOverallMatches: domesticOnlyAway,
      homeStanding: { teamId: "1929", rank: 2, points: 34 },
      awayStanding: { teamId: "2994", rank: 6, points: 21 },
      h2h: { totalMatches: 0, homeTeamWins: 0, draws: 0, awayTeamWins: 0, matches: [] },
      partialData: false,
    });

    expect(normalPayload.defaultScope).toBe("competition");
    expect(normalPayload.autoFallbackToOverall).toBe(false);
    expect(normalPayload.competition.home.played).toBe(1);
    expect(normalPayload.overall.home.played).toBe(2);
    expect(normalPayload.competition.home.rank).toBe(2);
    expect(normalPayload.overall.home.rank).toBeNull();
  });

  it("extracts H2H from ESPN seasonseries, handles empty H2H cleanly, and supports lastFive fallback", () => {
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
                {
                  id: "2994",
                  team: "Braga",
                  stats: [
                    { name: "rank", value: 6 },
                    { name: "points", value: 21 },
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
      lastFiveGames: [
        {
          team: { id: "1929", displayName: "Benfica" },
          events: [
            {
              id: "lf-1",
              gameDate: "2026-12-01T20:00Z",
              homeTeamId: "1929",
              awayTeamId: "21610",
              homeTeamScore: "3",
              awayTeamScore: "1",
              leagueName: "Liga Portugal",
              opponent: { displayName: "Estrela" },
            },
          ],
        },
      ],
    };

    const meta = extractSummaryMeta(rawSummary);
    expect(meta.homeTeamId).toBe("1929");
    expect(meta.awayTeamId).toBe("2994");
    expect(meta.seasonYear).toBe(2026);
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

    const fallbackMatches = extractFallbackMatchesFromLastFive(rawSummary, "1929");
    expect(fallbackMatches).toHaveLength(1);
    expect(fallbackMatches[0]).toMatchObject({
      eventId: "lf-1",
      isHome: true,
      opponentName: "Estrela",
      goalsFor: 3,
      goalsAgainst: 1,
      result: "W",
    });
  });
});
