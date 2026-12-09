"use client";

import { BarChart3 } from "lucide-react";
import type { ReactNode } from "react";
import type { PredictionItemInput } from "@/lib/domain/predictions";
import type { ScoringRulesConfig } from "@/lib/domain/scoring";
import type { SerializedMatch } from "@/lib/services/privacy";
import { TeamLogo } from "./TeamLogo";

export interface MatchCardFrameProps {
  match: SerializedMatch;
  scoringRules: ScoringRulesConfig;
  headerBadge?: ReactNode;
  onOpenStats?: (match: SerializedMatch) => void;
  children: ReactNode;
}

interface MatchCardProps {
  match: SerializedMatch;
  item: PredictionItemInput;
  isLocked: boolean;
  scoringRules: ScoringRulesConfig;
  earnedPoints: number;
  onTogglePick: (match: SerializedMatch, option: "1" | "X" | "2") => void;
  onUpdateExactScore: (
    match: SerializedMatch,
    side: "home" | "away",
    value: number
  ) => void;
  onOpenStats?: (match: SerializedMatch) => void;
}

function formatCompactKickoff(iso: string): string {
  const date = new Date(iso);
  const weekday = new Intl.DateTimeFormat("pt-PT", { weekday: "short" })
    .format(date)
    .replace(/\./g, "")
    .toUpperCase();
  const time = new Intl.DateTimeFormat("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${weekday} ${time}`;
}

function getActualOutcome(match: SerializedMatch): "1" | "X" | "2" | null {
  if (
    match.status !== "FINISHED" ||
    match.homeScore90 === null ||
    match.awayScore90 === null
  ) {
    return null;
  }
  if (match.homeScore90 > match.awayScore90) return "1";
  if (match.homeScore90 < match.awayScore90) return "2";
  return "X";
}

export function MatchCardFrame({
  match,
  scoringRules,
  headerBadge,
  onOpenStats,
  children,
}: MatchCardFrameProps) {
  const showScore =
    match.status === "IN_PROGRESS" || match.status === "FINISHED";

  const headerAndMatch = (
    <>
      {/* 1-line Header + Thin Divider */}
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-neutral-100 pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-md bg-[#C8102E] px-2 py-0.5 text-xs font-bold tabular-nums text-white">
            {String(match.slotNumber).padStart(2, "0")}
          </span>
          <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            {match.leagueName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {headerBadge}
          <span className="whitespace-nowrap rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tabular-nums text-neutral-600">
            {formatCompactKickoff(match.kickoffUtc)}
          </span>
          {onOpenStats && (
            <BarChart3
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-neutral-400"
            />
          )}
        </div>
      </div>

      {/* Exact-Score Rule Banner */}
      {match.isExactScore && (
        <div className="mb-3 rounded-xl bg-[#FEF2F2] px-3 py-1.5 text-center text-[10px] font-extrabold uppercase tracking-wider text-[#C8102E]">
          RESULTADO EXATO • +{scoringRules.pointsExactScore} PTS
          {scoringRules.exactMatchOutcomeFallback
            ? ` / +${scoringRules.points1x2} DESFECHO`
            : ""}
        </div>
      )}

      {/* Side-by-Side Confrontation (3 Columns) */}
      <div className="my-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {/* Home Team */}
        <div className="flex min-w-0 flex-col items-center gap-1.5">
          <TeamLogo src={match.homeLogo} teamName={match.homeTeam} size="lg" />
          <span className="line-clamp-2 text-center text-[13px] font-bold leading-tight text-neutral-900">
            {match.homeTeam}
          </span>
        </div>

        {/* Center VS / Live or Final Score */}
        <div className="flex shrink-0 flex-col items-center justify-center">
          {showScore ? (
            <>
              <span className="tabular-nums text-lg font-extrabold tracking-tight text-neutral-900">
                {match.homeScore90 ?? 0} - {match.awayScore90 ?? 0}
              </span>
              {match.status === "IN_PROGRESS" ? (
                <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#C8102E]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C8102E]" />
                  AO VIVO
                </span>
              ) : (
                <span className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                  FINAL
                </span>
              )}
            </>
          ) : match.status === "POSTPONED" || match.status === "CANCELED" ? (
            <>
              <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-bold text-neutral-500">
                VS
              </span>
              <span className="mt-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                {match.status === "POSTPONED" ? "ADIADO" : "CANCELADO"}
              </span>
            </>
          ) : (
            <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-bold text-neutral-500">
              VS
            </span>
          )}
        </div>

        {/* Away Team */}
        <div className="flex min-w-0 flex-col items-center gap-1.5">
          <TeamLogo src={match.awayLogo} teamName={match.awayTeam} size="lg" />
          <span className="line-clamp-2 text-center text-[13px] font-bold leading-tight text-neutral-900">
            {match.awayTeam}
          </span>
        </div>
      </div>
    </>
  );

  return (
    <article
      className={`rounded-3xl border border-black/5 bg-white p-4 shadow-[0_6px_20px_rgba(0,0,0,0.06)] ${
        match.isExactScore ? "ring-1 ring-[#C8102E]/25" : ""
      }`}
    >
      {onOpenStats ? (
        <button
          type="button"
          onClick={() => onOpenStats(match)}
          aria-label={`Ver estatísticas de ${match.homeTeam} vs ${match.awayTeam}`}
          className="block w-full rounded-2xl text-left transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/40"
        >
          {headerAndMatch}
        </button>
      ) : (
        <div className="w-full">{headerAndMatch}</div>
      )}

      {children}
    </article>
  );
}

export function MatchCard({
  match,
  item,
  isLocked,
  scoringRules,
  earnedPoints,
  onTogglePick,
  onUpdateExactScore,
  onOpenStats,
}: MatchCardProps) {
  const selectedCount =
    Number(item.pick1) + Number(item.pickX) + Number(item.pick2);
  const isDupla = !match.isExactScore && selectedCount === 2;
  const actualOutcome = getActualOutcome(match);
  const isFinishedLocked = match.status === "FINISHED" && isLocked;

  return (
    <MatchCardFrame
      match={match}
      scoringRules={scoringRules}
      onOpenStats={onOpenStats}
      headerBadge={
        isDupla ? (
          <span className="whitespace-nowrap rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#C8102E]">
            DUPLA
          </span>
        ) : undefined
      }
    >

      {/* Selector: 1X2 Segmented Capsule (Matches 01-14) or Exact-Score Capsule (Match 15) */}
      {!match.isExactScore ? (
        <>
          <div className="grid grid-cols-3 gap-1 rounded-full bg-[#F1F2F4] p-1">
            {(
              [
                { key: "1", label: "1", active: item.pick1 },
                { key: "X", label: "X", active: item.pickX },
                { key: "2", label: "2", active: item.pick2 },
              ] as const
            ).map((btn) => {
              let pillClass = isLocked
                ? "text-neutral-700"
                : "text-neutral-700 hover:bg-black/5";

              if (isFinishedLocked && actualOutcome) {
                if (btn.active && btn.key === actualOutcome) {
                  pillClass = "bg-[#15803D] text-white shadow-sm";
                } else if (btn.active && btn.key !== actualOutcome) {
                  pillClass = "bg-[#C8102E] text-white shadow-sm";
                } else if (!btn.active && btn.key === actualOutcome) {
                  pillClass =
                    "bg-white text-[#15803D] ring-1 ring-[#15803D]/40";
                } else {
                  pillClass = "text-neutral-500";
                }
              } else if (btn.active) {
                pillClass = "bg-[#C8102E] text-white shadow-sm";
              }

              return (
                <button
                  key={btn.key}
                  type="button"
                  disabled={isLocked}
                  onClick={() => onTogglePick(match, btn.key)}
                  aria-pressed={btn.active}
                  className={`flex h-10 items-center justify-center rounded-full text-sm font-bold transition-all ${pillClass} ${
                    isLocked ? "cursor-default" : "active:scale-[0.97]"
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>

          {isFinishedLocked && (
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-neutral-500">
                Desfecho:{" "}
                <strong className="text-neutral-900">
                  {actualOutcome ?? "—"}
                </strong>
              </span>
              <span
                className={`tabular-nums rounded-full px-2.5 py-0.5 font-bold ${
                  earnedPoints > 0
                    ? "bg-[#DCFCE7] text-[#15803D]"
                    : "bg-[#FEF2F2] text-[#B91C1C]"
                }`}
              >
                {earnedPoints > 0 ? `+${earnedPoints} pt` : "✕ 0 pts"}
              </span>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 rounded-full bg-[#F1F2F4] p-1.5">
            {(
              [
                {
                  side: "home" as const,
                  label: "Casa",
                  value: item.exactHome ?? 0,
                },
                {
                  side: "away" as const,
                  label: "Fora",
                  value: item.exactAway ?? 0,
                },
              ] as const
            ).map((sideObj, index) => (
              <div
                key={sideObj.side}
                className="contents"
              >
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    disabled={isLocked || sideObj.value <= 0}
                    onClick={() =>
                      onUpdateExactScore(
                        match,
                        sideObj.side,
                        sideObj.value - 1
                      )
                    }
                    aria-label={`Diminuir golos ${sideObj.label}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-black/5 bg-white text-base font-bold text-neutral-900 shadow-xs transition hover:bg-neutral-50 active:scale-[0.96] disabled:cursor-default disabled:opacity-40"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={99}
                    disabled={isLocked}
                    aria-label={`Golos ${sideObj.label}`}
                    value={sideObj.value}
                    onChange={(e) => {
                      const n = Number.parseInt(e.target.value, 10);
                      onUpdateExactScore(
                        match,
                        sideObj.side,
                        Number.isNaN(n) ? 0 : n
                      );
                    }}
                    className="tabular-nums w-8 bg-transparent text-center text-base font-extrabold text-neutral-900 [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    disabled={isLocked || sideObj.value >= 99}
                    onClick={() =>
                      onUpdateExactScore(
                        match,
                        sideObj.side,
                        sideObj.value + 1
                      )
                    }
                    aria-label={`Aumentar golos ${sideObj.label}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-black/5 bg-white text-base font-bold text-neutral-900 shadow-xs transition hover:bg-neutral-50 active:scale-[0.96] disabled:cursor-default disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
                {index === 0 && (
                  <span
                    aria-hidden="true"
                    className="px-0.5 text-xs font-extrabold text-neutral-400"
                  >
                    :
                  </span>
                )}
              </div>
            ))}
          </div>

          {isFinishedLocked && (
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="tabular-nums font-semibold text-neutral-500">
                Palpite:{" "}
                <strong className="text-neutral-900">
                  {item.exactHome ?? 0} - {item.exactAway ?? 0}
                </strong>
              </span>
              <span
                className={`tabular-nums rounded-full px-2.5 py-0.5 font-bold ${
                  earnedPoints >= scoringRules.pointsExactScore
                    ? "bg-[#DCFCE7] text-[#15803D]"
                    : earnedPoints > 0
                      ? "bg-[#E0F2FE] text-[#0369A1]"
                      : "bg-[#FEF2F2] text-[#B91C1C]"
                }`}
              >
                {earnedPoints >= scoringRules.pointsExactScore
                  ? `+${earnedPoints} pts`
                  : earnedPoints > 0
                    ? `+${earnedPoints} pt desfecho`
                    : "✕ 0 pts"}
              </span>
            </div>
          )}
        </>
      )}
    </MatchCardFrame>
  );
}
