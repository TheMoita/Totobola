import { describe, expect, it } from "vitest";
import {
  buildRoundDraw,
  createSeededRng,
  isWeekAlreadyGenerated,
  type CandidateMatch,
} from "@/lib/domain/round-generator";
import {
  computeLockTimeUtc,
  getDomesticWeekendWindow,
  getEuropeanWeekWindow,
  isRoundLocked,
} from "@/lib/domain/windows";

function makeCandidate(
  id: string,
  leagueSlug: string,
  kickoffIso: string,
  status: CandidateMatch["status"] = "SCHEDULED"
): CandidateMatch {
  return {
    espnEventId: id,
    leagueSlug,
    homeTeam: `Casa ${id}`,
    awayTeam: `Fora ${id}`,
    homeLogo: null,
    awayLogo: null,
    kickoffUtc: new Date(kickoffIso),
    status,
  };
}

describe("Round generator, windows & idempotency", () => {
  it("builds domestic 15-match draw with league variety and excludes started/postponed/out-of-window matches", () => {
    const now = new Date("2026-12-09T10:00:00Z"); // Wednesday
    const window = getDomesticWeekendWindow(now);
    expect(window.weekKey).toBe("DOMESTIC-2026-12-11");

    const leagues = [
      "por.1",
      "eng.1",
      "esp.1",
      "fra.1",
      "ger.1",
      "ita.1",
      "ned.1",
      "bel.1",
    ];
    const candidates: CandidateMatch[] = [];
    let counter = 1;

    for (const slug of leagues) {
      for (let i = 0; i < 4; i += 1) {
        const day = 11 + (i % 4);
        const hour = 14 + i;
        candidates.push(
          makeCandidate(
            `${slug}-${counter++}`,
            slug,
            `2026-12-${day}T${String(hour).padStart(2, "0")}:00:00Z`
          )
        );
      }
    }

    // Add ineligible matches that must be excluded
    candidates.push(
      makeCandidate("postponed-1", "por.1", "2026-12-12T18:00:00Z", "POSTPONED"),
      makeCandidate("canceled-1", "eng.1", "2026-12-12T18:00:00Z", "CANCELED"),
      makeCandidate("started-1", "esp.1", "2026-12-09T09:00:00Z", "SCHEDULED"),
      makeCandidate("out-of-window", "ita.1", "2026-12-16T20:00:00Z", "SCHEDULED")
    );

    const draw = buildRoundDraw({
      category: "DOMESTIC",
      candidates,
      nowUtc: now,
      window,
      rng: createSeededRng(42),
    });

    expect(draw.created).toBe(true);
    if (!draw.created) return;

    expect(draw.totalMatches).toBe(15);
    expect(draw.count1x2).toBe(14);
    expect(draw.maxDuplas).toBe(2);
    expect(draw.matches.filter((m) => m.isExactScore)).toHaveLength(1);
    expect(draw.matches[14].slotNumber).toBe(15);
    expect(draw.matches[14].isExactScore).toBe(true);

    // Variety & cap check: no single league exceeds 3 matches, and broad multi-league representation
    const countsByLeague = new Map<string, number>();
    for (const m of draw.matches) {
      countsByLeague.set(m.leagueSlug, (countsByLeague.get(m.leagueSlug) ?? 0) + 1);
      expect(draw.matches[14].relevanceScore).toBeGreaterThanOrEqual(m.relevanceScore);
    }
    expect(countsByLeague.size).toBeGreaterThanOrEqual(6);
    for (const [, cnt] of countsByLeague) {
      expect(cnt).toBeLessThanOrEqual(3);
    }

    // None of the excluded IDs can appear
    const ids = new Set(draw.matches.map((m) => m.espnEventId));
    expect(ids.has("postponed-1")).toBe(false);
    expect(ids.has("canceled-1")).toBe(false);
    expect(ids.has("started-1")).toBe(false);
    expect(ids.has("out-of-window")).toBe(false);
  });

  it("handles EUROPEAN rounds with N=18, N=5, N=3, N=1 (Saturday final), and N=0", () => {
    const monday = new Date("2026-12-07T08:00:00Z");
    const window = getEuropeanWeekWindow(monday);
    expect(window.weekKey).toBe("EUROPEAN-2026-12-08");
    expect(window.startUtc.toISOString()).toBe("2026-12-08T00:00:00.000Z");
    expect(window.endUtc.toISOString()).toBe("2026-12-13T23:59:59.999Z");

    // N = 0 -> created: false
    const draw0 = buildRoundDraw({
      category: "EUROPEAN",
      candidates: [],
      nowUtc: monday,
      window,
    });
    expect(draw0).toEqual({
      created: false,
      reason: "no_matches",
      eligibleCount: 0,
      minRequired: 1,
    });

    // N = 1 -> single Champions League final on Saturday!
    const saturdayFinal = makeCandidate(
      "ucl-final",
      "uefa.champions",
      "2026-12-12T20:00:00Z" // Saturday inside Tue-Sun European window
    );
    const draw1 = buildRoundDraw({
      category: "EUROPEAN",
      candidates: [saturdayFinal],
      nowUtc: monday,
      window,
    });
    expect(draw1.created).toBe(true);
    if (draw1.created) {
      expect(draw1.totalMatches).toBe(1);
      expect(draw1.count1x2).toBe(0);
      expect(draw1.maxDuplas).toBe(0);
      expect(draw1.matches[0].slotNumber).toBe(1);
      expect(draw1.matches[0].isExactScore).toBe(true);
      expect(draw1.matches[0].espnEventId).toBe("ucl-final");
    }

    // N = 3 -> 2x 1X2 + 1 exact score, maxDuplas = 0, prioritizes Champions League exact score
    const draw3 = buildRoundDraw({
      category: "EUROPEAN",
      candidates: [
        makeCandidate("uecl-1", "uefa.europa.conf", "2026-12-10T20:00:00Z"),
        makeCandidate("ucl-1", "uefa.champions", "2026-12-09T20:00:00Z"),
        makeCandidate("uel-1", "uefa.europa", "2026-12-10T17:45:00Z"),
      ],
      nowUtc: monday,
      window,
    });
    expect(draw3.created).toBe(true);
    if (draw3.created) {
      expect(draw3.totalMatches).toBe(3);
      expect(draw3.count1x2).toBe(2);
      expect(draw3.maxDuplas).toBe(0);
      expect(draw3.matches[2].espnEventId).toBe("ucl-1");
      expect(draw3.matches[2].isExactScore).toBe(true);
    }

    // N = 5 -> 4x 1X2 + 1 exact score, maxDuplas = 1, picks latest UCL match when multiple UCL exist
    const draw5 = buildRoundDraw({
      category: "EUROPEAN",
      candidates: [
        makeCandidate("ucl-early", "uefa.champions", "2026-12-08T17:45:00Z"),
        makeCandidate("ucl-late", "uefa.champions", "2026-12-09T20:00:00Z"),
        makeCandidate("uel-a", "uefa.europa", "2026-12-10T17:45:00Z"),
        makeCandidate("uel-b", "uefa.europa", "2026-12-10T20:00:00Z"),
        makeCandidate("uecl-a", "uefa.europa.conf", "2026-12-10T20:00:00Z"),
      ],
      nowUtc: monday,
      window,
    });
    expect(draw5.created).toBe(true);
    if (draw5.created) {
      expect(draw5.totalMatches).toBe(5);
      expect(draw5.count1x2).toBe(4);
      expect(draw5.maxDuplas).toBe(1);
      expect(draw5.matches[4].espnEventId).toBe("ucl-late");
      expect(draw5.matches[4].isExactScore).toBe(true);
    }

    // N = 18 (League Phase) -> caps at 15 matches, maxDuplas = 2, UCL > UEL > UECL priority with all 3 represented
    const candidates18: CandidateMatch[] = Array.from({ length: 18 }, (_, i) =>
      makeCandidate(
        `eu-${i + 1}`,
        i < 6 ? "uefa.champions" : i < 12 ? "uefa.europa" : "uefa.europa.conf",
        `2026-12-${i < 6 ? "08" : i < 12 ? "09" : "10"}T20:00:00Z`
      )
    );
    const draw18 = buildRoundDraw({
      category: "EUROPEAN",
      candidates: candidates18,
      nowUtc: monday,
      window,
      rng: createSeededRng(7),
    });
    expect(draw18.created).toBe(true);
    if (draw18.created) {
      expect(draw18.totalMatches).toBe(15);
      expect(draw18.count1x2).toBe(14);
      expect(draw18.maxDuplas).toBe(2);
      const countByComp = draw18.matches.reduce<Record<string, number>>(
        (acc, m) => {
          acc[m.leagueSlug] = (acc[m.leagueSlug] ?? 0) + 1;
          return acc;
        },
        {}
      );
      expect(countByComp["uefa.champions"]).toBeGreaterThanOrEqual(5);
      expect(countByComp["uefa.europa"]).toBeGreaterThanOrEqual(4);
      expect(countByComp["uefa.europa.conf"]).toBeGreaterThanOrEqual(4);
      expect(draw18.matches[14].leagueSlug).toBe("uefa.champions");
    }
  });

  it("enforces week_key idempotency and 5-minute lock_time_utc rule", () => {
    const wed = new Date("2026-12-09T09:00:00Z");
    const thu = new Date("2026-12-10T15:00:00Z");
    const wk1 = getDomesticWeekendWindow(wed).weekKey;
    const wk2 = getDomesticWeekendWindow(thu).weekKey;
    expect(wk1).toBe(wk2);

    const existing = [wk1];
    expect(isWeekAlreadyGenerated(existing, wk2)).toBe(true);
    expect(isWeekAlreadyGenerated(existing, "DOMESTIC-2026-12-18")).toBe(false);

    const lockTime = computeLockTimeUtc([
      new Date("2026-12-12T15:00:00Z"),
      new Date("2026-12-11T20:15:00Z"),
    ]);
    expect(lockTime.toISOString()).toBe("2026-12-11T20:10:00.000Z");
    expect(isRoundLocked(lockTime, new Date("2026-12-11T20:09:59Z"))).toBe(false);
    expect(isRoundLocked(lockTime, new Date("2026-12-11T20:10:00Z"))).toBe(true);
  });
});
