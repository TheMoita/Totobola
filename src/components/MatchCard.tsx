"use client";

import { BarChart3 } from "lucide-react";
import type { ReactNode } from "react";
import type { PredictionItemInput } from "@/lib/domain/predictions";
import type { ScoringRulesConfig } from "@/lib/domain/scoring";
import { resolveMatchCardTone, type MatchCardTone } from "@/lib/match-card-tone";
import type { SerializedMatch } from "@/lib/services/privacy";
import { TeamLogo } from "./TeamLogo";

export interface MatchCardFrameProps {
  match: SerializedMatch;
  tone?: MatchCardTone;
  headerBadge?: ReactNode;
  onOpenStats?: (match: SerializedMatch) => void;
  children: ReactNode;
}

interface MatchCardProps {
  match: SerializedMatch;
  item: PredictionItemInput;
  isLocked: boolean;
  lateEntryLocked?: boolean;
  hasSubmittedPrediction: boolean;
  scoringRules: ScoringRulesConfig;
  onTogglePick: (match: SerializedMatch, option: "1" | "X" | "2") => void;
  onUpdateExactScore: (
    match: SerializedMatch,
    side: "home" | "away",
    value: number
  ) => void;
  onOpenStats?: (match: SerializedMatch) => void;
}

const FRAME_STYLES_BY_TONE: Record<
  MatchCardTone,
  {
    card: string;
    divider: string;
    slotBadge: string;
    kickoffPill: string;
  }
