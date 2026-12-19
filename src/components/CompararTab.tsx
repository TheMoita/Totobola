"use client";

import { Lock } from "lucide-react";
import {
  DEFAULT_SCORING_RULES,
  getOutcome1X2,
  type ScoringRulesConfig,
} from "@/lib/domain/scoring";
import type {
  SerializedComparisonPrediction,
  SerializedMatch,
  SerializedPredictionItem,
  SerializedRoundPayload,
} from "@/lib/services/privacy";
import { MatchCardFrame } from "./MatchCard";

interface CompararTabProps {
  round: SerializedRoundPayload | null;
  scoringRules?: ScoringRulesConfig;
  onGoToJornada?: () => void;
}

function formatPickLabel(
  match: SerializedMatch,
  item: SerializedPredictionItem | undefined
): string {
  if (!item) return "—";
  if (match.isExactScore) {
    if (item.exactHome === null || item.exactAway === null) return "—";
    return `${item.exactHome}-${item.exactAway}`;
  }
  const parts: string[] = [];
  if (item.pick1) parts.push("1");
  if (item.pickX) parts.push("X");
  if (item.pick2) parts.push("2");
  return parts.length > 0 ? parts.join("") : "—";
}

type PickStatus =
  | "exact_hit"
  | "fallback_hit"
  | "hit"
  | "miss"
  | "pending"
  | "unbet";

function getPickStatus(
  match: SerializedMatch,
  item: SerializedPredictionItem | undefined,
  scoringRules: ScoringRulesConfig
): PickStatus {
  if (!item) return "unbet";
  if (
    match.status !== "FINISHED" ||
    match.homeScore90 === null ||
    match.awayScore90 === null
  ) {
    return "pending";
  }

  if (match.isExactScore) {
    if (
      item.exactHome === match.homeScore90 &&
      item.exactAway === match.awayScore90
    ) {
      return "exact_hit";
    }
    if (
      item.exactHome !== null &&
      item.exactAway !== null &&
      scoringRules.exactMatchOutcomeFallback &&
      getOutcome1X2(item.exactHome, item.exactAway) ===
        getOutcome1X2(match.homeScore90, match.awayScore90)
    ) {
      return "fallback_hit";
    }
    return "miss";
  }

  if (item.pointsEarned > 0) return "hit";

  const outcome = getOutcome1X2(match.homeScore90, match.awayScore90);
  const hit =
    (outcome === "1" && item.pick1) ||
    (outcome === "X" && item.pickX) ||
    (outcome === "2" && item.pick2);
  return hit ? "hit" : "miss";
}

function getPlayerGridColsClass(count: number): string {
  if (count <= 1) return "grid-cols-1";
  if (count === 2) return "grid-cols-2";
  return "grid-cols-3";
}

