import { z } from "zod";

const ESPN_BASE_URL =
  "https://site.api.espn.com/apis/site/v2/sports/soccer";
const ESPN_STANDINGS_BASE_URL =
  "https://site.api.espn.com/apis/v2/sports/soccer";
const ESPN_TIMEOUT_MS = 4000;
const ESPN_HEADERS = {
  Accept: "application/json",
  "User-Agent": "TotobolaDosAmigos/1.0",
} as const;

export type MatchStatus =
  | "SCHEDULED"
  | "IN_PROGRESS"
  | "FINISHED"
  | "POSTPONED"
  | "CANCELED";

const EspnStatusTypeSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  state: z.string().optional(),
  completed: z.boolean().optional(),
  description: z.string().optional(),
  detail: z.string().optional(),
  shortDetail: z.string().optional(),
});

const EspnTeamSchema = z.object({
  id: z.string().optional(),
  displayName: z.string().optional(),
  shortDisplayName: z.string().optional(),
  abbreviation: z.string().optional(),
  logo: z.string().optional(),
  logos: z.array(z.object({ href: z.string().optional() })).optional(),
});

const EspnCompetitorSchema = z.object({
  homeAway: z.enum(["home", "away"]),
  score: z.union([z.string(), z.number()]).nullable().optional(),
  winner: z.boolean().optional(),
  shootoutScore: z.union([z.string(), z.number()]).nullable().optional(),
  team: EspnTeamSchema,
});

const EspnDetailSchema = z.object({
  type: z
    .object({
      id: z.string().optional(),
      text: z.string().optional(),
    })
    .optional(),
  clock: z
    .object({
      value: z.number().optional(),
      displayValue: z.string().optional(),
    })
    .optional(),
  period: z
    .union([
      z.number(),
      z.object({
        number: z.number().optional(),
      }),
    ])
    .optional(),
  team: z
    .object({
      id: z.string().optional(),
    })
    .optional(),
  scoreValue: z.number().optional(),
  scoringPlay: z.boolean().optional(),
  ownGoal: z.boolean().optional(),
  shootout: z.boolean().optional(),
});

const EspnStatusSchema = z.object({
  clock: z.number().optional(),
  displayClock: z.string().optional(),
  period: z.number().optional(),
  type: EspnStatusTypeSchema,
});

export const EspnCompetitionSchema = z.object({
  id: z.string().optional(),
  date: z.string().optional(),
  status: EspnStatusSchema.optional(),
  competitors: z.array(EspnCompetitorSchema).min(2),
  details: z.array(EspnDetailSchema).optional(),
});

const EspnEventSchema = z.object({
  id: z.string(),
  date: z.string(),
  name: z.string().optional(),
  status: EspnStatusSchema.optional(),
  competitions: z.array(EspnCompetitionSchema).min(1),
});

export const EspnScoreboardSchema = z.object({
  leagues: z
    .array(
      z.object({
        name: z.string().optional(),
        slug: z.string().optional(),
      })
    )
    .optional(),
  day: z
    .object({
      date: z.string().optional(),
    })
    .optional(),
  events: z.array(EspnEventSchema).default([]),
});

export type EspnStatusType = z.infer<typeof EspnStatusTypeSchema>;
export type EspnStatus = z.infer<typeof EspnStatusSchema>;
export type EspnDetail = z.infer<typeof EspnDetailSchema>;
export type EspnCompetition = z.infer<typeof EspnCompetitionSchema>;
export type EspnEvent = z.infer<typeof EspnEventSchema>;

export interface UtcWindow {
  startUtc: Date;
  endUtc: Date;
}

export const EspnStandingsEntrySchema = z.object({
  team: EspnTeamSchema,
  stats: z
    .array(
      z.object({
        name: z.string(),
        value: z.number().optional(),
      })
    )
    .default([]),
});

