import { buildRoundDraw, createSeededRng } from "../src/lib/domain/round-generator";
import {
  getDomesticWeekendWindow,
  getEuropeanWeekWindow,
} from "../src/lib/domain/windows";
import {
  DEFAULT_LEAGUES,
  ENABLED_DOMESTIC_LEAGUE_SLUGS,
  EUROPEAN_LEAGUE_SLUGS,
} from "../src/lib/leagues";
import {
  enumerateUtcDates,
  fetchLeaguesForUtcWindow,
  fetchStandingsForLeagues,
} from "../src/lib/providers/espn";

async function main() {
  const now = new Date();
  const weekendWindow = getDomesticWeekendWindow(now);
  const europeanWindow = getEuropeanWeekWindow(now);

  const weekendDates = enumerateUtcDates(
    weekendWindow.startUtc,
    weekendWindow.endUtc
  );
  const europeanDates = enumerateUtcDates(
    europeanWindow.startUtc,
    europeanWindow.endUtc
  );

  console.log("=== Teste Real ESPN API (Scoreboard + Standings + Relevância) ===");
  console.log("Data UTC atual:", now.toISOString());
  console.log(
    `Janela Ligas Nacionais (Sex-Seg, ${weekendWindow.weekKey}):`,
    weekendDates.join(", ")
  );
  console.log(
    `Janela Europeias (Ter-Dom, ${europeanWindow.weekKey}):`,
    europeanDates.join(", ")
  );
  console.log("");

  const domesticStartedAt = Date.now();
  const [domesticResults, domesticStandings] = await Promise.all([
    fetchLeaguesForUtcWindow(ENABLED_DOMESTIC_LEAGUE_SLUGS, weekendWindow),
    fetchStandingsForLeagues(ENABLED_DOMESTIC_LEAGUE_SLUGS),
  ]);
  const domesticTotalMs = Date.now() - domesticStartedAt;

  const europeanStartedAt = Date.now();
  const [europeanResults, europeanStandings] = await Promise.all([
    fetchLeaguesForUtcWindow(EUROPEAN_LEAGUE_SLUGS, europeanWindow),
    fetchStandingsForLeagues(EUROPEAN_LEAGUE_SLUGS),
  ]);
  const europeanTotalMs = Date.now() - europeanStartedAt;

  const leagueBySlug = new Map(DEFAULT_LEAGUES.map((l) => [l.slug, l]));

  console.log(
    `--- 8 LIGAS NACIONAIS ATIVAS (scoreboard + standings em paralelo: ${domesticTotalMs}ms) ---`
  );
  for (const res of domesticResults) {
    const info = leagueBySlug.get(res.slug);
    const st = domesticStandings.results.find((s) => s.slug === res.slug);
    console.log(
      `${res.slug.padEnd(10)} | ${(info?.name ?? res.slug).padEnd(20)} | jogos=${String(res.events.length).padStart(2)} | standings=${st?.ok ? `${st.entriesCount} equipas (${st.latencyMs}ms)` : "erro"}`
    );
  }

  console.log(
    `\n--- 3 COMPETIÇÕES EUROPEIAS (scoreboard + standings em paralelo: ${europeanTotalMs}ms) ---`
  );
  for (const res of europeanResults) {
    const info = leagueBySlug.get(res.slug);
    const st = europeanStandings.results.find((s) => s.slug === res.slug);
    console.log(
      `${res.slug.padEnd(18)} | ${(info?.name ?? res.slug).padEnd(23)} | jogos=${String(res.events.length).padStart(2)} | standings=${st?.ok ? `${st.entriesCount} equipas (${st.latencyMs}ms)` : "erro"}`
    );
  }

  const allDomesticCandidates = domesticResults.flatMap((r) => r.events);
  const weekendDraw = buildRoundDraw({
    category: "DOMESTIC",
    candidates: allDomesticCandidates,
    nowUtc: now,
    window: weekendWindow,
    standingsByLeague: domesticStandings.standingsByLeague,
    rng: createSeededRng(20261211),
  });

  console.log("\n--- SIMULAÇÃO DOS 15 JOGOS ESCOLHIDOS (FIM DE SEMANA) ---");
  if (!weekendDraw.created) {
    console.log(`Não foi possível gerar jornada (${weekendDraw.reason}).`);
  } else {
    console.log(
      `Fecho previsto: ${weekendDraw.lockTimeUtc.toISOString()} | Max Duplas: ${weekendDraw.maxDuplas}`
    );
    for (const m of weekendDraw.matches) {
      const rHome = m.homeRank ? `${m.homeRank}º` : "?";
      const rAway = m.awayRank ? `${m.awayRank}º` : "?";
      const tag = m.isExactScore ? " [15.º EXATO]" : "";
      console.log(
        `#${String(m.slotNumber).padStart(2)} | ${m.leagueSlug.padEnd(6)} | score=${m.relevanceScore.toFixed(2).padStart(5)} | ${m.homeTeam} (${rHome}) vs ${m.awayTeam} (${rAway}) | ${m.kickoffUtc.toISOString()}${tag}`
      );
    }
  }

  console.log("\n--- RESUMO DE TIMEOUTS ---");
  console.log(
    `8 Ligas (Scoreboard + Standings): ${domesticTotalMs}ms (limite alvo < 8000ms -> ${domesticTotalMs < 8000 ? "OK" : "LENTO"})`
  );
  console.log(
    `3 Europeias (Scoreboard + Standings): ${europeanTotalMs}ms (limite alvo < 8000ms -> ${europeanTotalMs < 8000 ? "OK" : "LENTO"})`
  );
}

main().catch((err) => {
  console.error("Erro fatal no teste ESPN:", err);
  process.exit(1);
});
