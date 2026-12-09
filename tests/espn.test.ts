import { describe, expect, it } from "vitest";
import {
  extractRegulationScore90,
  filterMatchesByUtcWindow,
  isRegulationTimeGoal,
  mapEspnStatus,
  parseEspnSummaryMatch,
  type EspnCompetition,
  type NormalizedEspnMatch,
} from "@/lib/providers/espn";

function makeCompetition(overrides: Partial<EspnCompetition>): EspnCompetition {
  return {
    status: {
      period: 2,
      type: {
        name: "STATUS_FULL_TIME",
        state: "post",
        completed: true,
      },
    },
    competitors: [
      {
        homeAway: "home",
        score: "0",
        team: { id: "100", shortDisplayName: "Casa" },
      },
      {
        homeAway: "away",
        score: "0",
        team: { id: "200", shortDisplayName: "Fora" },
      },
    ],
    ...overrides,
  };
}

describe("ESPN provider — 90-minute regulation score & filters", () => {
  it("uses competitor.score directly when STATUS_FULL_TIME (no details dependency)", () => {
    const comp = makeCompetition({
      status: {
        period: 2,
        type: { name: "STATUS_FULL_TIME", state: "post", completed: true },
      },
      competitors: [
        {
          homeAway: "home",
          score: "3",
          team: { id: "100", shortDisplayName: "Benfica" },
        },
        {
          homeAway: "away",
          score: "1",
          team: { id: "200", shortDisplayName: "Porto" },
        },
      ],
      details: [], // empty details must NOT override competitor.score in FT
    });

    expect(extractRegulationScore90(comp)).toEqual({
      homeScore90: 3,
      awayScore90: 1,
      wentToExtraTime: false,
    });
  });

  it("keeps 90'+3' stoppage-time goal (even with clock.value > 5400) and excludes 104' extra-time goal in STATUS_FINAL_AET", () => {
    const comp = makeCompetition({
      status: {
        period: 4,
        type: { name: "STATUS_FINAL_AET", state: "post", completed: true },
      },
      competitors: [
        {
          homeAway: "home",
          score: "2",
          team: { id: "100", shortDisplayName: "Inter" },
        },
        {
          homeAway: "away",
          score: "1",
          team: { id: "200", shortDisplayName: "Barcelona" },
        },
      ],
      details: [
        {
          scoringPlay: true,
          shootout: false,
          clock: { value: 1800, displayValue: "30'" },
          team: { id: "200" },
          scoreValue: 1,
        },
        {
          scoringPlay: true,
          shootout: false,
          // Simulates stoppage-time clock.value > 5400 that previously risked exclusion
          clock: { value: 5580, displayValue: "90'+3'" },
          team: { id: "100" },
          scoreValue: 1,
        },
        {
          scoringPlay: true,
          shootout: false,
          clock: { value: 6240, displayValue: "104'" },
          team: { id: "100" },
          scoreValue: 1,
        },
      ],
    });

    expect(extractRegulationScore90(comp)).toEqual({
      homeScore90: 1,
      awayScore90: 1,
      wentToExtraTime: true,
    });
  });

  it("respects explicit detail.period <= 2 vs period >= 3 when present", () => {
    expect(
      isRegulationTimeGoal({
        scoringPlay: true,
        shootout: false,
        period: 2,
        clock: { value: 5650, displayValue: "90'+5'" },
      })
    ).toBe(true);

    expect(
      isRegulationTimeGoal({
        scoringPlay: true,
        shootout: false,
        period: { number: 3 },
        clock: { value: 5600, displayValue: "94'" },
      })
    ).toBe(false);
  });

  it("excludes shootout goals in STATUS_FINAL_PEN and yields 0-0 if regulation had no goals", () => {
    const comp = makeCompetition({
      status: {
        period: 5,
        type: { name: "STATUS_FINAL_PEN", state: "post", completed: true },
      },
      competitors: [
        {
          homeAway: "home",
          score: "0",
          shootoutScore: "4",
          team: { id: "100", shortDisplayName: "Casa" },
        },
        {
          homeAway: "away",
          score: "0",
          shootoutScore: "2",
          team: { id: "200", shortDisplayName: "Fora" },
        },
      ],
      details: [
        {
          scoringPlay: true,
          shootout: true,
          clock: { value: 7200, displayValue: "120'" },
          team: { id: "100" },
          scoreValue: 1,
        },
        {
          scoringPlay: true,
          shootout: true,
          clock: { value: 7200, displayValue: "120'" },
          team: { id: "200" },
          scoreValue: 1,
        },
      ],
    });

    expect(extractRegulationScore90(comp)).toEqual({
      homeScore90: 0,
      awayScore90: 0,
      wentToExtraTime: true,
    });
  });

  it("credits the benefiting team on ownGoal: true in ESPN details during AET/PEN", () => {
    // Verified against real ESPN payload (ita.1 401875006 & ucl 733145):
    // detail.team.id is the team that receives the goal on the scoreboard.
    const comp = makeCompetition({
      status: {
        period: 4,
        type: { name: "STATUS_FINAL_AET", state: "post", completed: true },
      },
      competitors: [
        {
          homeAway: "home",
          score: "2",
          team: { id: "111", shortDisplayName: "Juventus" },
        },
        {
          homeAway: "away",
          score: "1",
          team: { id: "118", shortDisplayName: "Udinese" },
        },
      ],
      details: [
        {
          scoringPlay: true,
          ownGoal: true,
          shootout: false,
          clock: { value: 978, displayValue: "17'" },
          team: { id: "111" }, // Juventus benefits from own goal
          scoreValue: 1,
        },
        {
          scoringPlay: true,
          ownGoal: false,
          shootout: false,
          clock: { value: 4200, displayValue: "70'" },
          team: { id: "118" },
          scoreValue: 1,
        },
        {
          scoringPlay: true,
          ownGoal: false,
          shootout: false,
          clock: { value: 6600, displayValue: "110'" },
          team: { id: "111" },
          scoreValue: 1,
        },
      ],
    });

    expect(extractRegulationScore90(comp)).toEqual({
      homeScore90: 1,
      awayScore90: 1,
      wentToExtraTime: true,
    });
  });

  it("maps all 5 ESPN match statuses accurately (pre, in, post, postponed, canceled)", () => {
    expect(mapEspnStatus({ name: "STATUS_SCHEDULED", state: "pre", completed: false })).toBe("SCHEDULED");
    expect(mapEspnStatus({ name: "STATUS_IN_PROGRESS", state: "in", completed: false })).toBe("IN_PROGRESS");
    expect(mapEspnStatus({ name: "STATUS_SECOND_HALF", state: "in", completed: false })).toBe("IN_PROGRESS");
    expect(mapEspnStatus({ name: "STATUS_FULL_TIME", state: "post", completed: true })).toBe("FINISHED");
    expect(mapEspnStatus({ name: "STATUS_FINAL", state: "post", completed: false })).toBe("FINISHED");
    expect(mapEspnStatus({ name: "STATUS_FINAL_AET", state: "post", completed: true })).toBe("FINISHED");
    expect(mapEspnStatus({ name: "STATUS_FINAL_PEN", state: "post", completed: true })).toBe("FINISHED");
    expect(mapEspnStatus({ name: "STATUS_POSTPONED", state: "pre", completed: false })).toBe("POSTPONED");
    expect(mapEspnStatus({ name: "STATUS_CANCELED", state: "post", completed: false })).toBe("CANCELED");
    expect(mapEspnStatus({ name: "STATUS_ABANDONED", state: "post", completed: false })).toBe("CANCELED");
  });

  it("extracts live scores while IN_PROGRESS and returns null-null when SCHEDULED", () => {
    const liveComp = makeCompetition({
      status: {
        period: 2,
        type: { name: "STATUS_SECOND_HALF", state: "in", completed: false },
      },
      competitors: [
        { homeAway: "home", score: "2", team: { id: "1", shortDisplayName: "Arsenal" } },
        { homeAway: "away", score: "4", team: { id: "2", shortDisplayName: "Real Madrid" } },
      ],
    });

    expect(extractRegulationScore90(liveComp)).toEqual({
      homeScore90: 2,
      awayScore90: 4,
      wentToExtraTime: false,
    });

    const preComp = makeCompetition({
      status: {
        period: 0,
        type: { name: "STATUS_SCHEDULED", state: "pre", completed: false },
      },
      competitors: [
        { homeAway: "home", score: "0", team: { id: "1", shortDisplayName: "Arsenal" } },
        { homeAway: "away", score: "0", team: { id: "2", shortDisplayName: "Real Madrid" } },
      ],
    });

    expect(extractRegulationScore90(preComp)).toEqual({
      homeScore90: null,
      awayScore90: null,
      wentToExtraTime: false,
    });
  });

  it("parses fallback /summary payload for live and finished matches", () => {
    const summaryLive = {
      header: {
        id: "401915367",
        competitions: [
          {
            date: "2026-12-09T20:00Z",
            status: {
              period: 2,
              type: { name: "STATUS_SECOND_HALF", state: "in", completed: false },
            },
            competitors: [
              { homeAway: "home", score: "2", team: { id: "359", shortDisplayName: "Arsenal" } },
              { homeAway: "away", score: "4", team: { id: "86", shortDisplayName: "Real Madrid" } },
            ],
          },
        ],
      },
    };

    const parsed = parseEspnSummaryMatch("uefa.champions", "401915367", summaryLive);
    expect(parsed).not.toBeNull();
    expect(parsed?.status).toBe("IN_PROGRESS");
    expect(parsed?.homeScore90).toBe(2);
    expect(parsed?.awayScore90).toBe(4);
    expect(parsed?.espnEventId).toBe("401915367");
  });

  it("filters matches strictly inside the UTC window to eliminate ET/UTC spillover", () => {
    const base: Omit<NormalizedEspnMatch, "espnEventId" | "kickoffUtc"> = {
      leagueSlug: "eng.1",
      homeTeamId: null,
      awayTeamId: null,
      homeTeam: "A",
      awayTeam: "B",
      homeLogo: null,
      awayLogo: null,
      status: "SCHEDULED",
      homeScore90: null,
      awayScore90: null,
      wentToExtraTime: false,
      rawStatusName: "STATUS_SCHEDULED",
    };

    const matches: NormalizedEspnMatch[] = [
      { ...base, espnEventId: "too-early", kickoffUtc: new Date("2026-12-10T23:45:00Z") },
      { ...base, espnEventId: "start-ok", kickoffUtc: new Date("2026-12-11T00:00:00Z") },
      { ...base, espnEventId: "end-ok", kickoffUtc: new Date("2026-12-14T23:59:59Z") },
      { ...base, espnEventId: "too-late", kickoffUtc: new Date("2026-12-15T01:00:00Z") },
    ];

    const filtered = filterMatchesByUtcWindow(matches, {
      startUtc: new Date("2026-12-11T00:00:00.000Z"),
      endUtc: new Date("2026-12-14T23:59:59.999Z"),
    });

    expect(filtered.map((m) => m.espnEventId)).toEqual(["start-ok", "end-ok"]);
  });
});
