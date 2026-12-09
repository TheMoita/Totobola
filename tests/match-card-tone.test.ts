import { describe, expect, it } from "vitest";
import type { PredictionItemInput } from "@/lib/domain/predictions";
import { DEFAULT_SCORING_RULES } from "@/lib/domain/scoring";
import { resolveMatchCardTone } from "@/lib/match-card-tone";

function makeItem(
  overrides: Partial<PredictionItemInput> = {}
): PredictionItemInput {
  return {
    matchId: "m-1",
    pick1: false,
    pickX: false,
    pick2: false,
    exactHome: null,
    exactAway: null,
    ...overrides,
  };
}

describe("resolveMatchCardTone", () => {
  it("devolve neutral para jogos por terminar, adiados ou sem boletim submetido", () => {
    expect(
      resolveMatchCardTone({
        match: {
          status: "SCHEDULED",
          isExactScore: false,
          homeScore90: null,
          awayScore90: null,
        },
        item: makeItem({ pick1: true }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("neutral");

    expect(
      resolveMatchCardTone({
        match: {
          status: "IN_PROGRESS",
          isExactScore: false,
          homeScore90: 1,
          awayScore90: 0,
        },
        item: makeItem({ pick1: true }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("neutral");

    expect(
      resolveMatchCardTone({
        match: {
          status: "POSTPONED",
          isExactScore: false,
          homeScore90: null,
          awayScore90: null,
        },
        item: makeItem({ pick1: true }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("neutral");

    // Jogo 15 terminado 0-0 mas sem boletim submetido pelo utilizador -> neutral
    expect(
      resolveMatchCardTone({
        match: {
          status: "FINISHED",
          isExactScore: true,
          homeScore90: 0,
          awayScore90: 0,
        },
        item: makeItem({ exactHome: 0, exactAway: 0 }),
        hasSubmittedPrediction: false,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("neutral");
  });

  it("identifica acertos e erros em jogos 1X2 (simples e duplas)", () => {
    expect(
      resolveMatchCardTone({
        match: {
          status: "FINISHED",
          isExactScore: false,
          homeScore90: 2,
          awayScore90: 1,
        },
        item: makeItem({ pick1: true }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("hit");

    expect(
      resolveMatchCardTone({
        match: {
          status: "FINISHED",
          isExactScore: false,
          homeScore90: 2,
          awayScore90: 1,
        },
        item: makeItem({ pickX: true }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("miss");

    // Dupla 1X num empate -> hit
    expect(
      resolveMatchCardTone({
        match: {
          status: "FINISHED",
          isExactScore: false,
          homeScore90: 1,
          awayScore90: 1,
        },
        item: makeItem({ pick1: true, pickX: true }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("hit");

    // Dupla 1X numa vitória visitante -> miss
    expect(
      resolveMatchCardTone({
        match: {
          status: "FINISHED",
          isExactScore: false,
          homeScore90: 0,
          awayScore90: 2,
        },
        item: makeItem({ pick1: true, pickX: true }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("miss");
  });

  it("distingue hit, fallback azul e miss no 15.º jogo (Resultado Exato)", () => {
    // Exato -> hit (verde)
    expect(
      resolveMatchCardTone({
        match: {
          status: "FINISHED",
          isExactScore: true,
          homeScore90: 2,
          awayScore90: 1,
        },
        item: makeItem({ exactHome: 2, exactAway: 1 }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("hit");

    // Mesmo desfecho (1) com outro marcador e fallback ativo -> fallback (azul)
    expect(
      resolveMatchCardTone({
        match: {
          status: "FINISHED",
          isExactScore: true,
          homeScore90: 2,
          awayScore90: 1,
        },
        item: makeItem({ exactHome: 1, exactAway: 0 }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("fallback");

    // Com fallback desativado nas regras -> miss
    expect(
      resolveMatchCardTone({
        match: {
          status: "FINISHED",
          isExactScore: true,
          homeScore90: 2,
          awayScore90: 1,
        },
        item: makeItem({ exactHome: 1, exactAway: 0 }),
        hasSubmittedPrediction: true,
        scoringRules: {
          ...DEFAULT_SCORING_RULES,
          exactMatchOutcomeFallback: false,
        },
      })
    ).toBe("miss");

    // Desfecho errado -> miss
    expect(
      resolveMatchCardTone({
        match: {
          status: "FINISHED",
          isExactScore: true,
          homeScore90: 2,
          awayScore90: 1,
        },
        item: makeItem({ exactHome: 1, exactAway: 1 }),
        hasSubmittedPrediction: true,
        scoringRules: DEFAULT_SCORING_RULES,
      })
    ).toBe("miss");
  });
});
