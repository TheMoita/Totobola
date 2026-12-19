import { describe, expect, it } from "vitest";
import { validatePredictionSlip } from "@/lib/domain/predictions";
import { DEFAULT_SCORING_RULES, scorePredictionSlip } from "@/lib/domain/scoring";
import {
  canUserSubmitLate,
  canUserViewCompare,
  getBettableMatches,
  getEffectiveLateEntryMaxDuplas,
  isLateEntryActive,
  isMatchBettable,
  shouldAutoCloseLateEntry,
} from "@/lib/late-entry";
import { serializeRoundForUser } from "@/lib/services/privacy";

const NOW = new Date("2026-12-19T14:00:00.000Z");

describe("late-entry domain & privacy rules", () => {
  it("evaluates isMatchBettable strictly against SCHEDULED and kickoffUtc > now", () => {
    expect(
      isMatchBettable(
        { id: "m1", status: "SCHEDULED", kickoffUtc: "2026-12-19T14:00:01.000Z" },
        NOW
      )
    ).toBe(true);

    // Exatamente no instante do kickoff -> já começou
    expect(
      isMatchBettable(
        { id: "m2", status: "SCHEDULED", kickoffUtc: "2026-12-19T14:00:00.000Z" },
        NOW
      )
    ).toBe(false);

    // Passado
    expect(
      isMatchBettable(
        { id: "m3", status: "SCHEDULED", kickoffUtc: "2026-12-19T13:59:59.000Z" },
        NOW
      )
    ).toBe(false);

    // Estados não apostáveis mesmo com kickoff futuro
    for (const status of ["IN_PROGRESS", "FINISHED", "POSTPONED", "CANCELED"] as const) {
      expect(
        isMatchBettable(
          { id: `m-${status}`, status, kickoffUtc: "2026-12-19T18:00:00.000Z" },
          NOW
        )
      ).toBe(false);
    }
  });

  it("handles canUserSubmitLate, canUserViewCompare, and shouldAutoCloseLateEntry", () => {
    const lockedRoundOpenLate = {
      status: "LOCKED" as const,
      lockTimeUtc: new Date("2026-12-19T12:25:00.000Z"),
      lateEntryOpen: true,
    };
    const lockedRoundClosedLate = {
      ...lockedRoundOpenLate,
      lateEntryOpen: false,
    };
    const mixedMatches = [
      { id: "m1", status: "FINISHED" as const, kickoffUtc: new Date("2026-12-19T12:30:00.000Z") },
      { id: "m2", status: "SCHEDULED" as const, kickoffUtc: new Date("2026-12-19T17:00:00.000Z") },
    ];
    const allStartedMatches = [
      { id: "m1", status: "FINISHED" as const, kickoffUtc: new Date("2026-12-19T12:30:00.000Z") },
      { id: "m2", status: "IN_PROGRESS" as const, kickoffUtc: new Date("2026-12-19T13:30:00.000Z") },
    ];

    // Ativo com jogos por começar
    expect(isLateEntryActive(lockedRoundOpenLate, mixedMatches, NOW)).toBe(true);
    expect(canUserSubmitLate(lockedRoundOpenLate, mixedMatches, false, NOW)).toBe(true);
    expect(canUserSubmitLate(lockedRoundOpenLate, mixedMatches, true, NOW)).toBe(false);

    // Comparar durante reabertura: quem não submeteu é bloqueado; quem submeteu vê
    expect(canUserViewCompare(lockedRoundOpenLate, mixedMatches, false, NOW)).toBe(false);
    expect(canUserViewCompare(lockedRoundOpenLate, mixedMatches, true, NOW)).toBe(true);

    // Quando fecha manualmente: todos veem Comparar, ninguém submete tardiamente
    expect(canUserSubmitLate(lockedRoundClosedLate, mixedMatches, false, NOW)).toBe(false);
    expect(canUserViewCompare(lockedRoundClosedLate, mixedMatches, false, NOW)).toBe(true);

    // Auto-fecho quando o último jogo por começar arranca
    expect(isLateEntryActive(lockedRoundOpenLate, allStartedMatches, NOW)).toBe(false);
    expect(shouldAutoCloseLateEntry(lockedRoundOpenLate, allStartedMatches, NOW)).toBe(true);
    expect(canUserViewCompare(lockedRoundOpenLate, allStartedMatches, false, NOW)).toBe(true);

    // Auto-fecho quando a jornada está FINISHED
    expect(
      shouldAutoCloseLateEntry(
        { ...lockedRoundOpenLate, status: "FINISHED" },
        mixedMatches,
        NOW
      )
    ).toBe(true);
  });

  it("strips other players' picks in serializeRoundForUser when late entry is active and user has not submitted", () => {
    const round = {
      id: "r1",
      roundNumber: 1,
      category: "DOMESTIC" as const,
      weekKey: "DOMESTIC-2026-12-18",
      status: "LOCKED" as const,
      lateEntryOpen: true,
      lockTimeUtc: new Date("2026-12-19T12:25:00.000Z"),
    };
    const matches = [
      {
        id: "m1",
        roundId: "r1",
        slotNumber: 1,
        isExactScore: false,
        espnEventId: "e1",
        leagueSlug: "por.1",
        homeTeam: "A",
        awayTeam: "B",
        homeLogo: null,
        awayLogo: null,
        kickoffUtc: new Date("2026-12-19T12:30:00.000Z"),
        status: "IN_PROGRESS" as const,
        homeScore90: 1,
        awayScore90: 0,
        manualOverride: false,
      },
      {
        id: "m2",
        roundId: "r1",
        slotNumber: 2,
        isExactScore: false,
        espnEventId: "e2",
        leagueSlug: "eng.1",
        homeTeam: "C",
        awayTeam: "D",
        homeLogo: null,
        awayLogo: null,
        kickoffUtc: new Date("2026-12-19T18:00:00.000Z"),
        status: "SCHEDULED" as const,
        homeScore90: null,
        awayScore90: null,
        manualOverride: false,
      },
    ];
    const allUsers = [
      { id: "u1", displayName: "Afonso", avatarColor: "#C8102E" },
      { id: "u2", displayName: "Rui", avatarColor: "#15803D" },
    ];
    const predictions = [
      {
        id: "p1",
        roundId: "r1",
        userId: "u1",
        submittedAt: new Date("2026-12-18T10:00:00.000Z"),
        updatedAt: new Date("2026-12-18T10:00:00.000Z"),
        totalPoints: 3,
      },
    ];
    const predictionItems = [
      {
        id: "pi1",
        predictionId: "p1",
        matchId: "m1",
        pick1: true,
        pickX: false,
        pick2: false,
        exactHome: null,
        exactAway: null,
        pointsEarned: 3,
      },
      {
        id: "pi2",
        predictionId: "p1",
        matchId: "m2",
        pick1: false,
        pickX: true,
        pick2: false,
        exactHome: null,
        exactAway: null,
        pointsEarned: 0,
      },
    ];

    // Rui (não submeteu) -> bloqueado, sem palpites de Afonso no JSON
    const ruiPayload = serializeRoundForUser({
      round,
      matches,
      allUsers,
      predictions,
      predictionItems,
      currentUserId: "u2",
      nowUtc: NOW,
    });
    expect(ruiPayload.canSubmitLate).toBe(true);
    expect(ruiPayload.compareBlockedReason).toBe("LATE_ENTRY_SUBMIT_REQUIRED");
    expect(ruiPayload.comparisonPredictions).toBeNull();
    expect(ruiPayload.bettableMatchIds).toEqual(["m2"]);
    expect(JSON.stringify(ruiPayload)).not.toContain('"pickX":true');
    expect(ruiPayload.participants.every((p) => p.totalPoints === null)).toBe(true);

    // Afonso (já submeteu) -> vê Comparar normalmente
    const afonsoPayload = serializeRoundForUser({
      round,
      matches,
      allUsers,
      predictions,
      predictionItems,
      currentUserId: "u1",
      nowUtc: NOW,
    });
    expect(afonsoPayload.canSubmitLate).toBe(false);
    expect(afonsoPayload.compareBlockedReason).toBeNull();
    expect(afonsoPayload.comparisonPredictions).toHaveLength(2);
    expect(afonsoPayload.participants.find((p) => p.userId === "u1")?.totalPoints).toBe(3);
  });

  it("validates partial late-entry slips (started match rejection, dupla cap, 15th match) and scores unbet matches as 0", () => {
    const allMatches = [
      { id: "m1", slotNumber: 1, isExactScore: false, status: "FINISHED" as const, kickoffUtc: "2026-12-19T12:30:00Z", homeScore90: 2, awayScore90: 0 },
      { id: "m2", slotNumber: 2, isExactScore: false, status: "SCHEDULED" as const, kickoffUtc: "2026-12-19T16:00:00Z", homeScore90: 1, awayScore90: 1 },
      { id: "m3", slotNumber: 3, isExactScore: false, status: "SCHEDULED" as const, kickoffUtc: "2026-12-19T18:00:00Z", homeScore90: 0, awayScore90: 1 },
      { id: "m4", slotNumber: 4, isExactScore: false, status: "SCHEDULED" as const, kickoffUtc: "2026-12-19T20:00:00Z", homeScore90: 3, awayScore90: 0 },
      { id: "m15", slotNumber: 15, isExactScore: true, status: "SCHEDULED" as const, kickoffUtc: "2026-12-19T21:00:00Z", homeScore90: 2, awayScore90: 1 },
    ];

    const bettable = getBettableMatches(allMatches, NOW);
    expect(bettable.map((m) => m.id)).toEqual(["m2", "m3", "m4", "m15"]);

    // Numa jornada de 15 jogos, maxDuplas mantém-se 2 (desde que haja >= 2 jogos 1X2 apostáveis)
    expect(getEffectiveLateEntryMaxDuplas(15, bettable)).toBe(2);
    // Se sobrar apenas 1 jogo 1X2 + 15.º jogo -> max 1 dupla
    expect(getEffectiveLateEntryMaxDuplas(15, [bettable[0], bettable[3]])).toBe(1);
    // Se sobrar apenas o 15.º jogo -> 0 duplas
    expect(getEffectiveLateEntryMaxDuplas(15, [bettable[3]])).toBe(0);

    const bettableRules = bettable.map((m) => ({
      matchId: m.id,
      slotNumber: m.slotNumber,
      isExactScore: m.isExactScore,
    }));

    // Boletim parcial válido com 2 duplas (2+2+3+5 = 12 pts) e m1 sem palpite (0 pts)
    const partialItems = [
      { matchId: "m2", pick1: true, pickX: true, pick2: false, exactHome: null, exactAway: null },
      { matchId: "m3", pick1: false, pickX: true, pick2: true, exactHome: null, exactAway: null },
      { matchId: "m4", pick1: true, pickX: false, pick2: false, exactHome: null, exactAway: null },
      { matchId: "m15", pick1: false, pickX: false, pick2: false, exactHome: 2, exactAway: 1 },
    ];
    const validRes = validatePredictionSlip(bettableRules, partialItems, {
      maxDuplasOverride: getEffectiveLateEntryMaxDuplas(15, bettable),
    });
    expect(validRes.valid).toBe(true);
    expect(validRes.warnings).toHaveLength(0);

    // Exceder limite de 2 duplas falha
    const tooManyDuplas = [
      ...partialItems.slice(0, 2),
      { matchId: "m4", pick1: true, pickX: true, pick2: false, exactHome: null, exactAway: null },
      partialItems[3],
    ];
    expect(
      validatePredictionSlip(bettableRules, tooManyDuplas, {
        maxDuplasOverride: getEffectiveLateEntryMaxDuplas(15, bettable),
      }).valid
    ).toBe(false);

    // Rejeita item de jogo já iniciado (m1 não está em bettableRules)
    expect(
      validatePredictionSlip(
        bettableRules,
        [
          { matchId: "m1", pick1: true, pickX: false, pick2: false, exactHome: null, exactAway: null },
          ...partialItems,
        ],
        { maxDuplasOverride: 2 }
      ).valid
    ).toBe(false);

    // Scoring de boletim parcial quando todos terminarem: m1 sem palpite vale 0
    const finishedMatches = allMatches.map((m) => ({
      ...m,
      status: "FINISHED" as const,
    }));
    const scored = scorePredictionSlip(
      finishedMatches,
      partialItems,
      DEFAULT_SCORING_RULES
    );
    expect(scored.totalPoints).toBe(12); // m1(0) + m2(2) + m3(2) + m4(3) + m15(5)
    expect(scored.itemResults.find((r) => r.matchId === "m1")?.pointsEarned).toBe(0);
  });
});
