"use client";

import {
  AlertTriangle,
  ClipboardList,
  Columns3,
  LogOut,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { selectDefaultCategory } from "@/lib/default-category";
import { DEFAULT_SCORING_RULES } from "@/lib/domain/scoring";
import type { CompetitionCategory } from "@/lib/leagues";
import { shouldRefreshOnResume } from "@/lib/refresh-policy";
import type { ActiveRoundsApiResponse } from "@/lib/types";
import { AdminTab } from "./AdminTab";
import { AppUpdateBanner } from "./AppUpdateBanner";
import { ClassificacaoTab } from "./ClassificacaoTab";
import { CompararTab } from "./CompararTab";
import { JornadaTab } from "./JornadaTab";
import { PullToRefresh } from "./PullToRefresh";
import { PushNotificationsControl } from "./PushNotificationsControl";

type NavTab = "JORNADA" | "COMPARAR" | "CLASSIFICACAO" | "ADMIN";

interface AppShellProps {
  user: SessionUser;
}

export function AppShell({ user }: AppShellProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<NavTab>("JORNADA");
  const [category, setCategory] = useState<CompetitionCategory>("DOMESTIC");
  const [data, setData] = useState<ActiveRoundsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const hasInitializedCategoryRef = useRef(false);
  const hasManualSelectionRef = useRef(false);
  const customTabRefreshRef = useRef<(() => Promise<void>) | null>(null);
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const latestRoundsRef = useRef<{
    domestic: ActiveRoundsApiResponse["activeDomestic"];
    european: ActiveRoundsApiResponse["activeEuropean"];
  }>({ domestic: null, european: null });

  latestRoundsRef.current = {
    domestic: data?.activeDomestic ?? null,
    european: data?.activeEuropean ?? null,
  };

  const loadActiveRounds = useCallback(async () => {
    try {
      const res = await fetch("/api/rounds/active", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const json: ActiveRoundsApiResponse = await res.json();
      if (res.ok) {
        if (!hasInitializedCategoryRef.current && !hasManualSelectionRef.current) {
          const nowRef = json.serverNowUtc
            ? new Date(json.serverNowUtc)
            : new Date();
          setCategory(
            selectDefaultCategory(
              json.activeDomestic,
              json.activeEuropean,
              nowRef
            )
          );
          hasInitializedCategoryRef.current = true;
        } else if (!json.activeEuropean) {
          setCategory((prev) => (prev === "EUROPEAN" ? "DOMESTIC" : prev));
        }

        setData(json);
        setCooldownSeconds(json.manualSyncCooldownSeconds ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadActiveRounds();
  }, [loadActiveRounds]);

  const registerTabRefresh = useCallback((fn: () => Promise<void>) => {
    customTabRefreshRef.current = fn;
    return () => {
      if (customTabRefreshRef.current === fn) {
        customTabRefreshRef.current = null;
      }
    };
  }, []);

  const refreshActiveTab = useCallback(async () => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const promise = (async () => {
      if (activeTab === "JORNADA" || activeTab === "COMPARAR") {
        await loadActiveRounds();
      } else if (customTabRefreshRef.current) {
        await customTabRefreshRef.current();
      }
    })().finally(() => {
      inFlightRefreshRef.current = null;
    });

    inFlightRefreshRef.current = promise;
    return promise;
  }, [activeTab, loadActiveRounds]);

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
        return;
      }

      if (document.visibilityState === "visible") {
        const { domestic, european } = latestRoundsRef.current;
        const unlockedLockTimeUtcs = [domestic, european]
          .filter((r): r is NonNullable<typeof r> => Boolean(r && !r.isLocked))
          .map((r) => r.lockTimeUtc);

        const shouldRefresh = shouldRefreshOnResume({
          hiddenAtMs: hiddenAtRef.current,
          nowMs: Date.now(),
          unlockedLockTimeUtcs,
        });
        hiddenAtRef.current = null;

        if (shouldRefresh) {
          void refreshActiveTab();
        }
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshActiveTab]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  async function handleManualSync(): Promise<{ ok: boolean; message: string }> {
    try {
      const res = await fetch("/api/sync-results-manual", {
        method: "POST",
        cache: "no-store",
      });
      const json = await res.json();
      if (res.status === 429) {
        setCooldownSeconds(json.retryAfterSeconds ?? 60);
        return {
          ok: false,
          message: json.error ?? "Aguarda antes de atualizar novamente.",
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          message: json.error ?? "Erro ao atualizar resultados.",
        };
      }

      setCooldownSeconds(json.cooldownSeconds ?? 120);
      await loadActiveRounds();

      if (json.espnFailed) {
        return {
          ok: false,
          message: "Não foi possível contactar a ESPN neste momento.",
        };
      }

      const updatedCount = Number(json.updatedMatches ?? 0);
      return {
        ok: true,
        message: json.skipped
          ? "Ainda não há jogos iniciados para atualizar."
          : updatedCount === 0
            ? "Tudo atualizado."
            : updatedCount === 1
              ? "1 jogo atualizado."
              : `${updatedCount} jogos atualizados.`,
      };
    } catch {
      return { ok: false, message: "Falha de rede ao sincronizar." };
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const hasEuropean = Boolean(data?.activeEuropean);
  const currentRound =
    category === "EUROPEAN" && data?.activeEuropean
      ? data.activeEuropean
      : (data?.activeDomestic ?? null);

  useEffect(() => {
    if (
      activeTab === "COMPARAR" &&
      currentRound &&
      !currentRound.isLocked &&
      Date.now() >= new Date(currentRound.lockTimeUtc).getTime()
    ) {
      void loadActiveRounds();
    }
  }, [activeTab, currentRound, loadActiveRounds]);

  const showCompetitionTabs =
    hasEuropean && (activeTab === "JORNADA" || activeTab === "COMPARAR");

  const navItems: Array<{
    key: NavTab;
    label: string;
    icon: typeof ClipboardList;
  }> = [
    { key: "JORNADA", label: "Jornada", icon: ClipboardList },
    { key: "COMPARAR", label: "Comparar", icon: Columns3 },
    { key: "CLASSIFICACAO", label: "Classificação", icon: Trophy },
    ...(user.isAdmin
      ? [{ key: "ADMIN" as const, label: "Admin", icon: ShieldCheck }]
      : []),
  ];

  const activeNavIndex = Math.max(
    0,
    navItems.findIndex((item) => item.key === activeTab)
  );

  return (
    <div className="min-h-dvh bg-[#F3F4F6] text-[#111827]">
      {/* Compact Red Sportsbook Header */}
      <header className="sticky top-0 z-40 bg-[#C8102E] pt-[env(safe-area-inset-top,0px)] text-white shadow-sm">
        <div className="mx-auto flex h-13 max-w-md items-center justify-between px-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icons/icon-192.png"
              alt="Totobola"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-white/25"
            />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight">
                Totobola
              </h1>
              <p className="truncate text-[11px] text-white/80">
                {user.displayName}
                {user.isAdmin ? " • Admin" : ""}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <PushNotificationsControl />
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label="Terminar sessão"
              className="flex h-8 shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 text-[11px] font-bold text-white transition hover:bg-white/25 disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </div>

        {/* Clean White Competition Tabs below header when European round active */}
        {showCompetitionTabs && (
          <div className="border-b border-[#E5E7EB] bg-white text-[#111827]">
            <div className="mx-auto grid max-w-md grid-cols-2">
              {(
                [
                  { key: "DOMESTIC", label: "Ligas" },
                  { key: "EUROPEAN", label: "Europeias" },
                ] as const
              ).map((item) => {
                const active = category === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      hasManualSelectionRef.current = true;
                      hasInitializedCategoryRef.current = true;
                      setCategory(item.key);
                    }}
                    className={`relative h-10 text-xs font-extrabold transition ${
                      active ? "text-[#C8102E]" : "text-[#6B7280]"
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span className="absolute inset-x-6 bottom-0 h-0.5 rounded-t bg-[#C8102E]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="mx-auto w-full max-w-md px-3 pt-3 pb-[calc(6rem+env(safe-area-inset-bottom,0px))]">
        <PullToRefresh onRefresh={refreshActiveTab}>
          <AppUpdateBanner />

          {data?.espnAlert.hasError && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3 py-2.5 text-xs text-[#92400E]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
              <p className="min-w-0 font-semibold">{data.espnAlert.message}</p>
            </div>
          )}

          {loading && !data ? (
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center text-sm text-[#6B7280] shadow-xs">
              A carregar campeonato...
            </div>
          ) : activeTab === "JORNADA" ? (
            <JornadaTab
              round={currentRound}
              scoringRules={data?.scoringRules ?? DEFAULT_SCORING_RULES}
              manualCooldownSeconds={cooldownSeconds}
              onRefresh={loadActiveRounds}
              onManualSync={handleManualSync}
            />
          ) : activeTab === "COMPARAR" ? (
            <CompararTab
              round={currentRound}
              scoringRules={data?.scoringRules ?? DEFAULT_SCORING_RULES}
              onGoToJornada={() => setActiveTab("JORNADA")}
            />
          ) : activeTab === "CLASSIFICACAO" ? (
            <ClassificacaoTab registerRefresh={registerTabRefresh} />
          ) : (
            <AdminTab
              onDataChanged={loadActiveRounds}
              registerRefresh={registerTabRefresh}
            />
          )}
        </PullToRefresh>
      </main>

      {/* Smooth bottom scrim behind floating betslip bar & navigation capsule */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[calc(7rem+env(safe-area-inset-bottom,0px))] bg-gradient-to-t from-[#F3F4F6] via-[#F3F4F6]/85 to-transparent"
      />

      {/* Fixed Floating Capsule Navigation */}
      <nav
        aria-label="Navegação principal"
        className="fixed left-3 right-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto max-w-[420px] rounded-full border border-black/10 bg-white/95 p-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.12)] backdrop-blur-xl supports-[backdrop-filter:blur(1px)]:bg-white/85"
      >
        <div
          className="relative grid h-12 overflow-hidden rounded-full"
          style={{
            gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))`,
          }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-[#C8102E] shadow-xs transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            style={{
              width: `${100 / navItems.length}%`,
              transform: `translate3d(${activeNavIndex * 100}%, 0, 0)`,
            }}
          />
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveTab(item.key)}
                className={`relative z-10 flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 transition-[color,transform] duration-200 active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 ${
                  active
                    ? "text-white"
                    : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                <Icon
                  className="h-[18px] w-[18px] shrink-0"
                  strokeWidth={active ? 2.3 : 1.9}
                />
                <span className="text-[10px] font-medium whitespace-nowrap leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
