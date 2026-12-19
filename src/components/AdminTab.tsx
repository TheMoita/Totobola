"use client";

import {
  AlertTriangle,
  CheckCircle2,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Wrench,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { CompetitionCategory } from "@/lib/leagues";
import type {
  AdminOverviewApiResponse,
  AdminRoundMatch,
  AdminRoundRow,
} from "@/lib/types";

interface AdminTabProps {
  onDataChanged: () => Promise<void>;
  registerRefresh?: (fn: () => Promise<void>) => () => void;
}

const MATCH_STATUS_OPTIONS = [
  { value: "SCHEDULED", label: "Agendado" },
  { value: "IN_PROGRESS", label: "Em Direto" },
  { value: "FINISHED", label: "Terminado (90')" },
  { value: "POSTPONED", label: "Adiado" },
  { value: "CANCELED", label: "Cancelado" },
] as const;

export function AdminTab({ onDataChanged, registerRefresh }: AdminTabProps) {
  const [data, setData] = useState<AdminOverviewApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  // Plan B inline editor state
  const [editingMatch, setEditingMatch] = useState<AdminRoundMatch | null>(null);
  const [editStatus, setEditStatus] =
    useState<AdminRoundMatch["status"]>("FINISHED");
  const [editHome, setEditHome] = useState("0");
  const [editAway, setEditAway] = useState("0");

  // Plan B pre-lock replacement state
  const [replacingMatch, setReplacingMatch] = useState<{
    match: AdminRoundMatch;
    round: AdminRoundRow;
  } | null>(null);
  const [repLeagueSlug, setRepLeagueSlug] = useState("por.1");
  const [repHomeTeam, setRepHomeTeam] = useState("");
  const [repAwayTeam, setRepAwayTeam] = useState("");
  const [repKickoffLocal, setRepKickoffLocal] = useState("");

  // Safe round regeneration confirmation modal
  const [mounted, setMounted] = useState(false);
  const [confirmRegenerateRound, setConfirmRegenerateRound] =
    useState<AdminRoundRow | null>(null);

  const loadOverview = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "Erro ao carregar painel Admin.");
      }
      setData(json);
    } catch (err) {
      if (!opts?.silent) {
        setFeedback({
          type: "error",
          text: err instanceof Error ? err.message : "Erro inesperado.",
        });
      }
    } finally {
      if (!opts?.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    void loadOverview({ silent: false });
  }, [loadOverview]);

  useEffect(() => {
    if (!registerRefresh) return;
    return registerRefresh(() => loadOverview({ silent: true }));
  }, [registerRefresh, loadOverview]);

  useEffect(() => {
    if (!confirmRegenerateRound) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && busyKey === null) {
        setConfirmRegenerateRound(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmRegenerateRound, busyKey]);

  async function handleConfirmRegenerate() {
    if (!confirmRegenerateRound) return;
    const targetRound = confirmRegenerateRound;
    setBusyKey(`regen-${targetRound.id}`);
    setFeedback(null);

    try {
      const res = await fetch(
        `/api/admin/rounds/${encodeURIComponent(targetRound.id)}/regenerate`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "Não foi possível regenerar a jornada.");
      }

      setFeedback({
        type: json.created ? "ok" : "error",
        text: json.created
          ? `Jornada regenerada (#${json.roundNumber} com ${json.totalMatches} jogos). Boletins anteriores apagados: ${json.deletedPredictionsCount}.`
          : `Jornada apagada, mas a nova geração devolveu: ${json.reason ?? "indisponível"}.`,
      });
      setConfirmRegenerateRound(null);
      await Promise.all([loadOverview(), onDataChanged()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Erro ao regenerar jornada.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleLateEntry(round: AdminRoundRow, open: boolean) {
    setBusyKey(`late-${round.id}`);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/rounds/${encodeURIComponent(round.id)}/late-entry`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ open }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          json.error ?? "Não foi possível alterar as apostas tardias."
        );
      }

      setFeedback({
        type: "ok",
        text: open
          ? `Apostas tardias abertas (${json.bettableMatchesCount} jogo(s) por começar).`
          : "Apostas tardias fechadas.",
      });
      await Promise.all([loadOverview({ silent: true }), onDataChanged()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Erro ao atualizar apostas tardias.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleGenerate(category: CompetitionCategory) {
    setBusyKey(`gen-${category}`);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/generate-round", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "Erro ao gerar jornada.");
      }
      setFeedback({
        type: json.created ? "ok" : "error",
        text: json.created
          ? `Jornada ${category} #${json.roundNumber} criada com ${json.totalMatches} jogos.`
          : `Não criada (${json.reason ?? "já existente"} — ${json.weekKey}).`,
      });
      await Promise.all([loadOverview(), onDataChanged()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Falha na geração.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSyncNow() {
    setBusyKey("sync-now");
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/sync-now", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "Falha ao sincronizar.");
      }
      setFeedback({
        type: "ok",
        text: json.skipped
          ? "Sem jogos pendentes elegíveis para atualizar."
          : `Consultados ${json.synced} jogos; atualizados ${json.updatedMatches}.`,
      });
      await Promise.all([loadOverview(), onDataChanged()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao sincronizar.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function toggleLeague(slug: string, currentEnabled: boolean) {
    setBusyKey(`league-${slug}`);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/leagues/${encodeURIComponent(slug)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isEnabled: !currentEnabled }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "Erro ao atualizar liga.");
      }
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao alterar liga.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  function startEditMatch(match: AdminRoundMatch) {
    setReplacingMatch(null);
    setEditingMatch(match);
    setEditStatus(match.status === "SCHEDULED" ? "FINISHED" : match.status);
    setEditHome(String(match.homeScore90 ?? 0));
    setEditAway(String(match.awayScore90 ?? 0));
  }

  async function saveManualOverride() {
    if (!editingMatch) return;
    setBusyKey(`override-${editingMatch.id}`);
    setFeedback(null);

    const parsedHome =
      editStatus === "POSTPONED" ||
      editStatus === "CANCELED" ||
      editStatus === "SCHEDULED"
        ? null
        : Number.parseInt(editHome, 10);
    const parsedAway =
      editStatus === "POSTPONED" ||
      editStatus === "CANCELED" ||
      editStatus === "SCHEDULED"
        ? null
        : Number.parseInt(editAway, 10);

    try {
      const res = await fetch(`/api/admin/matches/${editingMatch.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: editStatus,
          homeScore90: Number.isNaN(parsedHome as number) ? null : parsedHome,
          awayScore90: Number.isNaN(parsedAway as number) ? null : parsedAway,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "Falha ao gravar resultado manual.");
      }
      setFeedback({
        type: "ok",
        text: `Override guardado e pontos recalculados (${json.recalc.finishedCount}/${json.recalc.totalMatches} terminados).`,
      });
      setEditingMatch(null);
      await Promise.all([loadOverview(), onDataChanged()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao gravar override.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  function startReplaceMatch(match: AdminRoundMatch, round: AdminRoundRow) {
    setEditingMatch(null);
    setReplacingMatch({ match, round });
    setRepLeagueSlug(match.leagueSlug);
    setRepHomeTeam("");
    setRepAwayTeam("");
    const d = new Date(match.kickoffUtc);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
    setRepKickoffLocal(localIso);
  }

  async function saveReplaceMatch() {
    if (!replacingMatch) return;
    setBusyKey(`replace-${replacingMatch.match.id}`);
    setFeedback(null);
    try {
      const kickoffDate = new Date(repKickoffLocal);
      if (Number.isNaN(kickoffDate.getTime())) {
        throw new Error("Data/hora de pontapé de saída inválida.");
      }
      const res = await fetch(
        `/api/admin/matches/${replacingMatch.match.id}/replace`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            leagueSlug: repLeagueSlug,
            homeTeam: repHomeTeam,
            awayTeam: repAwayTeam,
            kickoffUtc: kickoffDate.toISOString(),
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "Erro ao substituir jogo.");
      }
      setFeedback({
        type: "ok",
        text: `Jogo #${replacingMatch.match.slotNumber} substituído e fecho recalculado.`,
      });
      setReplacingMatch(null);
      await Promise.all([loadOverview(), onDataChanged()]);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Falha ao substituir jogo.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center text-sm text-[#6B7280] shadow-xs">
        A carregar painel Admin...
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-4">
      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.type === "ok"
              ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
              : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Quick Actions */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-xs">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
          Controlo de Jornadas & Sync
        </h2>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => handleGenerate("DOMESTIC")}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#C8102E] px-3 text-xs font-bold text-white transition hover:bg-[#A30D24] disabled:opacity-60"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            {busyKey === "gen-DOMESTIC" ? "A gerar..." : "Gerar Ligas"}
          </button>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => handleGenerate("EUROPEAN")}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#C8102E] bg-white px-3 text-xs font-bold text-[#C8102E] transition hover:bg-[#FEF2F2] disabled:opacity-60"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            {busyKey === "gen-EUROPEAN" ? "A gerar..." : "Gerar Europeias"}
          </button>
        </div>

        <button
          type="button"
          disabled={busyKey !== null}
          onClick={handleSyncNow}
          className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-xs font-bold text-[#111827] transition hover:bg-[#F3F4F6] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${busyKey === "sync-now" ? "animate-spin" : ""}`}
          />
          {busyKey === "sync-now"
            ? "A sincronizar com a ESPN..."
            : "Forçar Sincronização ESPN"}
        </button>
      </section>

      {/* Plan B Manual Override & Replacement */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-xs">
        <div className="flex items-center gap-1.5">
          <Wrench className="h-3.5 w-3.5 text-[#C8102E]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
            Plano B Manual (Resultados & Substituições)
          </h2>
        </div>

        {editingMatch && (
          <div className="mt-3 rounded-xl border border-[#C8102E]/30 bg-[#FEF2F2]/60 p-3">
            <p className="text-xs font-extrabold text-[#111827]">
              #{editingMatch.slotNumber} {editingMatch.homeTeam} vs{" "}
              {editingMatch.awayTeam}
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2">
              <select
                value={editStatus}
                onChange={(e) =>
                  setEditStatus(e.target.value as AdminRoundMatch["status"])
                }
                className="h-10 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-base text-[#111827]"
              >
                {MATCH_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#6B7280]">
                    Golos Casa (90&apos;)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={99}
                    value={editHome}
                    onChange={(e) => setEditHome(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-base font-bold text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#6B7280]">
                    Golos Fora (90&apos;)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={99}
                    value={editAway}
                    onChange={(e) => setEditAway(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-base font-bold text-[#111827]"
                  />
                </div>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={saveManualOverride}
                disabled={busyKey !== null}
                className="h-9 flex-1 rounded-lg bg-[#C8102E] text-xs font-bold text-white"
              >
                Guardar e Recalcular
              </button>
              <button
                type="button"
                onClick={() => setEditingMatch(null)}
                className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-bold text-[#4B5563]"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {replacingMatch && (
          <div className="mt-3 rounded-xl border border-[#FDE68A] bg-[#FEF3C7]/50 p-3">
            <p className="text-xs font-extrabold text-[#111827]">
              Substituir #{replacingMatch.match.slotNumber} (antes do fecho)
            </p>
            <div className="mt-2 space-y-2">
              <select
                value={repLeagueSlug}
                onChange={(e) => setRepLeagueSlug(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-base text-[#111827]"
              >
                {(data?.leagues ?? []).map((l) => (
                  <option key={l.slug} value={l.slug}>
                    {l.name} ({l.slug})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Equipa Casa"
                value={repHomeTeam}
                onChange={(e) => setRepHomeTeam(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-base text-[#111827]"
              />
              <input
                type="text"
                placeholder="Equipa Fora"
                value={repAwayTeam}
                onChange={(e) => setRepAwayTeam(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-base text-[#111827]"
              />
              <input
                type="datetime-local"
                value={repKickoffLocal}
                onChange={(e) => setRepKickoffLocal(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-base text-[#111827]"
              />
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={saveReplaceMatch}
                disabled={busyKey !== null}
                className="h-9 flex-1 rounded-lg bg-[#C8102E] text-xs font-bold text-white"
              >
                Substituir Jogo
              </button>
              <button
                type="button"
                onClick={() => setReplacingMatch(null)}
                className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-bold text-[#4B5563]"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {(data?.rounds ?? []).length === 0 ? (
          <p className="mt-2 text-xs text-[#6B7280]">
            Nenhuma jornada criada ainda.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {(data?.rounds ?? []).slice(0, 3).map((round) => {
              const isOpen =
                round.status === "OPEN" &&
                Date.now() < new Date(round.lockTimeUtc).getTime();
              return (
                <div
                  key={round.id}
                  className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#111827]">
                    <div className="flex min-w-0 items-center gap-2">
                      <span>
                        {round.category === "DOMESTIC" ? "Ligas" : "Europeias"} J
                        {round.roundNumber}
                      </span>
                      <span className="text-[11px] font-semibold text-[#6B7280]">
                        • {round.status}
                      </span>
                    </div>
                    {isOpen && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => setConfirmRegenerateRound(round)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[10px] font-bold text-[#C8102E] transition hover:bg-[#FEE2E2] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Regenerar
                      </button>
                    )}
                  </div>

                  {round.status === "LOCKED" && (
                    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-[#E5E7EB] bg-white p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#6B7280]">
                              Apostas Tardias
                            </span>
                            {round.lateEntryActive && (
                              <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-extrabold text-[#B45309]">
                                Abertas
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] font-semibold text-[#111827]">
                            {round.bettableMatchesCount === 0
                              ? "Todos os jogos já começaram"
                              : round.bettableMatchesCount === 1
                                ? "1 jogo por começar"
                                : `${round.bettableMatchesCount} jogos por começar`}
                          </p>
                          <p className="truncate text-[10px] text-[#6B7280]">
                            {round.missingUsers.length > 0
                              ? `Em falta: ${round.missingUsers.join(", ")}`
                              : "Todos submeteram boletim"}
                          </p>
                        </div>

                        {round.lateEntryActive ? (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleToggleLateEntry(round, false)}
                            className="h-8 shrink-0 rounded-lg bg-[#C8102E] px-2.5 text-[11px] font-bold text-white transition hover:bg-[#A30D24] disabled:opacity-50"
                          >
                            {busyKey === `late-${round.id}`
                              ? "A fechar..."
                              : "Fechar Apostas"}
                          </button>
                        ) : round.bettableMatchesCount > 0 ? (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleToggleLateEntry(round, true)}
                            className="h-8 shrink-0 rounded-lg bg-[#15803D] px-2.5 text-[11px] font-bold text-white transition hover:bg-[#166534] disabled:opacity-50"
                          >
                            {busyKey === `late-${round.id}`
                              ? "A abrir..."
                              : "Abrir Apostas"}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}
                  <div className="mt-2 space-y-1.5">
                    {round.matches.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#111827]">
                            #{m.slotNumber} {m.homeTeam} vs {m.awayTeam}
                          </p>
                          <p className="tabular-nums text-[10px] text-[#6B7280]">
                            {m.status}
                            {m.homeScore90 !== null
                              ? ` • ${m.homeScore90}-${m.awayScore90}`
                              : ""}
                            {m.manualOverride ? " • Manual" : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => startEditMatch(m)}
                            className="rounded-md border border-[#E5E7EB] bg-[#F9FAFB] px-2 py-1 text-[10px] font-bold text-[#111827] hover:bg-[#F3F4F6]"
                          >
                            Resultado
                          </button>
                          {isOpen && (
                            <button
                              type="button"
                              onClick={() => startReplaceMatch(m, round)}
                              className="rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-2 py-1 text-[10px] font-bold text-[#92400E]"
                            >
                              Trocar
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ESPN Leagues Diagnostic */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-xs">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
          Diagnóstico API ESPN por Liga
        </h2>
        <div className="mt-2.5 divide-y divide-[#F3F4F6]">
          {(data?.leagues ?? []).map((league) => (
            <div
              key={league.slug}
              className="flex items-center justify-between gap-2 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-bold text-[#111827]">
                    {league.name}
                  </span>
                  <span className="rounded bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[10px] text-[#6B7280]">
                    {league.slug}
                  </span>
                </div>
                {league.lastError ? (
                  <p className="mt-0.5 line-clamp-2 text-[10px] text-[#B45309]">
                    {league.lastError}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[10px] text-[#6B7280]">
                    Estado: {league.lastSyncStatus ?? "aguarda sync"}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => toggleLeague(league.slug, league.isEnabled)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  league.isEnabled
                    ? "bg-[#DCFCE7] text-[#15803D]"
                    : "bg-[#F3F4F6] text-[#6B7280]"
                }`}
              >
                {league.isEnabled ? "Ativa" : "Desativada"}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Sync Logs */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-xs">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
          Histórico de Sync Logs
        </h2>
        <div className="mt-2.5 space-y-2">
          {(data?.syncLogs ?? []).length === 0 ? (
            <p className="text-xs text-[#6B7280]">Sem registos ainda.</p>
          ) : (
            (data?.syncLogs ?? []).map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-[#F3F4F6] bg-[#F9FAFB] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#111827]">
                    {log.status === "ok" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-[#B45309]" />
                    )}
                    {log.jobName}
                  </span>
                  <span className="tabular-nums text-[10px] text-[#6B7280]">
                    {new Intl.DateTimeFormat("pt-PT", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    }).format(new Date(log.createdAt))}
                  </span>
                </div>
                {log.details && (
                  <p className="mt-1 text-[11px] text-[#4B5563]">
                    {log.details}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {mounted &&
        confirmRegenerateRound &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar regeneração da jornada"
            onClick={() => {
              if (busyKey === null) setConfirmRegenerateRound(null);
            }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white text-[#111827] shadow-xl"
            >
              <div className="flex items-center justify-between bg-[#C8102E] px-4 py-3 text-white">
                <div className="flex items-center gap-2">
                  <RotateCcw className="h-4 w-4" />
                  <h3 className="text-sm font-extrabold">Regenerar Jornada</h3>
                </div>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => setConfirmRegenerateRound(null)}
                  aria-label="Fechar confirmação"
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 p-4">
                <p className="text-xs leading-relaxed text-[#374151]">
                  Vais apagar e gerar de novo a jornada{" "}
                  <strong>
                    {confirmRegenerateRound.category === "DOMESTIC"
                      ? "Ligas"
                      : "Europeias"}{" "}
                    #{confirmRegenerateRound.roundNumber}
                  </strong>{" "}
                  usando o algoritmo atual de relevância e classificações da
                  ESPN.
                </p>

                <div
                  className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                    confirmRegenerateRound.predictionsCount > 0
                      ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                      : "border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563]"
                  }`}
                >
                  {confirmRegenerateRound.predictionsCount > 0
                    ? `Atenção: já existem ${confirmRegenerateRound.predictionsCount} boletim(ns) submetido(s) nesta jornada que serão apagados permanentemente.`
                    : "Ainda não existem boletins submetidos nesta jornada."}
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => setConfirmRegenerateRound(null)}
                    className="h-10 flex-1 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-bold text-[#374151] hover:bg-[#F3F4F6] disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={handleConfirmRegenerate}
                    className="h-10 flex-1 rounded-xl bg-[#C8102E] text-xs font-extrabold text-white transition hover:bg-[#A30D24] disabled:opacity-60"
                  >
                    {busyKey?.startsWith("regen-")
                      ? "A regenerar..."
                      : "Confirmar"}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
