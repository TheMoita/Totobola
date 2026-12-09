export type StatsScope = "competition" | "overall";
export type FormResult = "W" | "D" | "L";

export interface TeamStandingSnapshot {
  teamId: string;
  rank: number | null;
  points: number | null;
}

export interface TeamCompletedMatch {
  eventId: string;
  dateUtc: string;
  leagueSlug: string;
  competitionName: string;
  isHome: boolean;
  opponentName: string;
  goalsFor: number;
  goalsAgainst: number;
  result: FormResult;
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
  partialData: boolean;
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

const SHORT_LEAGUE_LABELS: Record<string, string> = {
  "por.1": "Liga Portugal",
  "eng.1": "Premier League",
  "esp.1": "La Liga",
  "fra.1": "Ligue 1",
  "ger.1": "Bundesliga",
  "ita.1": "Serie A",
  "ned.1": "Eredivisie",
  "bel.1": "Pro League",
  "uefa.champions": "Champions",
  "uefa.europa": "Europa League",
  "uefa.europa.conf": "Conference",
};

export function getShortLeagueLabel(
  leagueSlug: string,
  fallbackName: string
): string {
  return SHORT_LEAGUE_LABELS[leagueSlug.toLowerCase()] ?? fallbackName;
}

export function isOfficialCompetition(
  leagueSlug?: string | null,
  leagueName?: string | null
): boolean {
  const slug = (leagueSlug ?? "").toLowerCase().trim();
  const name = (leagueName ?? "").toLowerCase().trim();

  if (
    slug === "club.friendly" ||
    slug === "fifa.friendly" ||
    slug.includes("friendly") ||
    slug.includes("exhibition")
  ) {
    return false;
  }

  if (
    name.includes("friendly") ||
    name.includes("friendlies") ||
    name.includes("exhibition") ||
    name.includes("amigáv") ||
    name.includes("amigav")
  ) {
    return false;
  }

  return true;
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
    const trimmed = val.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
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

    // Fallback points from competitor record if standings group doesn't include them
    if (teamId) {
      const records = asArray(comp?.record);
      for (const rawRec of records) {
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
  const groups = asArray(standingsRoot?.groups);
  for (const rawGroup of groups) {
    const group = asRecord(rawGroup);
    const groupStandings = asRecord(group?.standings);
    const entries = asArray(groupStandings?.entries);

    for (const rawEntry of entries) {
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

export function extractTeamScheduleMatches(
  rawSchedule: unknown,
  teamId: string,
  seasonYear: number | null
): TeamCompletedMatch[] {
  const root = asRecord(rawSchedule);
  const scheduleSeason = asRecord(root?.season);
  const effectiveSeasonYear = seasonYear ?? asNumber(scheduleSeason?.year);
  const events = asArray(root?.events);

  const byEventId = new Map<string, TeamCompletedMatch>();

  for (const rawEvent of events) {
    const event = asRecord(rawEvent);
    if (!event) continue;

    const eventId = asString(event.id);
    const dateUtc = asString(event.date);
    if (!eventId || !dateUtc) continue;

    const eventSeason = asRecord(event.season);
    const eventSeasonYear = asNumber(eventSeason?.year);
    if (
      effectiveSeasonYear !== null &&
      eventSeasonYear !== null &&
      eventSeasonYear !== effectiveSeasonYear
    ) {
      continue;
    }

    const league = asRecord(event.league);
    const leagueSlug = (asString(league?.slug) ?? "unknown").toLowerCase();
    const competitionName =
      asString(league?.shortName) ??
      asString(league?.name) ??
      asString(asRecord(event.seasonType)?.name) ??
      leagueSlug;

    if (!isOfficialCompetition(leagueSlug, competitionName)) {
      continue;
    }

    const competition = asRecord(asArray(event.competitions)[0]);
    if (!competition) continue;

    const status = asRecord(competition.status);
    const statusType = asRecord(status?.type);
    const statusName = asString(statusType?.name) ?? "";
    const statusState = asString(statusType?.state) ?? "";
    const completed = statusType?.completed === true;

    if (
      statusName === "STATUS_POSTPONED" ||
      statusName === "STATUS_CANCELED" ||
      statusName === "STATUS_ABANDONED"
    ) {
      continue;
    }

    if (!completed && statusState !== "post") {
      continue;
    }

    const competitors = asArray(competition.competitors)
      .map(asRecord)
      .filter((c): c is Record<string, unknown> => c !== null);

    const mine = competitors.find((c) => {
      const team = asRecord(c.team);
      return asString(team?.id) === teamId || asString(c.id) === teamId;
    });
    if (!mine) continue;

    const opponent = competitors.find((c) => c !== mine);
    if (!opponent) continue;

    const goalsFor = parseEspnScore(mine.score);
    const goalsAgainst = parseEspnScore(opponent.score);
    if (goalsFor === null || goalsAgainst === null) continue;

    const oppTeam = asRecord(opponent.team);
    const opponentName =
      asString(oppTeam?.shortDisplayName) ??
      asString(oppTeam?.displayName) ??
      "Adversário";

    const isHome = asString(mine.homeAway) === "home";

    byEventId.set(eventId, {
      eventId,
      dateUtc,
      leagueSlug,
      competitionName,
      isHome,
      opponentName,
      goalsFor,
      goalsAgainst,
      result: computeResult(goalsFor, goalsAgainst),
    });
  }

  return Array.from(byEventId.values()).sort(
    (a, b) => new Date(b.dateUtc).getTime() - new Date(a.dateUtc).getTime()
  );
}

export function extractFallbackMatchesFromLastFive(
  rawSummary: unknown,
  teamId: string
): TeamCompletedMatch[] {
  const root = asRecord(rawSummary);
  const lastFiveGroups = asArray(root?.lastFiveGames);
  const summaryLeague = asRecord(asRecord(root?.header)?.league);
  const defaultSlug = (asString(summaryLeague?.slug) ?? "unknown").toLowerCase();

  const teamBlock = lastFiveGroups
    .map(asRecord)
    .find((g) => asString(asRecord(g?.team)?.id) === teamId);

  if (!teamBlock) return [];

  const result: TeamCompletedMatch[] = [];
  for (const rawEv of asArray(teamBlock.events)) {
    const ev = asRecord(rawEv);
    if (!ev) continue;

    const eventId = asString(ev.id);
    const dateUtc = asString(ev.gameDate);
    if (!eventId || !dateUtc) continue;

    const homeTeamId = asString(ev.homeTeamId);
    const awayTeamId = asString(ev.awayTeamId);
    const homeScore = parseEspnScore(ev.homeTeamScore);
    const awayScore = parseEspnScore(ev.awayTeamScore);
    if (homeScore === null || awayScore === null) continue;

    const isHome =
      homeTeamId !== null
        ? homeTeamId === teamId
        : asString(ev.atVs) !== "@";

    const goalsFor = isHome ? homeScore : awayScore;
    const goalsAgainst = isHome ? awayScore : homeScore;
    if (awayTeamId !== null && homeTeamId !== null) {
      if (homeTeamId !== teamId && awayTeamId !== teamId) continue;
    }

    const oppObj = asRecord(ev.opponent);
    const opponentName =
      asString(oppObj?.displayName) ??
      asString(oppObj?.shortDisplayName) ??
      "Adversário";
    const competitionName =
      asString(ev.leagueName) ??
      asString(ev.competitionName) ??
      defaultSlug;

    if (!isOfficialCompetition(defaultSlug, competitionName)) continue;

    result.push({
      eventId,
      dateUtc,
      leagueSlug: defaultSlug,
      competitionName,
      isHome,
      opponentName,
      goalsFor,
      goalsAgainst,
      result: computeResult(goalsFor, goalsAgainst),
    });
  }

  return result.sort(
    (a, b) => new Date(b.dateUtc).getTime() - new Date(a.dateUtc).getTime()
  );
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

function computeVenueSplit(matches: TeamCompletedMatch[]): VenueSplitStats {
  const played = matches.length;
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
    };
  }

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;

  for (const m of matches) {
    if (m.result === "W") wins += 1;
    else if (m.result === "D") draws += 1;
    else losses += 1;
    goalsFor += m.goalsFor;
    goalsAgainst += m.goalsAgainst;
  }

  return {
    played,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    goalsForPerGame: round2(goalsFor / played),
    goalsAgainstPerGame: round2(goalsAgainst / played),
  };
}

export function computeTeamScopeStats(
  matches: TeamCompletedMatch[],
  standing?: TeamStandingSnapshot | null
): TeamScopeStats {
  const sorted = [...matches].sort(
    (a, b) => new Date(b.dateUtc).getTime() - new Date(a.dateUtc).getTime()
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

  for (const m of sorted) {
    if (m.result === "W") wins += 1;
    else if (m.result === "D") draws += 1;
    else losses += 1;

    goalsFor += m.goalsFor;
    goalsAgainst += m.goalsAgainst;

    if (m.goalsAgainst === 0) cleanSheets += 1;
    if (m.goalsFor > 0) scoredMatches += 1;
    if (m.goalsFor + m.goalsAgainst >= 3) over25Count += 1;
    if (m.goalsFor > 0 && m.goalsAgainst > 0) bttsCount += 1;
  }

  const lastFive: RecentMatchStat[] = sorted.slice(0, 5).map((m) => ({
    eventId: m.eventId,
    dateUtc: m.dateUtc,
    competitionName: m.competitionName,
    leagueSlug: m.leagueSlug,
    isHome: m.isHome,
    opponentName: m.opponentName,
    goalsFor: m.goalsFor,
    goalsAgainst: m.goalsAgainst,
    scoreLabel: `${m.goalsFor}-${m.goalsAgainst}`,
    result: m.result,
  }));

  return {
    played,
    wins,
    draws,
    losses,
    winPct: roundPct(wins, played),
    rank: standing?.rank ?? null,
    points: standing?.points ?? null,
    goalsFor,
    goalsForPerGame: played > 0 ? round2(goalsFor / played) : 0,
    goalsAgainst,
    goalsAgainstPerGame: played > 0 ? round2(goalsAgainst / played) : 0,
    goalDifference: goalsFor - goalsAgainst,
    cleanSheets,
    cleanSheetsPct: roundPct(cleanSheets, played),
    scoredMatches,
    scoredMatchesPct: roundPct(scoredMatches, played),
    over25Count,
    over25Pct: roundPct(over25Count, played),
    bttsCount,
    bttsPct: roundPct(bttsCount, played),
    lastFive,
    homeSplit: computeVenueSplit(sorted.filter((m) => m.isHome)),
    awaySplit: computeVenueSplit(sorted.filter((m) => !m.isHome)),
  };
}

export function buildMatchStatsPayload(params: {
  matchId: string;
  espnEventId: string;
  leagueSlug: string;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeOverallMatches: TeamCompletedMatch[];
  awayOverallMatches: TeamCompletedMatch[];
  homeStanding?: TeamStandingSnapshot | null;
  awayStanding?: TeamStandingSnapshot | null;
  h2h: H2HSummary;
  partialData: boolean;
}): MatchStatsResponse {
  const targetSlug = params.leagueSlug.toLowerCase();

  const homeCompetitionMatches = params.homeOverallMatches.filter(
    (m) => m.leagueSlug.toLowerCase() === targetSlug
  );
  const awayCompetitionMatches = params.awayOverallMatches.filter(
    (m) => m.leagueSlug.toLowerCase() === targetSlug
  );

  const competitionHome = computeTeamScopeStats(
    homeCompetitionMatches,
    params.homeStanding
  );
  const competitionAway = computeTeamScopeStats(
    awayCompetitionMatches,
    params.awayStanding
  );

  const overallHome = computeTeamScopeStats(params.homeOverallMatches, null);
  const overallAway = computeTeamScopeStats(params.awayOverallMatches, null);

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
    partialData: params.partialData,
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