export const EspnStandingsResponseSchema = z.object({
  children: z
    .array(
      z.object({
        standings: z
          .object({
            entries: z.array(EspnStandingsEntrySchema).default([]),
          })
          .optional(),
      })
    )
    .optional(),
  standings: z
    .object({
      entries: z.array(EspnStandingsEntrySchema).default([]),
    })
    .optional(),
});

export interface TeamStanding {
  teamId: string;
  teamName: string;
  rank: number;
  points: number;
  gamesPlayed: number;
  totalTeams: number;
}

export interface LeagueStandingsLookup {
  byTeamId: Record<string, TeamStanding>;
  byNormalizedName: Record<string, TeamStanding>;
}

export interface EspnStandingsFetchResult {
  ok: boolean;
  slug: string;
  httpStatus: number | null;
  latencyMs: number;
  lookup: LeagueStandingsLookup;
  entriesCount: number;
  error: string | null;
}

export interface NormalizedEspnMatch {
  espnEventId: string;
  leagueSlug: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUtc: Date;
  status: MatchStatus;
  homeScore90: number | null;
  awayScore90: number | null;
  wentToExtraTime: boolean;
  rawStatusName: string | null;
}

export interface EspnDayFetchResult {
  ok: boolean;
  slug: string;
  date: string;
  httpStatus: number | null;
  latencyMs: number;
  events: NormalizedEspnMatch[];
  error: string | null;
}

export interface EspnLeagueFetchResult {
  ok: boolean;
  slug: string;
  httpStatuses: number[];
  avgLatencyMs: number;
  events: NormalizedEspnMatch[];
  errors: string[];
}

export function formatEspnDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

export function enumerateUtcDates(startUtc: Date, endUtc: Date): string[] {
  const dates: string[] = [];
  const cursor = new Date(
    Date.UTC(
      startUtc.getUTCFullYear(),
      startUtc.getUTCMonth(),
      startUtc.getUTCDate()
    )
  );
  const last = new Date(
    Date.UTC(
      endUtc.getUTCFullYear(),
      endUtc.getUTCMonth(),
      endUtc.getUTCDate()
    )
  );

  while (cursor <= last) {
    dates.push(formatEspnDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

export function mapEspnStatus(statusType: EspnStatusType | undefined): MatchStatus {
  const name = statusType?.name ?? "";
  const state = statusType?.state ?? "";
  const completed = statusType?.completed === true;

  if (name === "STATUS_POSTPONED") {
    return "POSTPONED";
  }
  if (name === "STATUS_CANCELED" || name === "STATUS_ABANDONED") {
    return "CANCELED";
  }
  if (
    state === "post" ||
    completed ||
    name === "STATUS_FINAL" ||
    name === "STATUS_FULL_TIME" ||
    name === "STATUS_FINAL_AET" ||
    name === "STATUS_FINAL_PEN"
  ) {
    return "FINISHED";
  }
  if (state === "in") {
    return "IN_PROGRESS";
  }
  return "SCHEDULED";
}

function parseNumericScore(
  value: string | number | null | undefined
): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }
  return Math.trunc(parsed);
}

/**
 * Determines whether an ESPN match detail represents a goal scored within
 * 90 minutes + stoppage time (excludes extra time periods 3+ and penalty shootouts).
 */
export function isRegulationTimeGoal(detail: EspnDetail): boolean {
  if (detail.scoringPlay !== true || detail.shootout === true) {
    return false;
  }

  const periodNumber =
    typeof detail.period === "number" ? detail.period : detail.period?.number;
  if (typeof periodNumber === "number") {
    return periodNumber <= 2;
  }

  const displayValue = detail.clock?.displayValue?.trim();
  if (displayValue) {
    const match = /^(\d+)'(?:\s*\+\s*(\d+)')?/.exec(displayValue);
    if (match) {
      const baseMinute = Number(match[1]);
      return baseMinute <= 90;
    }
  }

  if (typeof detail.clock?.value === "number") {
    return detail.clock.value <= 5400;
  }

  return true;
}

