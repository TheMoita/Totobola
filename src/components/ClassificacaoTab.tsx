"use client";

import { ChevronRight, Trophy, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  DEFAULT_SCORING_RULES,
  type ScoringRulesConfig,
  type StandingsFilter,
} from "@/lib/domain/scoring";
import type { SerializedRoundPayload } from "@/lib/services/privacy";
import type { StandingsApiResponse } from "@/lib/types";
import { CompararTab } from "./CompararTab";

interface ClassificacaoTabProps {
  registerRefresh?: (fn: () => Promise<void>) => () => void;
}

export function ClassificacaoTab({ registerRefresh }: ClassificacaoTabProps) {
  const [data, setData] = useState<StandingsApiResponse | null>(null);
  const [filter, setFilter] = useState<StandingsFilter>("OVERALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mounted, setMounted] = useState(false);
  const [detailRound, setDetailRound] =
    useState<SerializedRoundPayload | null>(null);
  const [detailScoringRules, setDetailScoringRules] =
    useState<ScoringRulesConfig>(DEFAULT_SCORING_RULES);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!detailRound && !detailLoading) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDetailRound(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [detailRound, detailLoading]);

  const loadStandings = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetch("/api/standings", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "Erro ao carregar classificação.");
      }
      setData(json);
    } catch (err) {
      if (!opts?.silent) {
        setError(
          err instanceof Error ? err.message : "Erro ao carregar dados."
        );
      }
    } finally {
      if (!opts?.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadStandings({ silent: false });
  }, [loadStandings]);

  useEffect(() => {
    if (!registerRefresh) return;
    return registerRefresh(() => loadStandings({ silent: true }));
  }, [registerRefresh, loadStandings]);

  async function openRoundDetail(roundId: string) {
    setDetailLoading(true);
    try {
      const res = await fetch(
        `/api/rounds/active?roundId=${encodeURIComponent(roundId)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json.selectedRound) {
        setDetailRound(json.selectedRound);
        if (json.scoringRules) {
          setDetailScoringRules(json.scoringRules);
        }
      }
    } finally {
      setDetailLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center text-sm text-[#6B7280] shadow-xs">
        A calcular classificações...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-center text-sm font-medium text-[#991B1B]">
        {error ?? "Não foi possível carregar a classificação."}
      </div>
    );
  }

  const rows = data.standings[filter];
  const filteredHistory = data.history.filter(
    (h) => filter === "OVERALL" || h.category === filter
  );

  return (
    <div className="space-y-4 pb-4">
      {/* Segmented Red/White Filter */}
      <div className="grid grid-cols-3 rounded-xl border border-[#E5E7EB] bg-white p-1 shadow-xs">
        {(
          [
            { key: "OVERALL", label: "Geral" },
            { key: "DOMESTIC", label: "Ligas" },
            { key: "EUROPEAN", label: "Europeias" },
          ] as const
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`h-9 rounded-lg text-xs font-bold transition ${
                active
                  ? "bg-[#C8102E] text-white shadow-xs"
                  : "text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Standings Table */}
      <section className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-[#F3F4F6] px-4 py-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#C8102E]" />
            <h2 className="text-sm font-extrabold text-[#111827]">
              Classificação • {data.seasonName}
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-[#6B7280]">
            {filter === "DOMESTIC"
              ? "Ligas Nacionais"
              : filter === "EUROPEAN"
                ? "Comp. Europeias"
                : "Total Acumulado"}
          </span>
        </div>

        {rows.length === 0 ? (
          <p className="p-5 text-center text-sm text-[#6B7280]">
            Ainda não existem jogadores registados.
          </p>
        ) : (
          <div className="divide-y divide-[#F3F4F6]">
            <div className="grid grid-cols-[28px_1fr_48px_52px_48px] items-center bg-[#F9FAFB] px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
              <span>#</span>
              <span>Jogador</span>
              <span className="text-right">1X2</span>
              <span className="text-right">Exatos</span>
              <span className="text-right">Pts</span>
            </div>

            {rows.map((row) => {
              const isLeader = row.position === 1 && row.totalPoints > 0;
              return (
                <div
                  key={row.userId}
                  className={`grid grid-cols-[28px_1fr_48px_52px_48px] items-center px-3.5 py-3 ${
                    isLeader ? "bg-[#FEF2F2]/60" : "bg-white"
                  }`}
                >
                  <span
                    className={`tabular-nums text-xs font-extrabold ${
                      isLeader ? "text-[#C8102E]" : "text-[#6B7280]"
                    }`}
                  >
                    {row.position}º
                  </span>
                  <div className="flex min-w-0 items-center gap-2 pr-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: row.avatarColor }}
                    />
                    <span className="truncate text-sm font-bold text-[#111827]">
                      {row.displayName}
                    </span>
                  </div>
                  <span className="tabular-nums text-right text-xs font-semibold text-[#4B5563]">
                    {row.hits1x2}
                  </span>
                  <span className="tabular-nums text-right text-xs font-semibold text-[#4B5563]">
                    {row.exactHits}
                  </span>
                  <span
                    className={`tabular-nums text-right text-sm font-extrabold ${
                      isLeader ? "text-[#C8102E]" : "text-[#111827]"
                    }`}
                  >
                    {row.totalPoints}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Clickable Round History */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-xs">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
          Histórico de Jornadas
        </h3>

        {filteredHistory.length === 0 ? (
          <p className="mt-2 text-sm text-[#6B7280]">
            Sem jornadas registadas neste filtro.
          </p>
        ) : (
          <div className="mt-2.5 space-y-2">
            {filteredHistory.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => openRoundDetail(item.id)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2.5 text-left transition hover:bg-[#F3F4F6]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#C8102E]">
                      {item.category === "DOMESTIC" ? "Ligas" : "Europeias"} J
                      {item.roundNumber}
                    </span>
                    <span className="text-[11px] font-semibold text-[#6B7280]">
                      {item.status === "FINISHED"
                        ? "Terminada"
                        : item.isLocked
                          ? "Em curso"
                          : "Aberta"}
                    </span>
                  </div>
                  {item.isLocked && item.scores.length > 0 ? (
                    <p className="mt-1 truncate text-xs text-[#4B5563]">
                      {item.scores
                        .map(
                          (s) =>
                            `${s.displayName}: ${s.totalPoints} ${s.totalPoints === 1 ? "pt" : "pts"}`
                        )
                        .join(" • ")}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-[#6B7280]">
                      {item.finishedCount}/{item.totalMatches} jogos terminados
                    </p>
                  )}
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#9CA3AF]" />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Historical Round Detail Sheet */}
      {mounted &&
        (detailRound || detailLoading) &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex flex-col bg-[#F4F5F7]">
            <div className="flex items-center justify-between bg-[#C8102E] px-4 py-3 text-white safe-top">
              <h3 className="text-sm font-extrabold">
                {detailRound
                  ? `${detailRound.category === "DOMESTIC" ? "Ligas" : "Europeias"} • Jornada ${detailRound.roundNumber}`
                  : "A carregar jornada..."}
              </h3>
              <button
                type="button"
                onClick={() => setDetailRound(null)}
                aria-label="Fechar detalhe"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto px-3 py-3 safe-bottom">
              {detailLoading ? (
                <p className="p-6 text-center text-sm text-[#6B7280]">
                  A carregar jogos e pontuações...
                </p>
              ) : (
                <CompararTab
                  round={detailRound}
                  scoringRules={detailScoringRules}
                />
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