> = {
  neutral: {
    card: "border-black/5 bg-white",
    divider: "border-neutral-100",
    slotBadge: "bg-[#C8102E] text-white",
    kickoffPill: "bg-neutral-100 text-neutral-600",
  },
  hit: {
    card: "border-[#86EFAC] bg-[#F0FDF4]",
    divider: "border-emerald-200/70",
    slotBadge: "bg-[#16A34A] text-white",
    kickoffPill: "border border-emerald-200/60 bg-white/75 text-emerald-800/80",
  },
  fallback: {
    card: "border-[#93C5FD] bg-[#EFF6FF]",
    divider: "border-blue-200/70",
    slotBadge: "bg-[#2563EB] text-white",
    kickoffPill: "border border-blue-200/60 bg-white/75 text-blue-800/80",
  },
  miss: {
    card: "border-[#FECACA] bg-[#FEF2F2]",
    divider: "border-red-200/70",
    slotBadge: "bg-[#C8102E] text-white",
    kickoffPill: "border border-red-200/60 bg-white/75 text-red-900/70",
  },
};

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
  tone = "neutral",
  muted = false,
  headerBadge,
  onOpenStats,
  children,
}: MatchCardFrameProps & { muted?: boolean }) {
  const showScore =
    match.status === "IN_PROGRESS" || match.status === "FINISHED";
  const toneStyle = FRAME_STYLES_BY_TONE[tone];

  const headerAndMatch = (
    <>
      {/* 1-line Header + Thin Divider */}
      <div
        className={`mb-3 flex items-center justify-between gap-2 border-b pb-2.5 ${toneStyle.divider}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${toneStyle.slotBadge}`}
          >
            {String(match.slotNumber).padStart(2, "0")}
          </span>
          <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            {match.leagueName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {headerBadge}
          <span
            className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tabular-nums ${toneStyle.kickoffPill}`}
          >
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
      className={`rounded-3xl border p-4 shadow-[0_6px_20px_rgba(0,0,0,0.06)] ${toneStyle.card} ${
        match.isExactScore && tone === "neutral"
          ? "ring-1 ring-[#C8102E]/25"
          : ""
      } ${muted ? "opacity-75" : ""}`}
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
  lateEntryLocked = false,
  hasSubmittedPrediction,
  scoringRules,
  onTogglePick,
  onUpdateExactScore,
  onOpenStats,
}: MatchCardProps) {
  const selectedCount =
    Number(item.pick1) + Number(item.pickX) + Number(item.pick2);
  const isDupla = !lateEntryLocked && !match.isExactScore && selectedCount === 2;
  const actualOutcome = getActualOutcome(match);
  const tone = lateEntryLocked
    ? "neutral"
    : resolveMatchCardTone({
        match,
        item,
        hasSubmittedPrediction,
        scoringRules,
      });

  const duplaBadgeClass =
    tone === "hit"
      ? "bg-emerald-100 text-[#15803D]"
      : tone === "miss"
        ? "bg-[#FEE2E2] text-[#C8102E]"
        : "bg-[#FEF2F2] text-[#C8102E]";

  const trackClass =
    tone === "hit"
      ? "border border-emerald-200/60 bg-white/70"
      : tone === "fallback"
        ? "border border-blue-200/60 bg-white/70"
        : tone === "miss"
          ? "border border-red-200/60 bg-white/65"
          : "bg-[#F1F2F4]";

  return (
    <MatchCardFrame
      match={match}
      tone={tone}
      muted={lateEntryLocked}
      onOpenStats={onOpenStats}
      headerBadge={
        isDupla ? (
          <span
            className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${duplaBadgeClass}`}
          >
            DUPLA
          </span>
        ) : undefined
      }
    >
      {/* Selector: Late-entry locked bar, 1X2 Segmented Capsule (01-14), or Exact-Score Capsule (15) */}
      {lateEntryLocked ? (
        <div className="flex h-10 items-center justify-center rounded-full border border-neutral-200/80 bg-[#F4F5F7] px-3 text-xs font-bold text-neutral-500">
          {match.status === "POSTPONED" || match.status === "CANCELED"
            ? "Bloqueado • Sem palpite"
            : "Já começou • Sem palpite (0 pts)"}
        </div>
      ) : !match.isExactScore ? (
        <div className={`grid grid-cols-3 gap-1 rounded-full p-1 ${trackClass}`}>
          {(
            [
              { key: "1", label: "1", active: item.pick1 },
              { key: "X", label: "X", active: item.pickX },
              { key: "2", label: "2", active: item.pick2 },
            ] as const
          ).map((btn) => {
            let pillClass = isLocked
              ? "text-neutral-600"
              : "text-neutral-700 hover:bg-black/5";

            if (tone === "hit") {
              if (btn.active && btn.key === actualOutcome) {
                pillClass = "bg-[#16A34A] text-white shadow-sm";
              } else if (btn.active) {
                pillClass = "bg-emerald-900/10 text-neutral-600";
              } else {
                pillClass = "text-neutral-500";
              }
            } else if (tone === "miss") {
              if (btn.active) {
                pillClass = "bg-[#FEE2E2] text-[#C8102E]";
              } else {
                pillClass = "text-neutral-400";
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
      ) : tone !== "neutral" ? (
        <div
          className={`grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 rounded-full p-1.5 ${trackClass}`}
        >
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
          ).map((sideObj, index) => {
            const pillClass =
              tone === "hit"
                ? "bg-[#16A34A] text-white shadow-sm"
                : tone === "fallback"
                  ? "bg-[#2563EB] text-white shadow-sm"
                  : "bg-[#FEE2E2] text-[#C8102E]";

            const colonClass =
              tone === "hit"
                ? "text-emerald-700/60"
                : tone === "fallback"
                  ? "text-blue-700/60"
                  : "text-red-400";

            return (
              <div key={sideObj.side} className="contents">
                <div
                  aria-label={`Golos ${sideObj.label}: ${sideObj.value}`}
                  className={`flex h-9 items-center justify-center rounded-full text-base font-extrabold tabular-nums ${pillClass}`}
                >
                  {sideObj.value}
                </div>
                {index === 0 && (
                  <span
                    aria-hidden="true"
                    className={`px-0.5 text-xs font-extrabold ${colonClass}`}
                  >
                    :
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ) : (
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
            <div key={sideObj.side} className="contents">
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
      )}
    </MatchCardFrame>
  );
}
