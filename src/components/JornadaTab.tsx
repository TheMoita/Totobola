"use client";

import { CheckCircle2, Clock, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { validatePredictionSlip, type PredictionItemInput } from "@/lib/domain/predictions";
import type { ScoringRulesConfig } from "@/lib/domain/scoring";
import {
  canUserSubmitLate,
  getBettableMatches,
  getEffectiveLateEntryMaxDuplas,
} from "@/lib/late-entry";
import type { SerializedMatch, SerializedRoundPayload } from "@/lib/services/privacy";
import { MatchCard } from "./MatchCard";
import { MatchStatsModal } from "./MatchStatsModal";

interface JornadaTabProps {
  round: SerializedRoundPayload | null;
  scoringRules: ScoringRulesConfig;
  manualCooldownSeconds: number;
  onRefresh: () => Promise<void>;
  onManualSync: () => Promise<{ ok: boolean; message: string }>;
}

function formatLocalKickoff(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("pt-PT", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatCountdown(targetIso: string, nowMs: number): string {
  const diffMs = new Date(targetIso).getTime() - nowMs;
  if (diffMs <= 0) return "Fechada";

  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m`;
  }
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function buildInitialItems(round: SerializedRoundPayload | null): Record<string, PredictionItemInput> {
  if (!round) return {};
  const existingMap = new Map(
    (round.myPrediction?.items ?? []).map((item) => [item.matchId, item])
  );
  const record: Record<string, PredictionItemInput> = {};

  for (const m of round.matches) {
    const existing = existingMap.get(m.id);
    if (existing) {
      record[m.id] = {
        matchId: m.id,
        pick1: existing.pick1,
        pickX: existing.pickX,
        pick2: existing.pick2,
        exactHome: existing.exactHome,
        exactAway: existing.exactAway,
      };
    } else {
      record[m.id] = {
        matchId: m.id,
        pick1: false,
        pickX: false,
        pick2: false,
        exactHome: m.isExactScore ? 0 : null,
        exactAway: m.isExactScore ? 0 : null,
      };
    }
  }
  return record;
}

export function JornadaTab({
  round,
  scoringRules,
  manualCooldownSeconds,
  onRefresh,
  onManualSync,
}: JornadaTabProps) {
  const [itemsByMatch, setItemsByMatch] = useState<
    Record<string, PredictionItemInput>
  >(() => buildInitialItems(round));
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [feedback, setFeedback] = useState<{
    type: "error" | "success" | "info";
    text: string;
  } | null>(null);
  const [confirmUnusedDuplas, setConfirmUnusedDuplas] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [statsMatch, setStatsMatch] = useState<SerializedMatch | null>(null);

  useEffect(() => {
    setItemsByMatch(buildInitialItems(round));
    setConfirmUnusedDuplas(false);
    setFeedback(null);
  }, [round?.id, round?.myPrediction?.updatedAt]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);

  const bettableMatches = useMemo(() => {
    if (!round) return [];
    return getBettableMatches(round.matches, nowDate);
  }, [round, nowDate]);

  const bettableIdSet = useMemo(
    () => new Set(bettableMatches.map((m) => m.id)),
    [bettableMatches]
  );

  const isLateEntryMode = useMemo(() => {
    if (!round) return false;
    return canUserSubmitLate(
      {
        status: round.status,
        lockTimeUtc: round.lockTimeUtc,
        lateEntryOpen: round.lateEntryOpen,
      },
      round.matches,
      Boolean(round.myPrediction),
      nowDate
    );
  }, [round, nowDate]);

  const activeMatches = useMemo(() => {
    if (!round) return [];
    return isLateEntryMode ? bettableMatches : round.matches;
  }, [round, isLateEntryMode, bettableMatches]);

  const activeMatchIdSet = useMemo(
    () => new Set(activeMatches.map((m) => m.id)),
    [activeMatches]
  );

  const effectiveMaxDuplas = useMemo(() => {
    if (!round) return 0;
    return isLateEntryMode
      ? getEffectiveLateEntryMaxDuplas(round.matches.length, bettableMatches)
      : round.maxDuplas;
  }, [round, isLateEntryMode, bettableMatches]);

  const orderedItems = useMemo(() => {
    return activeMatches.map(
      (m) =>
        itemsByMatch[m.id] ?? {
          matchId: m.id,
          pick1: false,
          pickX: false,
          pick2: false,
          exactHome: m.isExactScore ? 0 : null,
          exactAway: m.isExactScore ? 0 : null,
        }
    );
  }, [activeMatches, itemsByMatch]);

  const validation = useMemo(() => {
    if (!round) return null;
    return validatePredictionSlip(
      activeMatches.map((m) => ({
        matchId: m.id,
        slotNumber: m.slotNumber,
        isExactScore: m.isExactScore,
      })),
      orderedItems,
      { maxDuplasOverride: effectiveMaxDuplas }
    );
  }, [round, activeMatches, orderedItems, effectiveMaxDuplas]);

  const completedCount = useMemo(() => {
    let count = 0;
    for (const m of activeMatches) {
      const it = itemsByMatch[m.id];
      if (!it) continue;
      if (m.isExactScore) {
        if (it.exactHome !== null && it.exactAway !== null) count += 1;
      } else if (it.pick1 || it.pickX || it.pick2) {
        count += 1;
      }
    }
    return count;
  }, [activeMatches, itemsByMatch]);

  if (!round || !validation) {
    return (
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center shadow-xs">
        <p className="text-base font-bold text-[#111827]">
          Sem jornada ativa de momento
        </p>
        <p className="mt-1.5 text-sm text-[#6B7280]">
          Assim que a próxima jornada for sorteada automaticamente (ou pelo
          administrador), aparecerá aqui para preencheres o boletim.
        </p>
      </div>
    );
  }

  const isLocked =
    round.isLocked || nowMs >= new Date(round.lockTimeUtc).getTime();
  const canEditSlip = !isLocked || isLateEntryMode;

  function togglePick(match: SerializedMatch, option: "1" | "X" | "2") {
    if (
      !canEditSlip ||
      match.isExactScore ||
      (isLateEntryMode && !bettableIdSet.has(match.id))
    ) {
      return;
    }
    setFeedback(null);
    setConfirmUnusedDuplas(false);

    const current = itemsByMatch[match.id] ?? {
      matchId: match.id,
      pick1: false,
      pickX: false,
      pick2: false,
      exactHome: null,
      exactAway: null,
    };

    const next: PredictionItemInput = {
      ...current,
      pick1: option === "1" ? !current.pick1 : current.pick1,
      pickX: option === "X" ? !current.pickX : current.pickX,
      pick2: option === "2" ? !current.pick2 : current.pick2,
    };

    const nextCount =
      Number(next.pick1) + Number(next.pickX) + Number(next.pick2);
    const prevCount =
      Number(current.pick1) + Number(current.pickX) + Number(current.pick2);

    if (nextCount === 3) {
      setFeedback({
        type: "error",
        text: "Triplas não são permitidas — máximo de 2 opções (Dupla) por jogo.",
      });
      return;
    }

    // Enforce dupla limit interactively on selection
    if (prevCount < 2 && nextCount === 2) {
      const otherDuplas = Object.values(itemsByMatch).filter((it) => {
        if (it.matchId === match.id || !activeMatchIdSet.has(it.matchId)) {
          return false;
        }
        return Number(it.pick1) + Number(it.pickX) + Number(it.pick2) === 2;
      }).length;

      if (otherDuplas + 1 > effectiveMaxDuplas) {
        setFeedback({
          type: "error",
          text:
            effectiveMaxDuplas === 0
              ? "Esta seleção não permite Duplas."
              : `Já atingiste o limite de ${effectiveMaxDuplas} dupla(s) permitida(s).`,
        });
        return;
      }
    }

    setItemsByMatch((prev) => ({ ...prev, [match.id]: next }));
  }

  function updateExactScore(
    match: SerializedMatch,
    side: "home" | "away",
    value: number
  ) {
    if (!canEditSlip || (isLateEntryMode && !bettableIdSet.has(match.id))) {
      return;
    }
    setFeedback(null);
    const clamped = Math.max(0, Math.min(99, Math.trunc(value)));
    const current = itemsByMatch[match.id] ?? {
      matchId: match.id,
      pick1: false,
      pickX: false,
      pick2: false,
      exactHome: 0,
      exactAway: 0,
    };
    setItemsByMatch((prev) => ({
      ...prev,
      [match.id]: {
        ...current,
        exactHome: side === "home" ? clamped : (current.exactHome ?? 0),
        exactAway: side === "away" ? clamped : (current.exactAway ?? 0),
      },
    }));
  }

  async function submitSlip(forceUnusedDuplas = false) {
    if (!round || !validation) return;
    if (!validation.valid) {
      setFeedback({
        type: "error",
        text: validation.errors[0] ?? "Completa todos os jogos antes de guardar.",
      });
      return;
    }

    if (validation.warnings.length > 0 && !forceUnusedDuplas) {
      setConfirmUnusedDuplas(true);
      return;
    }

    setConfirmUnusedDuplas(false);
    setSaving(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/predictions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roundId: round.id,
          items: orderedItems,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        if (
          response.status === 409 &&
          Array.isArray(data.startedMatchIds) &&
          data.startedMatchIds.length > 0
        ) {
          const startedIds = new Set<string>(data.startedMatchIds);
          setItemsByMatch((prev) => {
            const next = { ...prev };
            for (const id of startedIds) {
              delete next[id];
            }
            return next;
          });
          await onRefresh();
        }
        setFeedback({
          type: "error",
          text: data.error ?? "Não foi possível guardar o boletim.",
        });
        return;
      }

      setFeedback({
        type: "success",
        text: "Boletim guardado com sucesso!",
      });
      await onRefresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Erro de rede ao guardar o boletim.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncClick() {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await onManualSync();
      setFeedback({
        type: res.ok ? "info" : "error",
        text: res.message,
      });
    } finally {
      setSyncing(false);
    }
  }

  const regularMatches = round.matches.filter((m) => !m.isExactScore);
  const exactMatches = round.matches.filter((m) => m.isExactScore);
  const hasSubmittedPrediction = Boolean(round.myPrediction);

  return (
    <div className={canEditSlip ? "space-y-3 pb-28" : "space-y-3 pb-4"}>
      {/* Round Summary Card */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-[#C8102E]">
                {round.category === "DOMESTIC" ? "Ligas" : "Europeias"} • J
                {round.roundNumber}
              </span>
              {round.myPrediction && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Submetido
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#6B7280]">
              Fecho: {formatLocalKickoff(round.lockTimeUtc)}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              <Clock className="h-3 w-3" />
              {isLocked ? "Estado" : "Fecha em"}
            </span>
            <p
              className={`tabular-nums text-sm font-extrabold ${
                isLocked ? "text-[#111827]" : "text-[#C8102E]"
              }`}
            >
              {isLocked
                ? round.status === "FINISHED"
                  ? "Terminada"
                  : "Apostas Fechadas"
                : formatCountdown(round.lockTimeUtc, nowMs)}
            </p>
          </div>
        </div>

        {/* Friends status strip */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#F3F4F6] pt-2.5">
          {round.participants.map((p) => (
            <span
              key={p.userId}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                p.submitted
                  ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
                  : "border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280]"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: p.avatarColor }}
              />
              {p.displayName}
              <span className="opacity-80">
                • {p.submitted ? "Submetido" : "Pendente"}
              </span>
              {isLocked && p.totalPoints !== null && (
                <span className="tabular-nums font-extrabold">
                  ({p.totalPoints} {p.totalPoints === 1 ? "pt" : "pts"})
                </span>
              )}
            </span>
          ))}
        </div>

        {round.hasAnyStartedMatch && round.status !== "FINISHED" && (
          <button
            type="button"
            onClick={handleSyncClick}
            disabled={syncing || manualCooldownSeconds > 0}
            className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-xs font-bold text-[#111827] transition hover:bg-[#F3F4F6] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing
              ? "A atualizar resultados..."
              : manualCooldownSeconds > 0
                ? `Atualizar Resultados (${manualCooldownSeconds}s)`
                : "Atualizar Resultados"}
          </button>
        )}
      </section>

      {isLateEntryMode && (
        <div className="rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-2.5 text-xs font-semibold text-[#92400E]">
          Apostas reabertas — preenche{" "}
          {bettableMatches.length === 1
            ? "o jogo por começar"
            : `os ${bettableMatches.length} jogos por começar`}
          .
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.type === "error"
              ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
              : feedback.type === "success"
                ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
                : "border-[#E5E7EB] bg-white text-[#111827]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Regular 1X2 Match Cards */}
      {regularMatches.map((match) => {
        const item = itemsByMatch[match.id] ?? {
          matchId: match.id,
          pick1: false,
          pickX: false,
          pick2: false,
          exactHome: null,
          exactAway: null,
        };
        const matchLateLocked = isLateEntryMode && !bettableIdSet.has(match.id);
        return (
          <MatchCard
            key={match.id}
            match={match}
            item={item}
            isLocked={isLateEntryMode ? matchLateLocked : isLocked}
            lateEntryLocked={matchLateLocked}
            hasSubmittedPrediction={hasSubmittedPrediction}
            scoringRules={scoringRules}
            onTogglePick={togglePick}
            onUpdateExactScore={updateExactScore}
            onOpenStats={setStatsMatch}
          />
        );
      })}

      {/* Highlighted Exact-Score Match Card */}
      {exactMatches.map((match) => {
        const item = itemsByMatch[match.id] ?? {
          matchId: match.id,
          pick1: false,
          pickX: false,
          pick2: false,
          exactHome: 0,
          exactAway: 0,
        };
        const matchLateLocked = isLateEntryMode && !bettableIdSet.has(match.id);
        return (
          <MatchCard
            key={match.id}
            match={match}
            item={item}
            isLocked={isLateEntryMode ? matchLateLocked : isLocked}
            lateEntryLocked={matchLateLocked}
            hasSubmittedPrediction={hasSubmittedPrediction}
            scoringRules={scoringRules}
            onTogglePick={togglePick}
            onUpdateExactScore={updateExactScore}
            onOpenStats={setStatsMatch}
          />
        );
      })}

      {/* Fixed Betano-style Betslip Bar above floating navigation capsule */}
      {canEditSlip && (
        <div className="fixed left-3 right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] z-[35] mx-auto max-w-[420px] rounded-2xl border border-black/10 bg-white/95 px-3 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.10)] backdrop-blur-md supports-[backdrop-filter:blur(1px)]:bg-white/90">
          <div className="w-full">
            {confirmUnusedDuplas && validation.warnings.length > 0 && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3 py-2 text-xs text-[#92400E]">
                <span className="min-w-0 font-medium">
                  {validation.warnings[0]} Queres guardar assim mesmo?
                </span>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmUnusedDuplas(false)}
                    className="rounded-lg border border-[#D97706]/30 bg-white px-2 py-1 font-bold text-[#92400E]"
                  >
                    Rever
                  </button>
                  <button
                    type="button"
                    onClick={() => submitSlip(true)}
                    className="rounded-lg bg-[#C8102E] px-2.5 py-1 font-bold text-white"
                  >
                    Confirmar
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="tabular-nums text-xs font-bold text-[#111827]">
                  Jogos: {completedCount}/{activeMatches.length}
                </span>
                <span
                  className={`tabular-nums rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    validation.stats.duplasUsed === effectiveMaxDuplas
                      ? "bg-[#DCFCE7] text-[#15803D]"
                      : "bg-[#FEF2F2] text-[#C8102E]"
                  }`}
                >
                  Duplas: {validation.stats.duplasUsed}/{effectiveMaxDuplas}
                </span>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={() => submitSlip(false)}
                className="h-10 shrink-0 rounded-xl bg-[#C8102E] px-4 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#A30D24] active:bg-[#A30D24] disabled:opacity-60"
              >
                {saving
                  ? "A guardar..."
                  : isLateEntryMode
                    ? "Submeter Boletim"
                    : round.myPrediction
                      ? "Atualizar Boletim"
                      : "Guardar Boletim"}
              </button>
            </div>
          </div>
        </div>
      )}

      <MatchStatsModal
        match={statsMatch}
        onClose={() => setStatsMatch(null)}
      />
    </div>
  );
}