export function extractRegulationScore90(
  competition: EspnCompetition,
  fallbackStatus?: EspnStatus
): {
  homeScore90: number | null;
  awayScore90: number | null;
  wentToExtraTime: boolean;
} {
  const effectiveStatus = competition.status ?? fallbackStatus;
  const statusType = effectiveStatus?.type;
  const status = mapEspnStatus(statusType);

  if (status !== "FINISHED" && status !== "IN_PROGRESS") {
    return {
      homeScore90: null,
      awayScore90: null,
      wentToExtraTime: false,
    };
  }

  const home = competition.competitors.find((c) => c.homeAway === "home");
  const away = competition.competitors.find((c) => c.homeAway === "away");
  if (!home || !away) {
    return {
      homeScore90: null,
      awayScore90: null,
      wentToExtraTime: false,
    };
  }

  const statusName = statusType?.name ?? "";
  const statusPeriod = effectiveStatus?.period;
  const wentToExtraTime =
    statusName === "STATUS_FINAL_AET" ||
    statusName === "STATUS_FINAL_PEN" ||
    statusName.includes("AET") ||
    statusName.includes("PEN") ||
    (typeof statusPeriod === "number" && statusPeriod > 2);

  if (!wentToExtraTime) {
    return {
      homeScore90: parseNumericScore(home.score),
      awayScore90: parseNumericScore(away.score),
      wentToExtraTime: false,
    };
  }

  // For AET or penalty shootouts, tally only regulation-time goals (excluding extra time & shootout).
  // Verified on ESPN payloads: even when ownGoal === true, detail.team.id is the benefiting team.
  const homeTeamId = home.team.id;
  const awayTeamId = away.team.id;

  if (Array.isArray(competition.details) && homeTeamId && awayTeamId) {
    let homeGoals90 = 0;
    let awayGoals90 = 0;

    for (const detail of competition.details) {
      if (!isRegulationTimeGoal(detail)) {
        continue;
      }

      const scoringTeamId = detail.team?.id;
      const goalValue = detail.scoreValue ?? 1;

      if (scoringTeamId === homeTeamId) {
        homeGoals90 += goalValue;
      } else if (scoringTeamId === awayTeamId) {
        awayGoals90 += goalValue;
      }
    }

    return {
      homeScore90: homeGoals90,
      awayScore90: awayGoals90,
      wentToExtraTime: true,
    };
  }

  // Fallback when details array is unavailable: parse reported competitor score.
  return {
    homeScore90: parseNumericScore(home.score),
    awayScore90: parseNumericScore(away.score),
    wentToExtraTime: true,
  };
}

function normalizeEspnEvent(
  slug: string,
  event: EspnEvent
): NormalizedEspnMatch | null {
  const competition = event.competitions[0];
  if (!competition) return null;

  const home = competition.competitors.find((c) => c.homeAway === "home");
  const away = competition.competitors.find((c) => c.homeAway === "away");
  if (!home || !away) return null;

  const statusType = competition.status?.type ?? event.status?.type;
  const status = mapEspnStatus(statusType);
  const { homeScore90, awayScore90, wentToExtraTime } =
    extractRegulationScore90(competition, event.status);

  const kickoffDate = new Date(event.date);
  if (Number.isNaN(kickoffDate.getTime())) {
    return null;
  }

  return {
    espnEventId: event.id,
    leagueSlug: slug,
    homeTeamId: home.team.id ?? null,
    awayTeamId: away.team.id ?? null,
    homeTeam:
      home.team.shortDisplayName ?? home.team.displayName ?? "Equipa Casa",
    awayTeam:
      away.team.shortDisplayName ?? away.team.displayName ?? "Equipa Fora",
    homeLogo: home.team.logo ?? home.team.logos?.[0]?.href ?? null,
    awayLogo: away.team.logo ?? away.team.logos?.[0]?.href ?? null,
    kickoffUtc: kickoffDate,
    status,
    homeScore90,
    awayScore90,
    wentToExtraTime,
    rawStatusName: statusType?.name ?? null,
  };
}

