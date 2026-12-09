"use client";

import {
  Activity,
  AlertCircle,
  RefreshCw,
  Shield,
  Swords,
  Trophy,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  computeComparisonBarShares,
  getShortLeagueLabel,
  type MatchStatsResponse,
  type RecentMatchStat,
  type StatsScope,
  type TeamScopeStats,
} from "@/lib/match-stats";
import type { SerializedMatch } from "@/lib/services/privacy";
import { TeamLogo } from "./TeamLogo";

interface MatchStatsModalProps {
  match: SerializedMatch | null;
  onClose: () => void;
}

const CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;
const clientStatsCache = new Map<
  string,
  { expiresAt: number; data: MatchStatsResponse }
>();

function getClientCachedStats(matchId: string): MatchStatsResponse | null {
  const entry = clientStatsCache.get(matchId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    clientStatsCache.delete(matchId);
    return null;
  }
  return entry.data;
}

function formatCompactDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

function formatH2HDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  }).format(date);
}

function formatModalKickoff(iso: string): string {
  const date = new Date(iso);
  const weekday = new Intl.DateTimeFormat("pt-PT", { weekday: "short" })
    .format(date)
    .replace(/\./g, "")
    .toUpperCase();
  const dayMonth = new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "2-digit",
  }).format(date);
  const time = new Intl.DateTimeFormat("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${weekday} ${dayMonth} • ${time}`;
}

function getFormBadgeText(result: RecentMatchStat["result"]): string {
  if (result === "W") return "V";
  if (result === "D") return "E";
  return "D";
}

function getFormBadgeClass(result: RecentMatchStat["result"]): string {
  if (result === "W") return "bg-[#16A34A] text-white";
  if (result === "D") return "bg-neutral-400 text-white";
  return "bg-[#DC2626] text-white";
}

function formatNullableStat(
  val: number | null,
  decimals = 1,
  suffix = ""
): string {
  if (val === null || !Number.isFinite(val)) return "—";
  return `${val.toFixed(decimals)}${suffix}`;
}

function formatNullableInt(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "—";
  return String(Math.trunc(val));
}

