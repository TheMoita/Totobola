export interface MatchSlotRule {
  matchId: string;
  slotNumber: number;
  isExactScore: boolean;
}

export interface PredictionItemInput {
  matchId: string;
  pick1: boolean;
  pickX: boolean;
  pick2: boolean;
  exactHome: number | null;
  exactAway: number | null;
}

export interface PredictionValidationStats {
  totalMatches: number;
  singlesUsed: number;
  duplasUsed: number;
  maxDuplas: number;
  triplesFound: number;
  exactScoreCount: number;
}

export interface PredictionValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  stats: PredictionValidationStats;
}

/**
 * Dynamic dupla limit per round size:
 * - N >= 6 (>= 5 1X2 matches): up to 2 duplas
 * - N = 4..5 (3-4 1X2 matches): up to 1 dupla
 * - N <= 3 (0-2 1X2 matches): 0 duplas
 */
export function getMaxDuplasForMatchCount(totalMatches: number): number {
  if (totalMatches >= 6) return 2;
  if (totalMatches >= 4) return 1;
  return 0;
}

/**
 * Validates a full Totobola prediction slip under the 2-dupla / 0-tripla rules.
 */
export function validatePredictionSlip(
  matches: MatchSlotRule[],
  items: PredictionItemInput[],
  options?: { maxDuplasOverride?: number }
): PredictionValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const maxDuplas =
    options?.maxDuplasOverride ?? getMaxDuplasForMatchCount(matches.length);

  if (matches.length === 0) {
    return {
      valid: false,
      errors: ["A jornada não tem jogos configurados."],
      warnings: [],
      stats: {
        totalMatches: 0,
        singlesUsed: 0,
        duplasUsed: 0,
        maxDuplas,
        triplesFound: 0,
        exactScoreCount: 0,
      },
    };
  }

  const matchById = new Map(matches.map((m) => [m.matchId, m]));
  const itemByMatchId = new Map<string, PredictionItemInput>();

  for (const item of items) {
    if (!matchById.has(item.matchId)) {
      errors.push(`Jogo desconhecido no boletim (${item.matchId}).`);
      continue;
    }
    if (itemByMatchId.has(item.matchId)) {
      errors.push(`Palpite duplicado para o mesmo jogo (${item.matchId}).`);
      continue;
    }
    itemByMatchId.set(item.matchId, item);
  }

  let singlesUsed = 0;
  let duplasUsed = 0;
  let triplesFound = 0;
  let exactScoreCount = 0;

  const sortedMatches = [...matches].sort(
    (a, b) => a.slotNumber - b.slotNumber
  );

  for (const match of sortedMatches) {
    const item = itemByMatchId.get(match.matchId);
    if (!item) {
      errors.push(`Jogo ${match.slotNumber}: palpite em falta.`);
      continue;
    }

    if (match.isExactScore) {
      exactScoreCount += 1;
      if (item.pick1 || item.pickX || item.pick2) {
        errors.push(
          `Jogo ${match.slotNumber}: o jogo de resultado exato não aceita opções 1/X/2.`
        );
      }
      const homeValid =
        typeof item.exactHome === "number" &&
        Number.isInteger(item.exactHome) &&
        item.exactHome >= 0 &&
        item.exactHome <= 99;
      const awayValid =
        typeof item.exactAway === "number" &&
        Number.isInteger(item.exactAway) &&
        item.exactAway >= 0 &&
        item.exactAway <= 99;

      if (!homeValid || !awayValid) {
        errors.push(
          `Jogo ${match.slotNumber}: indica um resultado exato válido (inteiros >= 0 para casa e fora).`
        );
      }
      continue;
    }

    if (item.exactHome !== null || item.exactAway !== null) {
      errors.push(
        `Jogo ${match.slotNumber}: apenas o último jogo aceita resultado exato.`
      );
    }

    const selectedCount =
      Number(item.pick1) + Number(item.pickX) + Number(item.pick2);

    if (selectedCount === 0) {
      errors.push(
        `Jogo ${match.slotNumber}: seleciona pelo menos uma opção (1, X ou 2).`
      );
    } else if (selectedCount === 3) {
      triplesFound += 1;
      errors.push(
        `Jogo ${match.slotNumber}: Triplas (1X2) não são permitidas — máximo de 2 opções por jogo.`
      );
    } else if (selectedCount === 2) {
      duplasUsed += 1;
    } else {
      singlesUsed += 1;
    }
  }

  if (duplasUsed > maxDuplas) {
    errors.push(
      maxDuplas === 0
        ? `Esta jornada não permite duplas (usaste ${duplasUsed}).`
        : `Excedeste o limite de ${maxDuplas} dupla(s) permitida(s) nesta jornada (usaste ${duplasUsed}).`
    );
  }

  if (errors.length === 0 && duplasUsed < maxDuplas) {
    const remaining = maxDuplas - duplasUsed;
    warnings.push(
      `Ainda tens ${remaining} dupla${remaining > 1 ? "s" : ""} disponível${remaining > 1 ? "eis" : ""} por utilizar.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats: {
      totalMatches: matches.length,
      singlesUsed,
      duplasUsed,
      maxDuplas,
      triplesFound,
      exactScoreCount,
    },
  };
}