export async function fetchLeagueDay(
  slug: string,
  yyyymmdd: string
): Promise<EspnDayFetchResult> {
  const url = `${ESPN_BASE_URL}/${encodeURIComponent(slug)}/scoreboard?dates=${encodeURIComponent(yyyymmdd)}`;
  const startedAt = Date.now();

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: ESPN_HEADERS,
      signal: AbortSignal.timeout(ESPN_TIMEOUT_MS),
      cache: "no-store",
    });

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return {
        ok: false,
        slug,
        date: yyyymmdd,
        httpStatus: response.status,
        latencyMs,
        events: [],
        error: `HTTP ${response.status}${text ? `: ${text.slice(0, 160)}` : ""}`,
      };
    }

    const rawJson: unknown = await response.json();
    const parsed = EspnScoreboardSchema.safeParse(rawJson);

    if (!parsed.success) {
      return {
        ok: false,
        slug,
        date: yyyymmdd,
        httpStatus: response.status,
        latencyMs,
        events: [],
        error: `Estrutura JSON ESPN inválida: ${parsed.error.issues[0]?.message ?? "erro Zod"}`,
      };
    }

    const events = parsed.data.events
      .map((ev) => normalizeEspnEvent(slug, ev))
      .filter((ev): ev is NormalizedEspnMatch => ev !== null);

    return {
      ok: true,
      slug,
      date: yyyymmdd,
      httpStatus: response.status,
      latencyMs,
      events,
      error: null,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const message =
      err instanceof Error ? err.message : "Erro desconhecido ao contactar ESPN.";
    return {
      ok: false,
      slug,
      date: yyyymmdd,
      httpStatus: null,
      latencyMs,
      events: [],
      error: message,
    };
  }
}

export function filterMatchesByUtcWindow(
  matches: NormalizedEspnMatch[],
  window: UtcWindow
): NormalizedEspnMatch[] {
  const startMs = window.startUtc.getTime();
  const endMs = window.endUtc.getTime();
  return matches.filter((m) => {
    const t = m.kickoffUtc.getTime();
    return t >= startMs && t <= endMs;
  });
}

export async function fetchLeagueDateRange(
  slug: string,
  dates: string[],
  window?: UtcWindow
): Promise<EspnLeagueFetchResult> {
  if (dates.length === 0) {
    return {
      ok: true,
      slug,
      httpStatuses: [],
      avgLatencyMs: 0,
      events: [],
      errors: [],
    };
  }

  const settled = await Promise.allSettled(
    dates.map((day) => fetchLeagueDay(slug, day))
  );

  const byEventId = new Map<string, NormalizedEspnMatch>();
  const httpStatuses = new Set<number>();
  const errors: string[] = [];
  let totalLatency = 0;
  let dayCount = 0;
  let anySuccess = false;

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      const res = outcome.value;
      dayCount += 1;
      totalLatency += res.latencyMs;
      if (res.httpStatus !== null) {
        httpStatuses.add(res.httpStatus);
      }
      if (res.ok) {
        anySuccess = true;
        for (const ev of res.events) {
          byEventId.set(ev.espnEventId, ev);
        }
      } else if (res.error) {
        errors.push(`${res.date}: ${res.error}`);
      }
    } else {
      errors.push(
        outcome.reason instanceof Error
          ? outcome.reason.message
          : String(outcome.reason)
      );
    }
  }

  const sortedEvents = Array.from(byEventId.values()).sort(
    (a, b) => a.kickoffUtc.getTime() - b.kickoffUtc.getTime()
  );

  return {
    ok: anySuccess,
    slug,
    httpStatuses: Array.from(httpStatuses),
    avgLatencyMs: dayCount > 0 ? Math.round(totalLatency / dayCount) : 0,
    events: window ? filterMatchesByUtcWindow(sortedEvents, window) : sortedEvents,
    errors,
  };
}