function ComparisonStatRow({
  label,
  homeLabel,
  awayLabel,
  homeNumeric,
  awayNumeric,
  showBar = true,
  signed = false,
}: {
  label: string;
  homeLabel: string;
  awayLabel: string;
  homeNumeric?: number | null;
  awayNumeric?: number | null;
  showBar?: boolean;
  signed?: boolean;
}) {
  const { homePct, awayPct, isNeutral } = computeComparisonBarShares(
    homeNumeric,
    awayNumeric,
    { signed }
  );

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs">
        <span className="truncate font-bold tabular-nums text-neutral-900">
          {homeLabel}
        </span>
        <span className="whitespace-nowrap text-center text-[11px] font-semibold text-neutral-500">
          {label}
        </span>
        <span className="truncate text-right font-bold tabular-nums text-neutral-900">
          {awayLabel}
        </span>
      </div>
      {showBar && (
        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-neutral-200">
          {isNeutral ? (
            <>
              <div className="h-full w-1/2 bg-neutral-300" />
              <div className="h-full w-0.5 shrink-0 bg-white" />
              <div className="h-full w-1/2 bg-neutral-300" />
            </>
          ) : (
            <>
              {homePct > 0 && (
                <div
                  className="h-full bg-[#C8102E] transition-[width] duration-300"
                  style={{ width: `${homePct}%` }}
                />
              )}
              {homePct > 0 && awayPct > 0 && (
                <div className="h-full w-0.5 shrink-0 bg-white" />
              )}
              {awayPct > 0 && (
                <div
                  className="h-full bg-neutral-700 transition-[width] duration-300"
                  style={{ width: `${awayPct}%` }}
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

interface BoxscoreRowDef {
  key: string;
  label: string;
  homeLabel: string;
  awayLabel: string;
  homeNumeric: number | null;
  awayNumeric: number | null;
  hasAnyData: boolean;
}

function buildBoxscoreRows(
  home: TeamScopeStats,
  away: TeamScopeStats
): BoxscoreRowDef[] {
  const rows: BoxscoreRowDef[] = [];

  if (home.played > 0 || away.played > 0) {
    rows.push(
      {
        key: "goalsForPerGame",
        label: "Golos Marcados / jogo",
        homeLabel: home.goalsForPerGame.toFixed(2),
        awayLabel: away.goalsForPerGame.toFixed(2),
        homeNumeric: home.goalsForPerGame,
        awayNumeric: away.goalsForPerGame,
        hasAnyData: true,
      },
      {
        key: "goalsAgainstPerGame",
        label: "Golos Sofridos / jogo",
        homeLabel: home.goalsAgainstPerGame.toFixed(2),
        awayLabel: away.goalsAgainstPerGame.toFixed(2),
        homeNumeric: home.goalsAgainstPerGame,
        awayNumeric: away.goalsAgainstPerGame,
        hasAnyData: true,
      }
    );
  }

  const candidates: Array<{
    key: string;
    label: string;
    homeVal: number | null;
    awayVal: number | null;
    format: (v: number | null) => string;
  }> = [
    {
      key: "possession",
      label: "Posse de Bola",
      homeVal: home.avgPossessionPct,
      awayVal: away.avgPossessionPct,
      format: (v) => formatNullableStat(v, 1, "%"),
    },
    {
      key: "totalShots",
      label: "Remates / jogo",
      homeVal: home.avgTotalShots,
      awayVal: away.avgTotalShots,
      format: (v) => formatNullableStat(v, 1),
    },
    {
      key: "shotsOnTarget",
      label: "Remates à Baliza / jogo",
      homeVal: home.avgShotsOnTarget,
      awayVal: away.avgShotsOnTarget,
      format: (v) => formatNullableStat(v, 1),
    },
    {
      key: "shotPct",
      label: "Precisão de Remate",
      homeVal: home.avgShotPct,
      awayVal: away.avgShotPct,
      format: (v) => formatNullableStat(v, 1, "%"),
    },
    {
      key: "corners",
      label: "Cantos / jogo",
      homeVal: home.avgCorners,
      awayVal: away.avgCorners,
      format: (v) => formatNullableStat(v, 1),
    },
    {
      key: "passPct",
      label: "Precisão de Passe",
      homeVal: home.avgPassPct,
      awayVal: away.avgPassPct,
      format: (v) => formatNullableStat(v, 1, "%"),
    },
    {
      key: "offsides",
      label: "Foras de Jogo / jogo",
      homeVal: home.avgOffsides,
      awayVal: away.avgOffsides,
      format: (v) => formatNullableStat(v, 1),
    },
    {
      key: "saves",
      label: "Defesas / jogo",
      homeVal: home.avgSaves,
      awayVal: away.avgSaves,
      format: (v) => formatNullableStat(v, 1),
    },
    {
      key: "fouls",
      label: "Faltas / jogo",
      homeVal: home.avgFouls,
      awayVal: away.avgFouls,
      format: (v) => formatNullableStat(v, 1),
    },
    {
      key: "yellowCards",
      label: "Amarelos / jogo",
      homeVal: home.avgYellowCards,
      awayVal: away.avgYellowCards,
      format: (v) => formatNullableStat(v, 1),
    },
    {
      key: "redCards",
      label: "Vermelhos (total)",
      homeVal: home.totalRedCards,
      awayVal: away.totalRedCards,
      format: formatNullableInt,
    },
  ];

  rows.push(
    ...candidates
      .filter((c) => c.homeVal !== null || c.awayVal !== null)
      .map((c) => ({
        key: c.key,
        label: c.label,
        homeLabel: c.format(c.homeVal),
        awayLabel: c.format(c.awayVal),
        homeNumeric: c.homeVal,
        awayNumeric: c.awayVal,
        hasAnyData: true,
      }))
  );

  if (home.totalPenaltyShots !== null || away.totalPenaltyShots !== null) {
    rows.push({
      key: "penalties",
      label: "Penáltis (conv./bat.)",
      homeLabel:
        home.totalPenaltyShots !== null
          ? `${home.totalPenaltyGoals ?? 0}/${home.totalPenaltyShots}`
          : "—",
      awayLabel:
        away.totalPenaltyShots !== null
          ? `${away.totalPenaltyGoals ?? 0}/${away.totalPenaltyShots}`
          : "—",
      homeNumeric: home.totalPenaltyGoals,
      awayNumeric: away.totalPenaltyGoals,
      hasAnyData: true,
    });
  }

  return rows;
}

function StatsSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-label="A carregar estatísticas">
      <div className="rounded-2xl border border-neutral-100 bg-neutral-50 p-3.5">
        <div className="mx-auto mb-3 h-3 w-32 rounded bg-neutral-200" />
        <div className="flex items-center justify-between gap-4">
          <div className="flex gap-1.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-6 w-6 rounded-full bg-neutral-200" />
            ))}
          </div>
          <div className="flex gap-1.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-6 w-6 rounded-full bg-neutral-200" />
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-neutral-100 bg-neutral-50 p-3.5">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="space-y-1.5">
            <div className="flex justify-between">
              <div className="h-3 w-12 rounded bg-neutral-200" />
              <div className="h-3 w-24 rounded bg-neutral-200" />
              <div className="h-3 w-12 rounded bg-neutral-200" />
            </div>
            <div className="h-1.5 w-full rounded-full bg-neutral-200" />
          </div>
        ))}
      </div>

      <div className="h-28 rounded-2xl border border-neutral-100 bg-neutral-50" />
    </div>
  );
}

