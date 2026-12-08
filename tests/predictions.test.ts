import { describe, expect, it } from "vitest";
import {
  getMaxDuplasForMatchCount,
  validatePredictionSlip,
  type MatchSlotRule,
  type PredictionItemInput,
} from "@/lib/domain/predictions";

function makeMatches(totalCount: number): MatchSlotRule[] {
  return Array.from({ length: totalCount }, (_, idx) => ({
    matchId: `m-${idx + 1}`,
    slotNumber: idx + 1,
    isExactScore: idx + 1 === totalCount,
  }));
}

function makeBaseItems(
  matches: MatchSlotRule[],
  duplaSlots: number[] = []
): PredictionItemInput[] {
  const duplaSet = new Set(duplaSlots);
  return matches.map((m) => {
    if (m.isExactScore) {
      return {
        matchId: m.matchId,
        pick1: false,
        pickX: false,
        pick2: false,
        exactHome: 2,
        exactAway: 1,
      };
    }
    if (duplaSet.has(m.slotNumber)) {
      return {
        matchId: m.matchId,
        pick1: true,
        pickX: true,
        pick2: false,
        exactHome: null,
        exactAway: null,
      };
    }
    return {
      matchId: m.matchId,
      pick1: true,
      pickX: false,
      pick2: false,
      exactHome: null,
      exactAway: null,
    };
  });
}

describe("Predictions validation — 2 Duplas / 0 Triplas & dynamic limits", () => {
  it("computes dynamic maxDuplas by match count", () => {
    expect(getMaxDuplasForMatchCount(15)).toBe(2);
    expect(getMaxDuplasForMatchCount(6)).toBe(2);
    expect(getMaxDuplasForMatchCount(5)).toBe(1);
    expect(getMaxDuplasForMatchCount(4)).toBe(1);
    expect(getMaxDuplasForMatchCount(3)).toBe(0);
    expect(getMaxDuplasForMatchCount(2)).toBe(0);
    expect(getMaxDuplasForMatchCount(1)).toBe(0);
  });

  it("rejects any match with all 3 options selected (Triplas are forbidden)", () => {
    const matches = makeMatches(15);
    const items = makeBaseItems(matches);
    items[0] = {
      matchId: "m-1",
      pick1: true,
      pickX: true,
      pick2: true,
      exactHome: null,
      exactAway: null,
    };

    const result = validatePredictionSlip(matches, items);
    expect(result.valid).toBe(false);
    expect(result.stats.triplesFound).toBe(1);
    expect(result.errors.some((e) => e.includes("Triplas"))).toBe(true);
  });

  it("validates 0, 1, and 2 duplas on a 15-match slip and rejects 3 duplas", () => {
    const matches = makeMatches(15);

    const res0 = validatePredictionSlip(matches, makeBaseItems(matches, []));
    expect(res0.valid).toBe(true);
    expect(res0.stats.duplasUsed).toBe(0);
    expect(res0.stats.maxDuplas).toBe(2);
    expect(res0.warnings.length).toBe(1);

    const res1 = validatePredictionSlip(matches, makeBaseItems(matches, [1]));
    expect(res1.valid).toBe(true);
    expect(res1.stats.duplasUsed).toBe(1);
    expect(res1.warnings.length).toBe(1);

    const res2 = validatePredictionSlip(matches, makeBaseItems(matches, [1, 4]));
    expect(res2.valid).toBe(true);
    expect(res2.stats.duplasUsed).toBe(2);
    expect(res2.warnings).toEqual([]);

    const res3 = validatePredictionSlip(matches, makeBaseItems(matches, [1, 4, 7]));
    expect(res3.valid).toBe(false);
    expect(res3.stats.duplasUsed).toBe(3);
    expect(res3.errors.some((e) => e.includes("limite de 2 dupla"))).toBe(true);
  });

  it("enforces dynamic dupla limits for N=5 (max 1), N=3 (max 0), and N=1 (exact score only)", () => {
    // N = 5 -> max 1 dupla
    const matches5 = makeMatches(5);
    expect(validatePredictionSlip(matches5, makeBaseItems(matches5, [1])).valid).toBe(true);
    expect(validatePredictionSlip(matches5, makeBaseItems(matches5, [1, 2])).valid).toBe(false);

    // N = 3 -> max 0 duplas
    const matches3 = makeMatches(3);
    expect(validatePredictionSlip(matches3, makeBaseItems(matches3, [])).valid).toBe(true);
    expect(validatePredictionSlip(matches3, makeBaseItems(matches3, [1])).valid).toBe(false);

    // N = 1 -> single exact-score match, max 0 duplas
    const matches1 = makeMatches(1);
    const res1 = validatePredictionSlip(matches1, makeBaseItems(matches1, []));
    expect(res1.valid).toBe(true);
    expect(res1.stats.maxDuplas).toBe(0);
    expect(res1.stats.exactScoreCount).toBe(1);
    expect(res1.warnings).toEqual([]);
  });

  it("rejects missing picks, invalid exact scores, and exact scores placed on 1X2 slots", () => {
    const matches = makeMatches(4);
    const items = makeBaseItems(matches);
    items[0].pick1 = false; // 0 options selected
    items[1].exactHome = 1; // exact score on 1X2 slot
    items[3].exactHome = -1; // negative exact score

    const result = validatePredictionSlip(matches, items);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });
});