export async function fetchLeaguesForDates(
  slugs: string[],
  dates: string[],
  window?: UtcWindow
): Promise<EspnLeagueFetchResult[]> {
  const settled = await Promise.allSettled(
    slugs.map((slug) => fetchLeagueDateRange(slug, dates, window))
  );

  return settled.map((outcome, index) => {
    if (outcome.status === "fulfilled") {
      return outcome.value;
    }
    return {
      ok: false,
      slug: slugs[index],
      httpStatuses: [],
      avgLatencyMs: 0,
      events: [],
      errors: [
        outcome.reason instanceof Error
          ? outcome.reason.message
          : String(outcome.reason),
      ],
    };
  });
}

export async function fetchLeaguesForUtcWindow(
  slugs: string[],
  window: UtcWindow
): Promise<EspnLeagueFetchResult[]> {
  const dates = enumerateUtcDates(window.startUtc, window.endUtc);
  return fetchLeaguesForDates(slugs, dates, window);
}

export function normalizeClubName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function emptyStandingsLookup(): LeagueStandingsLookup {
  return { byTeamId: {}, byNormalizedName: {} };
}

export async function fetchLeagueStandings(
  slug: string
): Promise<EspnStandingsFetchResult> {
  const url = `${ESPN_STANDINGS_BASE_URL}/${encodeURIComponent(slug)}/standings`;
  const startedAt = Date.now();

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: ESPN_HEADERS,
      signal: AbortSignal.timeout(ESPN_TIMEOUT_MS),
      cache: "no-store",
    });

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return {
        ok: false,
        slug,
        httpStatus: response.status,
        latencyMs,
        lookup: emptyStandingsLookup(),
        entriesCount: 0,
        error: `HTTP ${response.status}${text ? `: ${text.slice(0, 160)}` : ""}`,
      };
    }

    const rawJson: unknown = await response.json();
    const parsed = EspnStandingsResponseSchema.safeParse(rawJson);

    if (!parsed.success) {
      return {
        ok: false,
        slug,
        httpStatus: response.status,
        latencyMs,
        lookup: emptyStandingsLookup(),
        entriesCount: 0,
        error: `Estrutura JSON /standings inválida: ${parsed.error.issues[0]?.message ?? "erro Zod"}`,
      };
    }

    const rawEntries: Array<z.infer<typeof EspnStandingsEntrySchema>> = [];
    for (const child of parsed.data.children ?? []) {
      rawEntries.push(...(child.standings?.entries ?? []));
    }
    if (rawEntries.length === 0 && parsed.data.standings) {
      rawEntries.push(...parsed.data.standings.entries);
    }

    const totalTeams = rawEntries.length;
    const lookup = emptyStandingsLookup();

    for (let index = 0; index < rawEntries.length; index += 1) {
      const entry = rawEntries[index];
      const statsMap = new Map<string, number>();
      for (const s of entry.stats) {
        if (typeof s.value === "number" && Number.isFinite(s.value)) {
          statsMap.set(s.name, s.value);
        }
      }

      const rank = Math.trunc(statsMap.get("rank") ?? index + 1);
      const points = Math.trunc(statsMap.get("points") ?? 0);
      const gamesPlayed = Math.trunc(statsMap.get("gamesPlayed") ?? 0);
      const teamId = entry.team.id ?? "";
      const teamName =
        entry.team.shortDisplayName ?? entry.team.displayName ?? "";

      const standing: TeamStanding = {
        teamId,
        teamName,
        rank: rank >= 1 ? rank : index + 1,
        points,
        gamesPlayed,
        totalTeams,
      };

      if (teamId) {
        lookup.byTeamId[teamId] = standing;
      }
      const namesToIndex = [
        entry.team.shortDisplayName,
        entry.team.displayName,
        entry.team.abbreviation,
      ];
      for (const candidateName of namesToIndex) {
        if (!candidateName) continue;
        const norm = normalizeClubName(candidateName);
        if (norm) {
          lookup.byNormalizedName[norm] = standing;
        }
      }
    }

    return {
      ok: true,
      slug,
      httpStatus: response.status,
      latencyMs,
      lookup,
      entriesCount: totalTeams,
      error: null,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    return {
      ok: false,
      slug,
      httpStatus: null,
      latencyMs,
      lookup: emptyStandingsLookup(),
      entriesCount: 0,
      error:
        err instanceof Error
          ? err.message
          : "Erro desconhecido ao obter classificações ESPN.",
    };
  }
}

