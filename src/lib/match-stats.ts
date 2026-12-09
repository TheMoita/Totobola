import type { NewTeamMatchStatRow } from "@/db/schema";
import {
  CURRENT_ESPN_SEASON_YEAR,
  CURRENT_STATS_SEASON,
  STATS_COMPETITION_BY_SLUG,
  type StatsCompetitionType,
} from "./stats-competitions";

export type StatsScope = "competition" | "overall";
export type FormResult = "W" | "D" | "L";

export interface TeamStandingSnapshot {
  teamId: string;
  rank: number | null;
  points: number | null;
}

export interface TeamMatchStatRecord {
  espnEventId: string;
  leagueSlug: string;
  competitionType: string;
  season: string;
  matchDate: Date | string;
  teamId: string;
  teamName: string;
  opponentId: string;
  opponentName: string;
  isHome: boolean;
  goalsFor: number;
  goalsAgainst: number;
  result: string;
  possessionPct: number | null;
  totalShots: number | null;
  shotsOnTarget: number | null;
  blockedShots: number | null;
  shotPct: number | null;
  corners: number | null;
  offsides: number | null;
  fouls: number | null;
  yellowCards: number | null;
  redCards: number | null;
  saves: number | null;
  passPct: number | null;
  accuratePasses: number | null;
  totalPasses: number | null;
  totalTackles: number | null;
  effectiveTackles: number | null;
  penaltyGoals: number | null;
  penaltyShots: number | null;
}

export interface RecentMatchStat {
  eventId: string;
  dateUtc: string;
  competitionName: string;
  leagueSlug: string;
  isHome: boolean;
  opponentName: string;
  goalsFor: number;
  goalsAgainst: number;
  scoreLabel: string;
  result: FormResult;
}

export interface VenueSplitStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalsForPerGame: number;
  goalsAgainstPerGame: number;
  avgPossessionPct: number | null;
  avgTotalShots: number | null;
}

export interface TeamScopeStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  winPct: number;
  rank: number | null;
  points: number | null;
  goalsFor: number;
  goalsForPerGame: number;
  goalsAgainst: number;
  goalsAgainstPerGame: number;
  goalDifference: number;
  cleanSheets: number;
  cleanSheetsPct: number;
  scoredMatches: number;
  scoredMatchesPct: number;
  over25Count: number;
  over25Pct: number;
  bttsCount: number;
  bttsPct: number;
  boxscoreSampleCount: number;
  avgPossessionPct: number | null;
  avgTotalShots: number | null;
  avgShotsOnTarget: number | null;
  avgBlockedShots: number | null;
  avgShotPct: number | null;
  avgCorners: number | null;
  avgPassPct: number | null;
  avgOffsides: number | null;
  avgSaves: number | null;
  avgFouls: number | null;
  avgYellowCards: number | null;
  totalRedCards: number | null;
  totalPenaltyGoals: number | null;
  totalPenaltyShots: number | null;
  lastFive: RecentMatchStat[];
  homeSplit: VenueSplitStats;
  awaySplit: VenueSplitStats;
}

export interface H2HMatchItem {
  eventId: string;
  dateUtc: string;
  competitionName: string;
  homeTeamName: string;
  awayTeamName: string;
  homeScore: number;
  awayScore: number;
}

export interface H2HSummary {
  totalMatches: number;
  homeTeamWins: number;
  draws: number;
  awayTeamWins: number;
  matches: H2HMatchItem[];
}

export interface MatchStatsResponse {
  matchId: string;
  espnEventId: string;
  leagueSlug: string;
  leagueName: string;
  leagueShortName: string;
  homeTeam: string;
  awayTeam: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  defaultScope: StatsScope;
  autoFallbackToOverall: boolean;
  competition: {
    home: TeamScopeStats;
    away: TeamScopeStats;
  };
  overall: {
    home: TeamScopeStats;
    away: TeamScopeStats;
  };
  h2h: H2HSummary;
}

export function getShortLeagueLabel(
  leagueSlug: string,
  fallbackName: string
): string {
  return (
    STATS_COMPETITION_BY_SLUG.get(leagueSlug.toLowerCase())?.shortName ??
    fallbackName
  );
}

