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

  console.log("=== Teste Real ESPN API (Tempos & Cobertura) ===");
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
  const domesticResults = await fetchLeaguesForUtcWindow(
    ENABLED_DOMESTIC_LEAGUE_SLUGS,
    weekendWindow
  );
  const domesticTotalMs = Date.now() - domesticStartedAt;

  const europeanStartedAt = Date.now();
  const europeanResults = await fetchLeaguesForUtcWindow(
    EUROPEAN_LEAGUE_SLUGS,
    europeanWindow
  );
  const europeanTotalMs = Date.now() - europeanStartedAt;

  const por2StartedAt = Date.now();
  const [por2Result] = await fetchLeaguesForUtcWindow(["por.2"], weekendWindow);
  const por2TotalMs = Date.now() - por2StartedAt;

  const leagueBySlug = new Map(DEFAULT_LEAGUES.map((l) => [l.slug, l]));

  console.log(
    `--- 8 LIGAS NACIONAIS ATIVAS (tempo total paralelo: ${domesticTotalMs}ms) ---`
  );
  for (const res of domesticResults) {
    const info = leagueBySlug.get(res.slug);
    const name = info?.name ?? res.slug;
    const sample = res.events[0]
      ? `${res.events[0].homeTeam} vs ${res.events[0].awayTeam} (${res.events[0].kickoffUtc.toISOString()})`
      : "—";
    console.log(
      `${res.slug.padEnd(18)} | ${name.padEnd(23)} | ok=${String(res.ok).padEnd(5)} | HTTP=[${res.httpStatuses.join(",")}] | ${String(res.avgLatencyMs).padStart(4)}ms | jogos=${String(res.events.length).padStart(2)} | exemplo: ${sample}`
    );
  }

  console.log(
    `\n--- 3 COMPETIÇÕES EUROPEIAS (tempo total paralelo: ${europeanTotalMs}ms) ---`
  );
  for (const res of europeanResults) {
    const info = leagueBySlug.get(res.slug);
    const name = info?.name ?? res.slug;
    const sample = res.events[0]
      ? `${res.events[0].homeTeam} vs ${res.events[0].awayTeam} (${res.events[0].kickoffUtc.toISOString()})`
      : "—";
    console.log(
      `${res.slug.padEnd(18)} | ${name.padEnd(23)} | ok=${String(res.ok).padEnd(5)} | HTTP=[${res.httpStatuses.join(",")}] | ${String(res.avgLatencyMs).padStart(4)}ms | jogos=${String(res.events.length).padStart(2)} | exemplo: ${sample}`
    );
  }

  console.log(`\n--- DIAGNÓSTICO por.2 (${por2TotalMs}ms) ---`);
  console.log(
    por2Result?.ok
      ? `por.2 disponível (${por2Result.events.length} jogos).`
      : `por.2 INDISPONÍVEL (HTTP [${por2Result?.httpStatuses.join(",")}]) — desativada por defeito no seed.`
  );

  console.log("\n--- RESUMO DE TIMEOUTS ---");
  console.log(
    `8 Ligas Ativas: ${domesticTotalMs}ms (limite alvo < 8000ms -> ${domesticTotalMs < 8000 ? "OK" : "LENTO"})`
  );
  console.log(
    `3 Europeias:    ${europeanTotalMs}ms (limite alvo < 8000ms -> ${europeanTotalMs < 8000 ? "OK" : "LENTO"})`
  );
}

main().catch((err) => {
  console.error("Erro fatal no teste ESPN:", err);
  process.exit(1);
});
