export const CURRENT_STATS_SEASON = "2026-27";
export const CURRENT_ESPN_SEASON_YEAR = 2026;

export type StatsCompetitionType = "LEAGUE" | "EUROPEAN" | "CUP";

export interface StatsCompetitionDef {
  slug: string;
  name: string;
  shortName: string;
  competitionType: StatsCompetitionType;
}

export const STATS_COMPETITIONS: readonly StatsCompetitionDef[] = [
  // 8 National Leagues
  { slug: "por.1", name: "Liga Portugal", shortName: "Liga Portugal", competitionType: "LEAGUE" },
  { slug: "eng.1", name: "Premier League", shortName: "Premier League", competitionType: "LEAGUE" },
  { slug: "esp.1", name: "La Liga", shortName: "La Liga", competitionType: "LEAGUE" },
  { slug: "ita.1", name: "Serie A", shortName: "Serie A", competitionType: "LEAGUE" },
  { slug: "ger.1", name: "Bundesliga", shortName: "Bundesliga", competitionType: "LEAGUE" },
  { slug: "fra.1", name: "Ligue 1", shortName: "Ligue 1", competitionType: "LEAGUE" },
  { slug: "ned.1", name: "Eredivisie", shortName: "Eredivisie", competitionType: "LEAGUE" },
  { slug: "bel.1", name: "Pro League", shortName: "Pro League", competitionType: "LEAGUE" },

  // 3 European Competitions
  { slug: "uefa.champions", name: "UEFA Champions League", shortName: "Champions", competitionType: "EUROPEAN" },
  { slug: "uefa.europa", name: "UEFA Europa League", shortName: "Europa League", competitionType: "EUROPEAN" },
  { slug: "uefa.europa.conf", name: "UEFA Conference League", shortName: "Conference", competitionType: "EUROPEAN" },

  // 8 National Cups
  { slug: "por.taca.portugal", name: "Taça de Portugal", shortName: "Taça Portugal", competitionType: "CUP" },
  { slug: "eng.fa", name: "FA Cup", shortName: "FA Cup", competitionType: "CUP" },
  { slug: "eng.league_cup", name: "Carabao Cup", shortName: "Carabao Cup", competitionType: "CUP" },
  { slug: "esp.copa_del_rey", name: "Copa del Rey", shortName: "Copa del Rey", competitionType: "CUP" },
  { slug: "ita.coppa_italia", name: "Coppa Italia", shortName: "Coppa Italia", competitionType: "CUP" },
  { slug: "ger.dfb_pokal", name: "DFB-Pokal", shortName: "DFB-Pokal", competitionType: "CUP" },
  { slug: "fra.coupe_de_france", name: "Coupe de France", shortName: "Coupe France", competitionType: "CUP" },
  { slug: "ned.cup", name: "KNVB Beker", shortName: "KNVB Beker", competitionType: "CUP" },
] as const;

export const STATS_COMPETITION_BY_SLUG = new Map<string, StatsCompetitionDef>(
  STATS_COMPETITIONS.map((comp) => [comp.slug.toLowerCase(), comp])
);