export function getCompetitionDisplayName(
  leagueSlug: string,
  fallbackName?: string
): string {
  return (
    STATS_COMPETITION_BY_SLUG.get(leagueSlug.toLowerCase())?.name ??
    fallbackName ??
    leagueSlug
  );
}

export function parseEspnScore(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? Math.trunc(raw) : null;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
  }

  if (raw && typeof raw === "object") {
    const obj = raw as { value?: unknown; displayValue?: unknown };
    const fromValue = parseEspnScore(obj.value);
    if (fromValue !== null) return fromValue;
    return parseEspnScore(obj.displayValue);
  }

  return null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function asArray(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function asString(val: unknown): string | null {
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof val === "number" && Number.isFinite(val)) {
    return String(val);
  }
  return null;
}

function asNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === "string") {
    const trimmed = val.replace(/%/g, "").trim();
    if (!trimmed || trimmed === "-") return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function roundPct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function computeResult(goalsFor: number, goalsAgainst: number): FormResult {
  if (goalsFor > goalsAgainst) return "W";
  if (goalsFor < goalsAgainst) return "L";
  return "D";
}

function avgNullable(
  values: Array<number | null | undefined>,
  decimals = 1
): number | null {
  const valid = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return roundTo(sum / valid.length, decimals);
}

function sumNullable(
  values: Array<number | null | undefined>
): number | null {
  const valid = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (valid.length === 0) return null;
  return valid.reduce((acc, v) => acc + v, 0);
}

export function extractSummaryMeta(rawSummary: unknown): {
  homeTeamId: string | null;
  awayTeamId: string | null;
  seasonYear: number | null;
  standingsByTeamId: Map<string, TeamStandingSnapshot>;
} {
  const root = asRecord(rawSummary);
  const header = asRecord(root?.header);
  const season = asRecord(header?.season);
  const seasonYear = asNumber(season?.year);

  const competitions = asArray(header?.competitions);
  const firstComp = asRecord(competitions[0]);
  const competitors = asArray(firstComp?.competitors);

  let homeTeamId: string | null = null;
  let awayTeamId: string | null = null;
  const standingsByTeamId = new Map<string, TeamStandingSnapshot>();

  for (const rawComp of competitors) {
    const comp = asRecord(rawComp);
    const side = asString(comp?.homeAway);
    const teamObj = asRecord(comp?.team);
    const teamId = asString(teamObj?.id) ?? asString(comp?.id);
    if (side === "home" && teamId) homeTeamId = teamId;
    if (side === "away" && teamId) awayTeamId = teamId;

    if (teamId) {
      for (const rawRec of asArray(comp?.record)) {
        const rec = asRecord(rawRec);
        if (asString(rec?.type) === "points") {
          const pts = asNumber(rec?.summary) ?? asNumber(rec?.displayValue);
          if (pts !== null) {
            standingsByTeamId.set(teamId, {
              teamId,
              rank: null,
              points: Math.trunc(pts),
            });
          }
        }
      }
    }
  }

  const standingsRoot = asRecord(root?.standings);
  for (const rawGroup of asArray(standingsRoot?.groups)) {
    const group = asRecord(rawGroup);
    const groupStandings = asRecord(group?.standings);
    for (const rawEntry of asArray(groupStandings?.entries)) {
      const entry = asRecord(rawEntry);
      const teamObj = asRecord(entry?.team);
      const teamId = asString(entry?.id) ?? asString(teamObj?.id);
      if (!teamId) continue;

      let rank: number | null = null;
      let points: number | null = null;
      for (const rawStat of asArray(entry?.stats)) {
        const stat = asRecord(rawStat);
        const statName = asString(stat?.name);
        const statVal =
          asNumber(stat?.value) ?? asNumber(stat?.displayValue);
        if (statName === "rank" && statVal !== null) {
          rank = Math.trunc(statVal);
        } else if (statName === "points" && statVal !== null) {
          points = Math.trunc(statVal);
        }
      }

      if (rank !== null || points !== null) {
        const prev = standingsByTeamId.get(teamId);
        standingsByTeamId.set(teamId, {
          teamId,
          rank: rank ?? prev?.rank ?? null,
          points: points ?? prev?.points ?? null,
        });
      }
    }
  }

  return { homeTeamId, awayTeamId, seasonYear, standingsByTeamId };
}

function readBoxscoreStat(
  statsArray: unknown[],
  candidateNames: string[]
): number | null {
  for (const rawStat of statsArray) {
    const stat = asRecord(rawStat);
    if (!stat) continue;
    const name = asString(stat.name);
    if (!name || !candidateNames.includes(name)) continue;

    const val = asNumber(stat.value);
    if (val !== null) return val;
    const dispVal = asNumber(stat.displayValue);
    if (dispVal !== null) return dispVal;
  }
  return null;
}

function readBoxscoreInt(
  statsArray: unknown[],
  candidateNames: string[]
): number | null {
  const num = readBoxscoreStat(statsArray, candidateNames);
  return num !== null ? Math.trunc(num) : null;
}

function readBoxscoreFloat(
  statsArray: unknown[],
  candidateNames: string[]
): number | null {
  const num = readBoxscoreStat(statsArray, candidateNames);
  return num !== null ? roundTo(num, 1) : null;
}

/**
 * Normalizes ESPN percentage metrics: ESPN returns `shotPct` / `passPct` as
 * 0..1 ratios (e.g. `0.4`, `0.9`), whereas some endpoints/columns use `0..100`.
 */
export function normalizeRatioPct(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  if (value > 0 && value <= 1) {
    return roundTo(value * 100, 1);
  }
  return roundTo(value, 1);
}

/**
 * Counts scored in-regulation/extra-time penalties per team ID from
 * `summary.keyEvents` (ignores penalty shootouts and missed/saved penalties).
 */
export function extractPenaltyGoalsFromKeyEvents(
  rawSummary: unknown
): Map<string, number> {
  const counts = new Map<string, number>();
  const root = asRecord(rawSummary);
  for (const rawEv of asArray(root?.keyEvents)) {
    const ev = asRecord(rawEv);
    if (!ev) continue;
    if (ev.scoringPlay !== true || ev.shootout === true) continue;

    const typeObj = asRecord(ev.type);
    const typeId = asString(typeObj?.id);
    const typeKey = (asString(typeObj?.type) ?? "").toLowerCase();
    const typeText = (asString(typeObj?.text) ?? "").toLowerCase();

    const isScoredPenalty =
      typeKey === "penalty---scored" ||
      typeId === "98" ||
      (typeText.includes("penalty") && typeText.includes("scored"));

    if (!isScoredPenalty) continue;

    const teamId = asString(asRecord(ev.team)?.id);
    if (!teamId) continue;
    counts.set(teamId, (counts.get(teamId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Extracts 2 normalized `team_match_stats` rows (one per team) from an ESPN `/summary`
 * response for a completed match. Leaves missing boxscore metrics strictly `null`
 * (never `0`) so cup rounds without boxscore stats do not dilute team averages.
 */
export function extractBoxscoreRowsFromSummary(
  rawSummary: unknown,
  meta: {
    espnEventId: string;
    leagueSlug: string;
    competitionType: StatsCompetitionType;
    season?: string;
    expectedSeasonYear?: number;
  }
): NewTeamMatchStatRow[] | null {
  const root = asRecord(rawSummary);
  const header = asRecord(root?.header);
  const seasonObj = asRecord(header?.season);
  const eventSeasonYear = asNumber(seasonObj?.year);
  const targetYear = meta.expectedSeasonYear ?? CURRENT_ESPN_SEASON_YEAR;
  if (eventSeasonYear !== null && eventSeasonYear !== targetYear) {
    return null;
  }

  const firstComp = asRecord(asArray(header?.competitions)[0]);
  if (!firstComp) return null;

  const statusType = asRecord(asRecord(firstComp.status)?.type);
  const statusName = asString(statusType?.name) ?? "";
  const statusState = asString(statusType?.state) ?? "";
  const completed = statusType?.completed === true;

  if (
    statusName === "STATUS_POSTPONED" ||
    statusName === "STATUS_CANCELED" ||
    statusName === "STATUS_ABANDONED"
  ) {
    return null;
  }
  if (!completed && statusState !== "post") {
    return null;
  }

  const dateStr = asString(firstComp.date);
  if (!dateStr) return null;
  const matchDate = new Date(dateStr);
  if (Number.isNaN(matchDate.getTime())) return null;

  const competitors = asArray(firstComp.competitors)
    .map(asRecord)
    .filter((c): c is Record<string, unknown> => c !== null);

  const homeComp = competitors.find((c) => asString(c.homeAway) === "home");
  const awayComp = competitors.find((c) => asString(c.homeAway) === "away");
  if (!homeComp || !awayComp) return null;

  const homeTeamObj = asRecord(homeComp.team);
  const awayTeamObj = asRecord(awayComp.team);
  const homeTeamId = asString(homeTeamObj?.id) ?? asString(homeComp.id);
  const awayTeamId = asString(awayTeamObj?.id) ?? asString(awayComp.id);
  if (!homeTeamId || !awayTeamId) return null;

  const homeTeamName =
    asString(homeTeamObj?.shortDisplayName) ??
    asString(homeTeamObj?.displayName) ??
    "Casa";
  const awayTeamName =
    asString(awayTeamObj?.shortDisplayName) ??
    asString(awayTeamObj?.displayName) ??
    "Fora";

  const homeScore = parseEspnScore(homeComp.score);
  const awayScore = parseEspnScore(awayComp.score);
  if (homeScore === null || awayScore === null) return null;

  const boxscoreTeams = asArray(asRecord(root?.boxscore)?.teams)
    .map(asRecord)
    .filter((t): t is Record<string, unknown> => t !== null);

  const findBoxscoreStats = (teamId: string): unknown[] => {
    const matched = boxscoreTeams.find((bt) => {
      const t = asRecord(bt.team);
      return asString(t?.id) === teamId;
    });
    return asArray(matched?.statistics);
  };

  const penaltyGoalsByTeam = extractPenaltyGoalsFromKeyEvents(rawSummary);

  const buildRow = (params: {
    teamId: string;
    teamName: string;
    opponentId: string;
    opponentName: string;
    isHome: boolean;
    goalsFor: number;
    goalsAgainst: number;
  }): NewTeamMatchStatRow => {
    const statsArr = findBoxscoreStats(params.teamId);
    const hasStats = statsArr.length > 0;

    const totalShots = hasStats
      ? readBoxscoreInt(statsArr, ["totalShots", "shotsTotal"])
      : null;
    const shotsOnTarget = hasStats
      ? readBoxscoreInt(statsArr, ["shotsOnTarget"])
      : null;
    const rawShotPct = hasStats
      ? readBoxscoreFloat(statsArr, ["shotPct"])
      : null;
    const shotPct =
      totalShots !== null && totalShots > 0 && shotsOnTarget !== null
        ? roundTo((shotsOnTarget / totalShots) * 100, 1)
        : normalizeRatioPct(rawShotPct);

    const accuratePasses = hasStats
      ? readBoxscoreInt(statsArr, ["accuratePasses"])
      : null;
    const totalPasses = hasStats
      ? readBoxscoreInt(statsArr, ["totalPasses"])
      : null;
    const rawPassPct = hasStats
      ? readBoxscoreFloat(statsArr, ["passPct", "passingPct"])
      : null;
    const passPct =
      totalPasses !== null && totalPasses > 0 && accuratePasses !== null
        ? roundTo((accuratePasses / totalPasses) * 100, 1)
        : normalizeRatioPct(rawPassPct);

    const boxscorePenaltyGoals = hasStats
      ? readBoxscoreInt(statsArr, ["penaltyKickGoals"])
      : null;
    const keyEventPenaltyGoals = penaltyGoalsByTeam.get(params.teamId) ?? 0;
    const penaltyGoals = hasStats
      ? Math.max(boxscorePenaltyGoals ?? 0, keyEventPenaltyGoals)
      : null;
    const rawPenaltyShots = hasStats
      ? readBoxscoreInt(statsArr, ["penaltyKickShots"])
      : null;
    const penaltyShots =
      hasStats && rawPenaltyShots !== null && penaltyGoals !== null
        ? Math.max(rawPenaltyShots, penaltyGoals)
        : rawPenaltyShots;

    return {
      espnEventId: meta.espnEventId,
      leagueSlug: meta.leagueSlug.toLowerCase(),
      competitionType: meta.competitionType,
      season: meta.season ?? CURRENT_STATS_SEASON,
      matchDate,
      teamId: params.teamId,
      teamName: params.teamName,
      opponentId: params.opponentId,
      opponentName: params.opponentName,
      isHome: params.isHome,
      goalsFor: params.goalsFor,
      goalsAgainst: params.goalsAgainst,
      result: computeResult(params.goalsFor, params.goalsAgainst),
      possessionPct: hasStats
        ? readBoxscoreFloat(statsArr, ["possessionPct", "possession"])
        : null,
      totalShots,
      shotsOnTarget,
      blockedShots: hasStats
        ? readBoxscoreInt(statsArr, ["blockedShots"])
        : null,
      shotPct,
      corners: hasStats
        ? readBoxscoreInt(statsArr, ["wonCorners", "cornerKicks", "corners"])
        : null,
      offsides: hasStats ? readBoxscoreInt(statsArr, ["offsides"]) : null,
      fouls: hasStats
        ? readBoxscoreInt(statsArr, ["foulsCommitted", "fouls"])
        : null,
      yellowCards: hasStats
        ? readBoxscoreInt(statsArr, ["yellowCards"])
        : null,
      redCards: hasStats ? readBoxscoreInt(statsArr, ["redCards"]) : null,
      saves: hasStats
        ? readBoxscoreInt(statsArr, ["saves", "goalkeeperSaves"])
        : null,
      passPct,
      accuratePasses,
      totalPasses,
      totalTackles: hasStats
        ? readBoxscoreInt(statsArr, ["totalTackles"])
        : null,
      effectiveTackles: hasStats
        ? readBoxscoreInt(statsArr, ["effectiveTackles"])
        : null,
      penaltyGoals,
      penaltyShots,
    };
  };

  return [
    buildRow({
      teamId: homeTeamId,
      teamName: homeTeamName,
      opponentId: awayTeamId,
      opponentName: awayTeamName,
      isHome: true,
      goalsFor: homeScore,
      goalsAgainst: awayScore,
    }),
    buildRow({
      teamId: awayTeamId,
      teamName: awayTeamName,
      opponentId: homeTeamId,
      opponentName: homeTeamName,
      isHome: false,
      goalsFor: awayScore,
      goalsAgainst: homeScore,
    }),
  ];
}

export function extractHeadToHead(
  rawSummary: unknown,
  homeTeamId: string | null,
  awayTeamId: string | null,
  currentEventId: string,
  homeTeamNameFallback?: string,
  awayTeamNameFallback?: string
): H2HSummary {
  const root = asRecord(rawSummary);
  const seasonSeries = asArray(root?.seasonseries).map(asRecord);
  const headToHeadGames = asArray(root?.headToHeadGames).map(asRecord);

  const candidates = [
    ...seasonSeries.filter(
      (s): s is Record<string, unknown> =>
        s !== null && asString(s.type) === "head-to-head"
    ),
    ...seasonSeries.filter(
      (s): s is Record<string, unknown> =>
        s !== null && asString(s.type) !== "head-to-head"
    ),
    ...headToHeadGames.filter((s): s is Record<string, unknown> => s !== null),
  ];

  const byEventId = new Map<
    string,
    H2HMatchItem & { winnerSide: "home" | "draw" | "away" }
  >();

  for (const series of candidates) {
    for (const rawEv of asArray(series.events)) {
      const ev = asRecord(rawEv);
      if (!ev) continue;

      const eventId = asString(ev.id);
      if (!eventId || eventId === currentEventId) continue;
      if (byEventId.has(eventId)) continue;

      const dateUtc = asString(ev.date) ?? asString(ev.gameDate);
      if (!dateUtc) continue;

      const statusType = asRecord(ev.statusType);
      const statusStr = asString(ev.status);
      if (
        statusType &&
        statusType.completed === false &&
        statusStr !== "post"
      ) {
        continue;
      }

      const competitionName =
        asString(ev.competitionName) ??
        asString(ev.leagueName) ??
        "Confronto";

      const comps = asArray(ev.competitors)
        .map(asRecord)
        .filter((c): c is Record<string, unknown> => c !== null);

      if (comps.length < 2) continue;

      const evHome = comps.find((c) => asString(c.homeAway) === "home") ?? comps[0];
      const evAway = comps.find((c) => asString(c.homeAway) === "away") ?? comps[1];

      const evHomeTeam = asRecord(evHome.team);
      const evAwayTeam = asRecord(evAway.team);

      const evHomeId = asString(evHomeTeam?.id) ?? asString(evHome.id);
      const evAwayId = asString(evAwayTeam?.id) ?? asString(evAway.id);
      const evHomeName =
        asString(evHomeTeam?.shortDisplayName) ??
        asString(evHomeTeam?.displayName) ??
        "Casa";
      const evAwayName =
        asString(evAwayTeam?.shortDisplayName) ??
        asString(evAwayTeam?.displayName) ??
        "Fora";

      const evHomeScore = parseEspnScore(evHome.score);
      const evAwayScore = parseEspnScore(evAway.score);
      if (evHomeScore === null || evAwayScore === null) continue;

      let winnerSide: "home" | "draw" | "away" = "draw";
      if (evHomeScore !== evAwayScore) {
        const winningTeamId = evHomeScore > evAwayScore ? evHomeId : evAwayId;
        const winningTeamName =
          evHomeScore > evAwayScore ? evHomeName : evAwayName;

        if (homeTeamId && winningTeamId === homeTeamId) {
          winnerSide = "home";
        } else if (awayTeamId && winningTeamId === awayTeamId) {
          winnerSide = "away";
        } else if (
          homeTeamNameFallback &&
          winningTeamName.toLowerCase() === homeTeamNameFallback.toLowerCase()
        ) {
          winnerSide = "home";
        } else if (
          awayTeamNameFallback &&
          winningTeamName.toLowerCase() === awayTeamNameFallback.toLowerCase()
        ) {
          winnerSide = "away";
        }
      }

      byEventId.set(eventId, {
        eventId,
        dateUtc,
        competitionName,
        homeTeamName: evHomeName,
        awayTeamName: evAwayName,
        homeScore: evHomeScore,
        awayScore: evAwayScore,
        winnerSide,
      });
    }
  }

  const ordered = Array.from(byEventId.values()).sort(
    (a, b) => new Date(b.dateUtc).getTime() - new Date(a.dateUtc).getTime()
  );

  let homeTeamWins = 0;
  let draws = 0;
  let awayTeamWins = 0;

  for (const item of ordered) {
    if (item.winnerSide === "home") homeTeamWins += 1;
    else if (item.winnerSide === "away") awayTeamWins += 1;
    else draws += 1;
  }

  return {
    totalMatches: ordered.length,
    homeTeamWins,
    draws,
    awayTeamWins,
    matches: ordered.map(
      ({ eventId, dateUtc, competitionName, homeTeamName, awayTeamName, homeScore, awayScore }) => ({
        eventId,
        dateUtc,
        competitionName,
        homeTeamName,
        awayTeamName,
        homeScore,
        awayScore,
      })
    ),
  };
}

function toIsoDate(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

function toTimestampMs(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function computeVenueSplitFromRows(
  rows: TeamMatchStatRecord[]
): VenueSplitStats {
  const played = rows.length;
  if (played === 0) {
    return {
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalsForPerGame: 0,
      goalsAgainstPerGame: 0,
      avgPossessionPct: null,
      avgTotalShots: null,
    };
  }

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;

  for (const r of rows) {
    if (r.result === "W") wins += 1;
    else if (r.result === "D") draws += 1;
    else losses += 1;
    goalsFor += r.goalsFor;
    goalsAgainst += r.goalsAgainst;
  }

  return {
    played,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    goalsForPerGame: roundTo(goalsFor / played, 2),
    goalsAgainstPerGame: roundTo(goalsAgainst / played, 2),
    avgPossessionPct: avgNullable(rows.map((r) => r.possessionPct), 1),
    avgTotalShots: avgNullable(rows.map((r) => r.totalShots), 1),
  };
}

export function computeTeamScopeStatsFromRecords(
  rows: TeamMatchStatRecord[],
  standing?: TeamStandingSnapshot | null
): TeamScopeStats {
  const sorted = [...rows].sort(
    (a, b) => toTimestampMs(b.matchDate) - toTimestampMs(a.matchDate)
  );

  const played = sorted.length;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let cleanSheets = 0;
  let scoredMatches = 0;
  let over25Count = 0;
  let bttsCount = 0;
  let boxscoreSampleCount = 0;

  for (const r of sorted) {
    if (r.result === "W") wins += 1;
    else if (r.result === "D") draws += 1;
    else losses += 1;

    goalsFor += r.goalsFor;
    goalsAgainst += r.goalsAgainst;

    if (r.goalsAgainst === 0) cleanSheets += 1;
    if (r.goalsFor > 0) scoredMatches += 1;
    if (r.goalsFor + r.goalsAgainst >= 3) over25Count += 1;
    if (r.goalsFor > 0 && r.goalsAgainst > 0) bttsCount += 1;

    if (r.possessionPct !== null || r.totalShots !== null) {
      boxscoreSampleCount += 1;
    }
  }

  const lastFive: RecentMatchStat[] = sorted.slice(0, 5).map((r) => {
    const normalizedResult: FormResult =
      r.result === "W" || r.result === "L" || r.result === "D"
        ? r.result
        : computeResult(r.goalsFor, r.goalsAgainst);
    return {
      eventId: r.espnEventId,
      dateUtc: toIsoDate(r.matchDate),
      competitionName: getCompetitionDisplayName(r.leagueSlug),
      leagueSlug: r.leagueSlug,
      isHome: r.isHome,
      opponentName: r.opponentName,
      goalsFor: r.goalsFor,
      goalsAgainst: r.goalsAgainst,
      scoreLabel: `${r.goalsFor}-${r.goalsAgainst}`,
      result: normalizedResult,
    };
  });

  const shotRowsWithCounts = sorted.filter(
    (r) =>
      r.totalShots !== null &&
      r.totalShots > 0 &&
      r.shotsOnTarget !== null
  );
  const avgShotPct =
    shotRowsWithCounts.length > 0
      ? roundTo(
          (shotRowsWithCounts.reduce((acc, r) => acc + (r.shotsOnTarget ?? 0), 0) /
            shotRowsWithCounts.reduce((acc, r) => acc + (r.totalShots ?? 0), 0)) *
            100,
          1
        )
      : avgNullable(sorted.map((r) => normalizeRatioPct(r.shotPct)), 1);

  const passRowsWithCounts = sorted.filter(
    (r) =>
      r.totalPasses !== null &&
      r.totalPasses > 0 &&
      r.accuratePasses !== null
  );
  const avgPassPct =
    passRowsWithCounts.length > 0
      ? roundTo(
          (passRowsWithCounts.reduce(
            (acc, r) => acc + (r.accuratePasses ?? 0),
            0
          ) /
            passRowsWithCounts.reduce((acc, r) => acc + (r.totalPasses ?? 0), 0)) *
            100,
          1
        )
      : avgNullable(sorted.map((r) => normalizeRatioPct(r.passPct)), 1);

  return {
    played,
    wins,
    draws,
    losses,
    winPct: roundPct(wins, played),
    rank: standing?.rank ?? null,
    points: standing?.points ?? null,
    goalsFor,
    goalsForPerGame: played > 0 ? roundTo(goalsFor / played, 2) : 0,
    goalsAgainst,
    goalsAgainstPerGame: played > 0 ? roundTo(goalsAgainst / played, 2) : 0,
    goalDifference: goalsFor - goalsAgainst,
    cleanSheets,
    cleanSheetsPct: roundPct(cleanSheets, played),
    scoredMatches,
    scoredMatchesPct: roundPct(scoredMatches, played),
    over25Count,
    over25Pct: roundPct(over25Count, played),
    bttsCount,
    bttsPct: roundPct(bttsCount, played),
    boxscoreSampleCount,
    avgPossessionPct: avgNullable(sorted.map((r) => r.possessionPct), 1),
    avgTotalShots: avgNullable(sorted.map((r) => r.totalShots), 1),
    avgShotsOnTarget: avgNullable(sorted.map((r) => r.shotsOnTarget), 1),
    avgBlockedShots: avgNullable(sorted.map((r) => r.blockedShots), 1),
    avgShotPct,
    avgCorners: avgNullable(sorted.map((r) => r.corners), 1),
    avgPassPct,
    avgOffsides: avgNullable(sorted.map((r) => r.offsides), 1),
    avgSaves: avgNullable(sorted.map((r) => r.saves), 1),
    avgFouls: avgNullable(sorted.map((r) => r.fouls), 1),
    avgYellowCards: avgNullable(sorted.map((r) => r.yellowCards), 1),
    totalRedCards: sumNullable(sorted.map((r) => r.redCards)),
    totalPenaltyGoals: sumNullable(sorted.map((r) => r.penaltyGoals)),
    totalPenaltyShots: sumNullable(sorted.map((r) => r.penaltyShots)),
    lastFive,
    homeSplit: computeVenueSplitFromRows(sorted.filter((r) => r.isHome)),
    awaySplit: computeVenueSplitFromRows(sorted.filter((r) => !r.isHome)),
  };
}

export interface ComparisonBarShares {
  homePct: number;
  awayPct: number;
  isNeutral: boolean;
}

/**
 * Calcula a proporção esquerda/direita (0-100) para barras comparativas.
 * No modo `signed` (ex.: diferença de golos), trata saldos nulos e negativos.
 */
export function computeComparisonBarShares(
  homeVal: number | null | undefined,
  awayVal: number | null | undefined,
  options?: { signed?: boolean }
): ComparisonBarShares {
  if (!options?.signed) {
    const h = Math.max(0, homeVal ?? 0);
    const a = Math.max(0, awayVal ?? 0);
    const total = h + a;
    if (total <= 0) {
      return { homePct: 50, awayPct: 50, isNeutral: true };
    }
    const homePct = (h / total) * 100;
    return { homePct, awayPct: 100 - homePct, isNeutral: false };
  }

  const h = homeVal ?? 0;
  const a = awayVal ?? 0;

  if (h === a) {
    return { homePct: 50, awayPct: 50, isNeutral: h === 0 };
  }

  if (h >= 0 && a >= 0) {
    const total = h + a;
    const homePct = (h / total) * 100;
    return { homePct, awayPct: 100 - homePct, isNeutral: false };
  }

  if (h >= 0 && a < 0) {
    return { homePct: 100, awayPct: 0, isNeutral: false };
  }

  if (a >= 0 && h < 0) {
    return { homePct: 0, awayPct: 100, isNeutral: false };
  }

  // Ambos negativos: o valor menos negativo (melhor saldo) recebe maior largura.
  const absH = Math.abs(h);
  const absA = Math.abs(a);
  const homePct = (absA / (absH + absA)) * 100;
  return { homePct, awayPct: 100 - homePct, isNeutral: false };
}

export function buildMatchStatsFromDbRows(params: {
  matchId: string;
  espnEventId: string;
  leagueSlug: string;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeOverallRows: TeamMatchStatRecord[];
  awayOverallRows: TeamMatchStatRecord[];
  homeStanding?: TeamStandingSnapshot | null;
  awayStanding?: TeamStandingSnapshot | null;
  h2h: H2HSummary;
}): MatchStatsResponse {
  const targetSlug = params.leagueSlug.toLowerCase();

  const homeCompetitionRows = params.homeOverallRows.filter(
    (r) => r.leagueSlug.toLowerCase() === targetSlug
  );
  const awayCompetitionRows = params.awayOverallRows.filter(
    (r) => r.leagueSlug.toLowerCase() === targetSlug
  );

  const competitionHome = computeTeamScopeStatsFromRecords(
    homeCompetitionRows,
    params.homeStanding
  );
  const competitionAway = computeTeamScopeStatsFromRecords(
    awayCompetitionRows,
    params.awayStanding
  );

  const overallHome = computeTeamScopeStatsFromRecords(
    params.homeOverallRows,
    null
  );
  const overallAway = computeTeamScopeStatsFromRecords(
    params.awayOverallRows,
    null
  );

  const autoFallbackToOverall =
    competitionHome.played === 0 &&
    competitionAway.played === 0 &&
    (overallHome.played > 0 || overallAway.played > 0);

  return {
    matchId: params.matchId,
    espnEventId: params.espnEventId,
    leagueSlug: params.leagueSlug,
    leagueName: params.leagueName,
    leagueShortName: getShortLeagueLabel(params.leagueSlug, params.leagueName),
    homeTeam: params.homeTeam,
    awayTeam: params.awayTeam,
    homeTeamId: params.homeTeamId,
    awayTeamId: params.awayTeamId,
    defaultScope: autoFallbackToOverall ? "overall" : "competition",
    autoFallbackToOverall,
    competition: {
      home: competitionHome,
      away: competitionAway,
    },
    overall: {
      home: overallHome,
      away: overallAway,
    },
    h2h: params.h2h,
  };
}
