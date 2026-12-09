import type { PredictionItemInput } from "@/lib/domain/predictions";
import { getOutcome1X2, type ScoringRulesConfig } from "@/lib/domain/scoring";
import type { SerializedMatch } from "@/lib/services/privacy";

export type MatchCardTone = "neutral" | "hit" | "fallback" | "miss";

/**
 * Resolve o tom visual do cartão no boletim da aba Jornada.
 * Apenas devolve um estado colorido quando o jogo já terminou e existe palpite submetido.
 */
export function resolveMatchCardTone(params: {
  match: Pick<
    SerializedMatch,
    "status" | "isExactScore" | "homeScore90" | "awayScore90"
  >;
  item: PredictionItemInput;
  hasSubmittedPrediction: boolean;
  scoringRules: ScoringRulesConfig;
}): MatchCardTone {
  const { match, item, hasSubmittedPrediction, scoringRules } = params;

  if (
    match.status !== "FINISHED" ||
    match.homeScore90 === null ||
    match.awayScore90 === null ||
    !hasSubmittedPrediction
  ) {
    return "neutral";
  }

  const actualOutcome = getOutcome1X2(match.homeScore90, match.awayScore90);

  if (!match.isExactScore) {
    if (!item.pick1 && !item.pickX && !item.pick2) {
      return "neutral";
    }
    const isHit =
      (actualOutcome === "1" && item.pick1) ||
      (actualOutcome === "X" && item.pickX) ||
      (actualOutcome === "2" && item.pick2);
    return isHit ? "hit" : "miss";
  }

  if (item.exactHome === null || item.exactAway === null) {
    return "neutral";
  }

  if (
    item.exactHome === match.homeScore90 &&
    item.exactAway === match.awayScore90
  ) {
    return "hit";
  }

  if (
    scoringRules.exactMatchOutcomeFallback &&
    getOutcome1X2(item.exactHome, item.exactAway) === actualOutcome
  ) {
    return "fallback";
  }

  return "miss";
}