export async function fetchStandingsForLeagues(slugs: string[]): Promise<{
  standingsByLeague: Record<string, LeagueStandingsLookup>;
  results: EspnStandingsFetchResult[];
  totalLatencyMs: number;
}> {
  const startedAt = Date.now();
  const settled = await Promise.allSettled(
    slugs.map((slug) => fetchLeagueStandings(slug))
  );

  const standingsByLeague: Record<string, LeagueStandingsLookup> = {};
  const results: EspnStandingsFetchResult[] = [];

  for (let i = 0; i < settled.length; i += 1) {
    const outcome = settled[i];
    if (outcome.status === "fulfilled") {
      results.push(outcome.value);
      if (outcome.value.ok && outcome.value.entriesCount > 0) {
        standingsByLeague[outcome.value.slug] = outcome.value.lookup;
      }
    } else {
      results.push({
        ok: false,
        slug: slugs[i],
        httpStatus: null,
        latencyMs: 0,
        lookup: emptyStandingsLookup(),
        entriesCount: 0,
        error:
          outcome.reason instanceof Error
            ? outcome.reason.message
            : String(outcome.reason),
      });
    }
  }

  return {
    standingsByLeague,
    results,
    totalLatencyMs: Date.now() - startedAt,
  };
}

const EspnSummaryHeaderSchema = z.object({
  header: z
    .object({
      id: z.string().optional(),
      competitions: z.array(EspnCompetitionSchema).min(1),
    })
    .optional(),
});

/**
 * Converte o payload de `/summary?event={id}` para `NormalizedEspnMatch`
 * como fallback quando o jogo iniciado não aparece no `/scoreboard?dates=...`.
 */
export function parseEspnSummaryMatch(
  slug: string,
  eventId: string,
  rawJson: unknown
): NormalizedEspnMatch | null {
  const parsed = EspnSummaryHeaderSchema.safeParse(rawJson);
  if (!parsed.success || !parsed.data.header) {
    return null;
  }

  const comp = parsed.data.header.competitions[0];
  if (!comp) return null;

  const syntheticEvent: EspnEvent = {
    id: parsed.data.header.id ?? eventId,
    date: comp.date ?? new Date().toISOString(),
    status: comp.status,
    competitions: [comp],
  };

  return normalizeEspnEvent(slug, syntheticEvent);
}

export async function fetchEspnEventSummaryMatch(
  slug: string,
  eventId: string
): Promise<{
  ok: boolean;
  match: NormalizedEspnMatch | null;
  httpStatus: number | null;
  error: string | null;
}> {
  const url = `${ESPN_BASE_URL}/${encodeURIComponent(slug)}/summary?event=${encodeURIComponent(eventId)}`;

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: ESPN_HEADERS,
      signal: AbortSignal.timeout(ESPN_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        ok: false,
        match: null,
        httpStatus: response.status,
        error: `HTTP ${response.status}`,
      };
    }

    const rawJson: unknown = await response.json();
    const match = parseEspnSummaryMatch(slug, eventId, rawJson);
    if (!match) {
      return {
        ok: false,
        match: null,
        httpStatus: response.status,
        error: "Estrutura /summary inválida.",
      };
    }

    return {
      ok: true,
      match,
      httpStatus: response.status,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      match: null,
      httpStatus: null,
      error:
        err instanceof Error
          ? err.message
          : "Erro desconhecido ao consultar /summary ESPN.",
    };
  }
}
