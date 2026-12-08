export type CompetitionCategory = "DOMESTIC" | "EUROPEAN";

export interface LeagueDefinition {
  slug: string;
  name: string;
  category: CompetitionCategory;
  defaultEnabled: boolean;
  defaultNote?: string;
}

export const DEFAULT_LEAGUES: readonly LeagueDefinition[] = [
  {
    slug: "por.1",
    name: "Liga Portugal",
    category: "DOMESTIC",
    defaultEnabled: true,
  },
  {
    slug: "por.2",
    name: "Segunda Liga Portugal",
    category: "DOMESTIC",
    defaultEnabled: false,
    defaultNote:
      "Indisponível na API pública da ESPN (HTTP 400). Mantida desativada por defeito para evitar erros falsos no sync_logs.",
  },
  {
    slug: "eng.1",
    name: "Premier League",
    category: "DOMESTIC",
    defaultEnabled: true,
  },
  {
    slug: "esp.1",
    name: "La Liga",
    category: "DOMESTIC",
    defaultEnabled: true,
  },
  {
    slug: "fra.1",
    name: "Ligue 1",
    category: "DOMESTIC",
    defaultEnabled: true,
  },
  {
    slug: "ger.1",
    name: "Bundesliga",
    category: "DOMESTIC",
    defaultEnabled: true,
  },
  {
    slug: "ita.1",
    name: "Serie A",
    category: "DOMESTIC",
    defaultEnabled: true,
  },
  {
    slug: "ned.1",
    name: "Eredivisie",
    category: "DOMESTIC",
    defaultEnabled: true,
  },
  {
    slug: "bel.1",
    name: "Pro League",
    category: "DOMESTIC",
    defaultEnabled: true,
  },
  {
    slug: "uefa.champions",
    name: "UEFA Champions League",
    category: "EUROPEAN",
    defaultEnabled: true,
  },
  {
    slug: "uefa.europa",
    name: "UEFA Europa League",
    category: "EUROPEAN",
    defaultEnabled: true,
  },
  {
    slug: "uefa.europa.conf",
    name: "UEFA Conference League",
    category: "EUROPEAN",
    defaultEnabled: true,
  },
] as const;

export const DOMESTIC_LEAGUE_SLUGS = DEFAULT_LEAGUES.filter(
  (l) => l.category === "DOMESTIC"
).map((l) => l.slug);

export const ENABLED_DOMESTIC_LEAGUE_SLUGS = DEFAULT_LEAGUES.filter(
  (l) => l.category === "DOMESTIC" && l.defaultEnabled
).map((l) => l.slug);

export const EUROPEAN_LEAGUE_SLUGS = DEFAULT_LEAGUES.filter(
  (l) => l.category === "EUROPEAN"
).map((l) => l.slug);
