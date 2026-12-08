import {
  getDomesticWeekendWindow,
  getEuropeanWeekWindow,
} from "../src/lib/domain/windows";
import {
  DEFAULT_LEAGUES,
  DOMESTIC_LEAGUE_SLUGS,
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

  console.log("=== Teste Real ESPN API (12 Ligas) ===");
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

  const [domesticResults, europeanResults] = await Promise.all([
    fetchLeaguesForUtcWindow(DOMESTIC_LEAGUE_SLUGS, weekendWindow),
    fetchLeaguesForUtcWindow(EUROPEAN_LEAGUE_SLUGS, europeanWindow),
  ]);

  const leagueBySlug = new Map(DEFAULT_LEAGUES.map((l) => [l.slug, l]));

  console.log("--- LIGAS NACIONAIS (9) ---");
  for (const res of domesticResults) {
    const info = leagueBySlug.get(res.slug);
    const name = info?.name ?? res.slug;
    const enabledTag = info?.defaultEnabled ? "ativa" : "desativada(seed)";
    const sample = res.events[0]
      ? `${res.events[0].homeTeam} vs ${res.events[0].awayTeam} (${res.events[0].kickoffUtc.toISOString()})`
      : "—";
    console.log(
      `${res.slug.padEnd(18)} | ${name.padEnd(23)} | ${enabledTag.padEnd(16)} | ok=${String(res.ok).padEnd(5)} | HTTP=[${res.httpStatuses.join(",")}] | ${String(res.avgLatencyMs).padStart(4)}ms | jogos=${String(res.events.length).padStart(2)} | exemplo: ${sample}`
    );
    if (!res.ok && res.errors.length > 0) {
      console.log(`   ↳ erro: ${res.errors[0]}`);
    }
  }

  console.log("\n--- COMPETIÇÕES EUROPEIAS (3) ---");
  for (const res of europeanResults) {
    const info = leagueBySlug.get(res.slug);
    const name = info?.name ?? res.slug;
    const sample = res.events[0]
      ? `${res.events[0].homeTeam} vs ${res.events[0].awayTeam} (${res.events[0].kickoffUtc.toISOString()})`
      : "—";
    console.log(
      `${res.slug.padEnd(18)} | ${name.padEnd(23)} | ok=${String(res.ok).padEnd(5)} | HTTP=[${res.httpStatuses.join(",")}] | ${String(res.avgLatencyMs).padStart(4)}ms | jogos=${String(res.events.length).padStart(2)} | exemplo: ${sample}`
    );
    if (!res.ok && res.errors.length > 0) {
      console.log(`   ↳ erro: ${res.errors[0]}`);
    }
  }

  const por2 = domesticResults.find((r) => r.slug === "por.2");
  console.log("\n--- DIAGNÓSTICO por.2 ---");
  console.log(
    por2?.ok
      ? `por.2 disponível (${por2.events.length} jogos encontrados).`
      : `por.2 INDISPONÍVEL na ESPN (HTTP [${por2?.httpStatuses.join(",")}]) — configurada com is_enabled=false no seed.`
  );
}

main().catch((err) => {
  console.error("Erro fatal no teste ESPN:", err);
  process.exit(1);
});