export function MatchStatsModal({ match, onClose }: MatchStatsModalProps) {
  const [mounted, setMounted] = useState(false);
  const [data, setData] = useState<MatchStatsResponse | null>(null);
  const [scope, setScope] = useState<StatsScope>("competition");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedForm, setSelectedForm] = useState<{
    side: "home" | "away";
    eventId: string;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!match) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [match]);

  useEffect(() => {
    if (!match) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [match, onClose]);

  const fetchStats = useCallback(
    async (targetMatch: SerializedMatch, forceRefresh = false) => {
      setError(null);
      setSelectedForm(null);

      if (!forceRefresh) {
        const cached = getClientCachedStats(targetMatch.id);
        if (cached) {
          setData(cached);
          setScope(cached.defaultScope);
          setLoading(false);
          return;
        }
      }

      setData(null);
      setLoading(true);
      try {
        const res = await fetch(`/api/matches/${targetMatch.id}/stats`);
        const json = await res.json();
        if (!res.ok) {
          throw new Error(
            json.error ?? "Não foi possível carregar as estatísticas."
          );
        }
        const parsed = json as MatchStatsResponse;
        clientStatsCache.set(targetMatch.id, {
          expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
          data: parsed,
        });
        setData(parsed);
        setScope(parsed.defaultScope);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Erro de rede ao carregar estatísticas."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!match) {
      setData(null);
      setError(null);
      setSelectedForm(null);
      return;
    }
    fetchStats(match);
  }, [match, fetchStats]);

  if (!mounted || !match) return null;

  const showScore =
    match.status === "IN_PROGRESS" || match.status === "FINISHED";
  const leagueShort =
    data?.leagueShortName ??
    getShortLeagueLabel(match.leagueSlug, match.leagueName);
  const scopeStats = data
    ? scope === "competition"
      ? data.competition
      : data.overall
    : null;
  const homeStats = scopeStats?.home ?? null;
  const awayStats = scopeStats?.away ?? null;

  const homeFormChronological = homeStats
    ? [...homeStats.lastFive].reverse()
    : [];
  const awayFormChronological = awayStats
    ? [...awayStats.lastFive].reverse()
    : [];

  const selectedFormMatch =
    selectedForm && scopeStats
      ? ((selectedForm.side === "home"
          ? scopeStats.home.lastFive
          : scopeStats.away.lastFive
        ).find((m) => m.eventId === selectedForm.eventId) ?? null)
      : null;

  const boxscoreRows =
    homeStats && awayStats ? buildBoxscoreRows(homeStats, awayStats) : [];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Estatísticas ${match.homeTeam} vs ${match.awayTeam}`}
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white text-[#111827] shadow-2xl sm:rounded-3xl"
      >
        {/* Fixed Top Header */}
        <div className="relative z-10 shrink-0 border-b border-neutral-100 bg-white px-4 pt-3.5 pb-3 shadow-[0_2px_8px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 rounded-md bg-[#C8102E] px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
                {String(match.slotNumber).padStart(2, "0")}
              </span>
              <span className="truncate text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                {match.leagueName}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span className="whitespace-nowrap rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tabular-nums text-neutral-600">
                {formatModalKickoff(match.kickoffUtc)}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar estatísticas"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 transition hover:bg-neutral-200 hover:text-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Side-by-Side Teams Summary */}
          <div className="my-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="flex min-w-0 flex-col items-center gap-1 text-center">
              <TeamLogo src={match.homeLogo} teamName={match.homeTeam} size="lg" />
              <span className="line-clamp-2 text-[13px] font-bold leading-tight text-neutral-900">
                {match.homeTeam}
              </span>
              {data?.competition.home.rank !== null &&
                data?.competition.home.rank !== undefined && (
                  <span className="tabular-nums text-[10px] font-semibold text-neutral-500">
                    {data.competition.home.rank}.º •{" "}
                    {data.competition.home.points ?? 0} pts
                  </span>
                )}
            </div>

            <div className="flex shrink-0 flex-col items-center justify-center">
              {showScore ? (
                <>
                  <span className="tabular-nums text-lg font-extrabold tracking-tight text-neutral-900">
                    {match.homeScore90 ?? 0} - {match.awayScore90 ?? 0}
                  </span>
                  <span
                    className={`mt-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                      match.status === "IN_PROGRESS"
                        ? "text-[#C8102E]"
                        : "text-neutral-500"
                    }`}
                  >
                    {match.status === "IN_PROGRESS" ? "AO VIVO" : "FINAL"}
                  </span>
                </>
              ) : (
                <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-bold text-neutral-500">
                  VS
                </span>
              )}
            </div>

            <div className="flex min-w-0 flex-col items-center gap-1 text-center">
              <TeamLogo src={match.awayLogo} teamName={match.awayTeam} size="lg" />
              <span className="line-clamp-2 text-[13px] font-bold leading-tight text-neutral-900">
                {match.awayTeam}
              </span>
              {data?.competition.away.rank !== null &&
                data?.competition.away.rank !== undefined && (
                  <span className="tabular-nums text-[10px] font-semibold text-neutral-500">
                    {data.competition.away.rank}.º •{" "}
                    {data.competition.away.points ?? 0} pts
                  </span>
                )}
            </div>
          </div>

          {/* Scope Toggle Capsule */}
          <div className="grid grid-cols-2 gap-1 rounded-full bg-[#F1F2F4] p-1">
            {(
              [
                { key: "competition", label: leagueShort },
                { key: "overall", label: "Época Geral" },
              ] as const
            ).map((opt) => {
              const active = scope === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setScope(opt.key);
                    setSelectedForm(null);
                  }}
                  className={`h-8 truncate rounded-full px-2 text-xs font-bold transition ${
                    active
                      ? "bg-[#C8102E] text-white shadow-xs"
                      : "text-neutral-600 hover:text-neutral-900"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {scope === "overall" && data?.autoFallbackToOverall && (
            <p className="mt-1.5 text-center text-[10px] font-medium text-neutral-500">
              Sem jogos concluídos em {leagueShort} — a mostrar Liga, Europa e Taças
            </p>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 pt-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          {loading ? (
            <StatsSkeleton />
          ) : error ? (
            <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-center">
              <AlertCircle className="mx-auto h-6 w-6 text-[#C8102E]" />
              <p className="mt-2 text-xs font-semibold text-[#991B1B]">
                {error}
              </p>
              <button
                type="button"
                onClick={() => fetchStats(match, true)}
                className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-[#C8102E] px-4 text-xs font-bold text-white transition hover:bg-[#A30D24]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Tentar novamente
              </button>
            </div>
          ) : data && homeStats && awayStats ? (
            <>
              {/* 1. Forma Recente (Últimos 5) */}
              <section className="rounded-2xl border border-neutral-200/80 bg-[#F9FAFB] p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                    Forma Recente (Últimos 5)
                  </h3>
                  <span className="shrink-0 text-[10px] font-medium text-neutral-400">
                    Antigo → Recente
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <p className="mb-1.5 truncate text-[11px] font-bold text-neutral-700">
                      {match.homeTeam}
                    </p>
                    {homeFormChronological.length === 0 ? (
                      <p className="text-[11px] text-neutral-400">Sem jogos</p>
                    ) : (
                      <div className="flex items-center gap-1">
                        {homeFormChronological.map((item, idx) => {
                          const isMostRecent =
                            idx === homeFormChronological.length - 1;
                          const isSelected =
                            selectedForm?.side === "home" &&
                            selectedForm.eventId === item.eventId;
                          return (
                            <button
                              key={item.eventId}
                              type="button"
                              onClick={() =>
                                setSelectedForm(
                                  isSelected
                                    ? null
                                    : { side: "home", eventId: item.eventId }
                                )
                              }
                              aria-label={`${match.homeTeam} vs ${item.opponentName} ${item.scoreLabel}`}
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold transition sm:h-7 sm:w-7 ${getFormBadgeClass(
                                item.result
                              )} ${
                                isSelected
                                  ? "ring-2 ring-neutral-900 ring-offset-1"
                                  : isMostRecent
                                    ? "ring-2 ring-neutral-900/20 ring-offset-1 hover:opacity-90"
                                    : "opacity-90 hover:opacity-100"
                              }`}
                            >
                              {getFormBadgeText(item.result)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 text-right">
                    <p className="mb-1.5 truncate text-[11px] font-bold text-neutral-700">
                      {match.awayTeam}
                    </p>
                    {awayFormChronological.length === 0 ? (
                      <p className="text-[11px] text-neutral-400">Sem jogos</p>
                    ) : (
                      <div className="flex items-center justify-end gap-1">
                        {awayFormChronological.map((item, idx) => {
                          const isMostRecent =
                            idx === awayFormChronological.length - 1;
                          const isSelected =
                            selectedForm?.side === "away" &&
                            selectedForm.eventId === item.eventId;
                          return (
                            <button
                              key={item.eventId}
                              type="button"
                              onClick={() =>
                                setSelectedForm(
                                  isSelected
                                    ? null
                                    : { side: "away", eventId: item.eventId }
                                )
                              }
                              aria-label={`${match.awayTeam} vs ${item.opponentName} ${item.scoreLabel}`}
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold transition sm:h-7 sm:w-7 ${getFormBadgeClass(
                                item.result
                              )} ${
                                isSelected
                                  ? "ring-2 ring-neutral-900 ring-offset-1"
                                  : isMostRecent
                                    ? "ring-2 ring-neutral-900/20 ring-offset-1 hover:opacity-90"
                                    : "opacity-90 hover:opacity-100"
                              }`}
                            >
                              {getFormBadgeText(item.result)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {selectedFormMatch && selectedForm && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-neutral-900">
                        {selectedForm.side === "home"
                          ? match.homeTeam
                          : match.awayTeam}{" "}
                        <span className="font-semibold text-neutral-500">
                          ({selectedFormMatch.isHome ? "Casa" : "Fora"} vs{" "}
                          {selectedFormMatch.opponentName})
                        </span>
                      </p>
                      <p className="truncate text-[10px] text-neutral-500">
                        {selectedFormMatch.competitionName} •{" "}
                        {formatCompactDate(selectedFormMatch.dateUtc)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-neutral-100 px-2 py-1 font-extrabold tabular-nums text-neutral-900">
                      {selectedFormMatch.scoreLabel}
                    </span>
                  </div>
                )}
              </section>

              {/* 2. Golos & Tendências */}
              <section className="rounded-2xl border border-neutral-200/80 bg-[#F9FAFB] p-3.5">
                <div className="mb-3 flex items-center gap-1.5">
                  <Trophy className="h-3.5 w-3.5 text-[#C8102E]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                    Golos & Tendências
                  </h3>
                </div>

                {homeStats.played === 0 && awayStats.played === 0 ? (
                  <p className="py-2 text-center text-xs text-neutral-500">
                    Ainda não existem jogos concluídos para comparar nesta vista.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {scope === "competition" &&
                      (homeStats.rank !== null || awayStats.rank !== null) && (
                        <ComparisonStatRow
                          label="Posição / Pontos"
                          homeLabel={
                            homeStats.rank !== null
                              ? `${homeStats.rank}.º (${homeStats.points ?? 0} pts)`
                              : "—"
                          }
                          awayLabel={
                            awayStats.rank !== null
                              ? `${awayStats.rank}.º (${awayStats.points ?? 0} pts)`
                              : "—"
                          }
                          homeNumeric={homeStats.points ?? 0}
                          awayNumeric={awayStats.points ?? 0}
                        />
                      )}

                    <ComparisonStatRow
                      label="V-E-D (% Vitórias)"
                      homeLabel={`${homeStats.wins}-${homeStats.draws}-${homeStats.losses} (${homeStats.winPct}%)`}
                      awayLabel={`${awayStats.wins}-${awayStats.draws}-${awayStats.losses} (${awayStats.winPct}%)`}
                      homeNumeric={homeStats.winPct}
                      awayNumeric={awayStats.winPct}
                    />

                    <ComparisonStatRow
                      label="Golos Marcados"
                      homeLabel={String(homeStats.goalsFor)}
                      awayLabel={String(awayStats.goalsFor)}
                      homeNumeric={homeStats.goalsFor}
                      awayNumeric={awayStats.goalsFor}
                    />

                    <ComparisonStatRow
                      label="Golos Sofridos"
                      homeLabel={String(homeStats.goalsAgainst)}
                      awayLabel={String(awayStats.goalsAgainst)}
                      homeNumeric={homeStats.goalsAgainst}
                      awayNumeric={awayStats.goalsAgainst}
                    />

                    <ComparisonStatRow
                      label="Diferença de Golos"
                      homeLabel={`${homeStats.goalDifference > 0 ? "+" : ""}${homeStats.goalDifference}`}
                      awayLabel={`${awayStats.goalDifference > 0 ? "+" : ""}${awayStats.goalDifference}`}
                      homeNumeric={homeStats.goalDifference}
                      awayNumeric={awayStats.goalDifference}
                      signed
                    />

                    <ComparisonStatRow
                      label="Jogos sem Sofrer"
                      homeLabel={`${homeStats.cleanSheets} (${homeStats.cleanSheetsPct}%)`}
                      awayLabel={`${awayStats.cleanSheets} (${awayStats.cleanSheetsPct}%)`}
                      homeNumeric={homeStats.cleanSheetsPct}
                      awayNumeric={awayStats.cleanSheetsPct}
                    />

                    <ComparisonStatRow
                      label="Ambas Marcam"
                      homeLabel={`${homeStats.bttsPct}%`}
                      awayLabel={`${awayStats.bttsPct}%`}
                      homeNumeric={homeStats.bttsPct}
                      awayNumeric={awayStats.bttsPct}
                    />

                    <ComparisonStatRow
                      label="+2.5 Golos"
                      homeLabel={`${homeStats.over25Pct}%`}
                      awayLabel={`${awayStats.over25Pct}%`}
                      homeNumeric={homeStats.over25Pct}
                      awayNumeric={awayStats.over25Pct}
                    />
                  </div>
                )}
              </section>

              {/* 3. Estatísticas de Jogo (Boxscore Médio) */}
              {boxscoreRows.length > 0 && (
                <section className="rounded-2xl border border-neutral-200/80 bg-[#F9FAFB] p-3.5">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Activity className="h-3.5 w-3.5 text-[#C8102E]" />
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                        Estatísticas de Jogo
                      </h3>
                    </div>
                    <span className="text-[10px] font-medium text-neutral-400">
                      Média / jogo
                    </span>
                  </div>

                  <div className="space-y-3">
                    {boxscoreRows.map((row) => (
                      <ComparisonStatRow
                        key={row.key}
                        label={row.label}
                        homeLabel={row.homeLabel}
                        awayLabel={row.awayLabel}
                        homeNumeric={row.homeNumeric}
                        awayNumeric={row.awayNumeric}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* 4. Casa vs. Fora */}
              <section className="rounded-2xl border border-neutral-200/80 bg-[#F9FAFB] p-3.5">
                <div className="mb-2.5 flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-[#C8102E]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                    Casa vs. Fora
                  </h3>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-neutral-200/70 bg-white p-2.5">
                    <p className="truncate text-[11px] font-extrabold text-[#C8102E]">
                      {match.homeTeam} • Casa
                    </p>
                    <p className="mt-1 text-xs font-bold tabular-nums text-neutral-900">
                      {homeStats.homeSplit.wins}-{homeStats.homeSplit.draws}-
                      {homeStats.homeSplit.losses}{" "}
                      <span className="font-medium text-neutral-500">
                        ({homeStats.homeSplit.played}j)
                      </span>
                    </p>
                    <p className="mt-1 text-[11px] tabular-nums text-neutral-600">
                      GM:{" "}
                      <strong className="text-neutral-900">
                        {homeStats.homeSplit.goalsForPerGame.toFixed(2)}
                      </strong>
                      /j • GS:{" "}
                      <strong className="text-neutral-900">
                        {homeStats.homeSplit.goalsAgainstPerGame.toFixed(2)}
                      </strong>
                      /j
                    </p>
                    {(homeStats.homeSplit.avgPossessionPct !== null ||
                      homeStats.homeSplit.avgTotalShots !== null) && (
                      <p className="mt-1 text-[10px] tabular-nums text-neutral-500">
                        {homeStats.homeSplit.avgPossessionPct !== null &&
                          `Posse ${homeStats.homeSplit.avgPossessionPct.toFixed(0)}%`}
                        {homeStats.homeSplit.avgPossessionPct !== null &&
                          homeStats.homeSplit.avgTotalShots !== null &&
                          " • "}
                        {homeStats.homeSplit.avgTotalShots !== null &&
                          `${homeStats.homeSplit.avgTotalShots.toFixed(1)} rem/j`}
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-neutral-200/70 bg-white p-2.5 text-right">
                    <p className="truncate text-[11px] font-extrabold text-neutral-700">
                      {match.awayTeam} • Fora
                    </p>
                    <p className="mt-1 text-xs font-bold tabular-nums text-neutral-900">
                      {awayStats.awaySplit.wins}-{awayStats.awaySplit.draws}-
                      {awayStats.awaySplit.losses}{" "}
                      <span className="font-medium text-neutral-500">
                        ({awayStats.awaySplit.played}j)
                      </span>
                    </p>
                    <p className="mt-1 text-[11px] tabular-nums text-neutral-600">
                      GM:{" "}
                      <strong className="text-neutral-900">
                        {awayStats.awaySplit.goalsForPerGame.toFixed(2)}
                      </strong>
                      /j • GS:{" "}
                      <strong className="text-neutral-900">
                        {awayStats.awaySplit.goalsAgainstPerGame.toFixed(2)}
                      </strong>
                      /j
                    </p>
                    {(awayStats.awaySplit.avgPossessionPct !== null ||
                      awayStats.awaySplit.avgTotalShots !== null) && (
                      <p className="mt-1 text-[10px] tabular-nums text-neutral-500">
                        {awayStats.awaySplit.avgPossessionPct !== null &&
                          `Posse ${awayStats.awaySplit.avgPossessionPct.toFixed(0)}%`}
                        {awayStats.awaySplit.avgPossessionPct !== null &&
                          awayStats.awaySplit.avgTotalShots !== null &&
                          " • "}
                        {awayStats.awaySplit.avgTotalShots !== null &&
                          `${awayStats.awaySplit.avgTotalShots.toFixed(1)} rem/j`}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* 5. Confronto Direto (H2H) */}
              <section className="rounded-2xl border border-neutral-200/80 bg-[#F9FAFB] p-3.5">
                <div className="mb-2.5 flex items-center gap-1.5">
                  <Swords className="h-3.5 w-3.5 text-[#C8102E]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                    Confronto Direto (H2H)
                  </h3>
                </div>

                {data.h2h.totalMatches === 0 ? (
                  <p className="py-1 text-center text-xs text-neutral-500">
                    Sem confrontos recentes registados.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="rounded-xl bg-[#FEF2F2] px-2 py-1.5">
                        <p className="tabular-nums text-sm font-extrabold text-[#C8102E]">
                          {data.h2h.homeTeamWins}
                        </p>
                        <p className="truncate text-[10px] font-semibold text-neutral-600">
                          {match.homeTeam}
                        </p>
                      </div>
                      <div className="rounded-xl bg-neutral-200/70 px-2 py-1.5">
                        <p className="tabular-nums text-sm font-extrabold text-neutral-800">
                          {data.h2h.draws}
                        </p>
                        <p className="text-[10px] font-semibold text-neutral-600">
                          Empates
                        </p>
                      </div>
                      <div className="rounded-xl bg-neutral-200/70 px-2 py-1.5">
                        <p className="tabular-nums text-sm font-extrabold text-neutral-900">
                          {data.h2h.awayTeamWins}
                        </p>
                        <p className="truncate text-[10px] font-semibold text-neutral-600">
                          {match.awayTeam}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {data.h2h.matches.map((h2hMatch) => (
                        <div
                          key={h2hMatch.eventId}
                          className="rounded-xl border border-neutral-200/70 bg-white px-3 py-2"
                        >
                          <p className="truncate text-[10px] font-medium text-neutral-400">
                            {formatH2HDate(h2hMatch.dateUtc)} •{" "}
                            {h2hMatch.competitionName}
                          </p>
                          <div className="mt-0.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs">
                            <span className="truncate font-semibold text-neutral-900">
                              {h2hMatch.homeTeamName}
                            </span>
                            <span className="tabular-nums rounded-md bg-neutral-100 px-2 py-0.5 font-extrabold text-neutral-900">
                              {h2hMatch.homeScore} - {h2hMatch.awayScore}
                            </span>
                            <span className="truncate text-right font-semibold text-neutral-900">
                              {h2hMatch.awayTeamName}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