export function CompararTab({
  round,
  scoringRules = DEFAULT_SCORING_RULES,
  onGoToJornada,
}: CompararTabProps) {
  if (!round) {
    return (
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center shadow-xs">
        <p className="text-base font-bold text-[#111827]">
          Sem jornada para comparar
        </p>
        <p className="mt-1 text-sm text-[#6B7280]">
          Quando existir uma jornada ativa, poderás comparar os palpites aqui.
        </p>
      </div>
    );
  }

  if (round.compareBlockedReason === "LATE_ENTRY_SUBMIT_REQUIRED") {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl border border-[#FDE68A] bg-white p-5 text-center shadow-xs">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#FEF3C7] text-[#B45309]">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="text-base font-bold text-[#111827]">
            Apostas tardias abertas
          </h2>
          <p className="mt-1.5 text-sm text-[#6B7280]">
            Para veres os palpites dos outros amigos, submete primeiro o teu
            boletim com os jogos que ainda não começaram.
          </p>
          {onGoToJornada && (
            <button
              type="button"
              onClick={onGoToJornada}
              className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-[#C8102E] px-4 text-xs font-extrabold text-white transition hover:bg-[#A30D24]"
            >
              Ir para a Jornada
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!round.isLocked || !round.comparisonPredictions) {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 text-center shadow-xs">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#FEF2F2] text-[#C8102E]">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="text-base font-bold text-[#111827]">
            Palpites ocultos até ao fecho
          </h2>
          <p className="mt-1.5 text-sm text-[#6B7280]">
            Por privacidade, os palpites dos outros amigos só ficam visíveis após{" "}
            <span className="font-semibold text-[#111827]">
              {new Intl.DateTimeFormat("pt-PT", {
                weekday: "short",
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date(round.lockTimeUtc))}
            </span>
            .
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
            Estado dos Boletins
          </h3>
          <div className="mt-2.5 space-y-2">
            {round.participants.map((p) => (
              <div
                key={p.userId}
                className="flex items-center justify-between rounded-xl border border-[#F3F4F6] bg-[#F9FAFB] px-3 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: p.avatarColor }}
                  />
                  <span className="text-sm font-semibold text-[#111827]">
                    {p.displayName}
                  </span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    p.submitted
                      ? "bg-[#DCFCE7] text-[#15803D]"
                      : "bg-[#F3F4F6] text-[#6B7280]"
                  }`}
                >
                  {p.submitted ? "Submetido" : "Pendente"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const allPlayers: SerializedComparisonPrediction[] =
    round.comparisonPredictions;
  const submittedPlayers = allPlayers.filter((p) => p.submitted);
  const displayPlayers =
    submittedPlayers.length > 0 ? submittedPlayers : allPlayers;
  const nonSubmittedPlayers =
    submittedPlayers.length > 0 ? allPlayers.filter((p) => !p.submitted) : [];
  const gridColsClass = getPlayerGridColsClass(displayPlayers.length);

  const itemMaps = new Map(
    displayPlayers.map((p) => [
      p.userId,
      new Map(p.items.map((it) => [it.matchId, it])),
    ])
  );

  return (
    <div className="space-y-3 pb-4">
      {/* Points summary bar */}
      <section className="rounded-3xl border border-black/5 bg-white p-4 shadow-[0_6px_20px_rgba(0,0,0,0.06)]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
            {round.category === "DOMESTIC" ? "Ligas" : "Europeias"} • Jornada{" "}
            {round.roundNumber}
          </span>
          <span className="text-xs font-semibold text-[#6B7280]">
            {round.matches.filter((m) => m.status === "FINISHED").length}/
            {round.matches.length} terminados
          </span>
        </div>

        <div className={`mt-2.5 grid ${gridColsClass} gap-2`}>
          {displayPlayers.map((player) => (
            <div
              key={player.userId}
              className="min-w-0 rounded-2xl border border-neutral-200/80 bg-[#F9FAFB] px-2 py-2 text-center"
            >
              <div className="flex items-center justify-center gap-1">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: player.avatarColor }}
                />
                <span className="truncate text-xs font-bold text-[#111827]">
                  {player.displayName}
                </span>
              </div>
              <p className="tabular-nums mt-0.5 text-base font-extrabold text-[#C8102E]">
                {player.totalPoints} {player.totalPoints === 1 ? "pt" : "pts"}
              </p>
            </div>
          ))}
        </div>

        {nonSubmittedPlayers.length > 0 && (
          <p className="mt-2 text-center text-[11px] font-medium text-neutral-500">
            Sem boletim:{" "}
            {nonSubmittedPlayers.map((p) => p.displayName).join(", ")}
          </p>
        )}
      </section>

      {/* Per-match comparison cards */}
      {round.matches.map((match) => (
        <MatchCardFrame key={match.id} match={match}>
          <div className={`grid ${gridColsClass} gap-1.5`}>
            {displayPlayers.map((player) => {
              const item = itemMaps.get(player.userId)?.get(match.id);
              const label = formatPickLabel(match, item);
              const status = getPickStatus(match, item, scoringRules);

              let boxClass =
                "border-neutral-200/80 bg-[#F4F5F7] text-neutral-900";
              if (status === "unbet") {
                boxClass =
                  "border-neutral-200/70 bg-[#F4F5F7] text-neutral-400";
              } else if (status === "hit" || status === "exact_hit") {
                boxClass = "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]";
              } else if (status === "fallback_hit") {
                boxClass = "border-[#BAE6FD] bg-[#E0F2FE] text-[#0369A1]";
              } else if (status === "miss") {
                boxClass = "border-[#FECACA] bg-[#FEE2E2]/70 text-[#991B1B]";
              }

              return (
                <div
                  key={player.userId}
                  className={`flex min-w-0 flex-col items-center justify-center rounded-2xl border px-1.5 py-2 text-center ${boxClass}`}
                >
                  <div className="flex max-w-full items-center justify-center gap-1">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: player.avatarColor }}
                    />
                    <span className="truncate text-[10px] font-semibold opacity-85">
                      {player.displayName}
                    </span>
                  </div>
                  <span className="tabular-nums mt-0.5 whitespace-nowrap text-xs font-extrabold leading-tight">
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </MatchCardFrame>
      ))}
    </div>
  );
}
