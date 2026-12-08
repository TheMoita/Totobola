import { describe, expect, it, vi } from "vitest";
import {
  buildReminderPayload,
  isRoundInReminderWindow,
  selectUsersNeedingReminder,
} from "@/lib/domain/push-reminders";
import { sendSinglePush } from "@/lib/notifications/web-push";

describe("Web Push 2-hour reminders & dead subscription cleanup", () => {
  it("matches only OPEN rounds inside the [lockTime - 2h, lockTime) window", () => {
    const lockTimeUtc = new Date("2026-12-11T20:10:00Z");
    const openRound = { status: "OPEN", lockTimeUtc };

    // 2h30 before lock -> outside window
    expect(
      isRoundInReminderWindow(openRound, new Date("2026-12-11T17:40:00Z"))
    ).toBe(false);

    // Exactly 2h before lock -> inside window
    expect(
      isRoundInReminderWindow(openRound, new Date("2026-12-11T18:10:00Z"))
    ).toBe(true);

    // 1h45 before lock -> inside window
    expect(
      isRoundInReminderWindow(openRound, new Date("2026-12-11T18:25:00Z"))
    ).toBe(true);

    // At lockTimeUtc -> closed, must NOT send
    expect(
      isRoundInReminderWindow(openRound, new Date("2026-12-11T20:10:00Z"))
    ).toBe(false);

    // After lockTimeUtc -> closed, must NOT send
    expect(
      isRoundInReminderWindow(openRound, new Date("2026-12-11T21:00:00Z"))
    ).toBe(false);

    // Already LOCKED -> must NOT send
    expect(
      isRoundInReminderWindow(
        { status: "LOCKED", lockTimeUtc },
        new Date("2026-12-11T18:25:00Z")
      )
    ).toBe(false);
  });

  it("skips users who already submitted or were already reminded (idempotency)", () => {
    const allUserIds = ["u1", "u2", "u3"];
    const subscribedUserIds = ["u1", "u2", "u3"];

    // Run 1: u1 already submitted, u2 and u3 have not submitted yet
    const firstRunTargets = selectUsersNeedingReminder({
      allUserIds,
      submittedUserIds: ["u1"],
      alreadyRemindedUserIds: [],
      subscribedUserIds,
    });
    expect(firstRunTargets).toEqual(["u2", "u3"]);

    // Run 2 (15 min later): u2 and u3 already recorded in round_reminders -> empty
    const secondRunTargets = selectUsersNeedingReminder({
      allUserIds,
      submittedUserIds: ["u1"],
      alreadyRemindedUserIds: ["u2", "u3"],
      subscribedUserIds,
    });
    expect(secondRunTargets).toEqual([]);

    // Also skips users without any push subscription
    const noSubTargets = selectUsersNeedingReminder({
      allUserIds,
      submittedUserIds: ["u1"],
      alreadyRemindedUserIds: [],
      subscribedUserIds: ["u1", "u2"],
    });
    expect(noSubTargets).toEqual(["u2"]);
  });

  it("formats clear PT-PT notification payload with deduplicating tag", () => {
    const payload = buildReminderPayload({
      id: "round-42",
      roundNumber: 7,
      category: "EUROPEAN",
    });

    expect(payload).toEqual({
      title: "Totobola • Jornada 7 a fechar",
      body: "Faltam menos de 2 horas para fechar a jornada (Europeias). Submete o teu boletim!",
      url: "/",
      tag: "reminder-round-round-42",
    });
  });

  it("automatically deletes dead subscriptions on 410 Gone / 404 Not Found without throwing", async () => {
    const deletedEndpoints: string[] = [];
    const vapidConfig = {
      publicKey: "test-public-key",
      privateKey: "test-private-key",
      subject: "mailto:admin@exemplo.pt",
    };

    const goneSender = vi.fn().mockRejectedValueOnce(
      Object.assign(new Error("Gone"), { statusCode: 410 })
    );

    const res410 = await sendSinglePush(
      {
        endpoint: "https://push.example.com/sub-expired",
        p256dh: "p256dh-val",
        auth: "auth-val",
      },
      {
        title: "Teste",
        body: "Corpo",
        url: "/",
        tag: "tag-1",
      },
      {
        vapidConfig,
        sender: goneSender,
        onDeleteEndpoint: async (endpoint) => {
          deletedEndpoints.push(endpoint);
        },
      }
    );

    expect(res410.ok).toBe(false);
    expect(res410.expired).toBe(true);
    expect(res410.statusCode).toBe(410);
    expect(deletedEndpoints).toEqual(["https://push.example.com/sub-expired"]);

    // Transient 500 error does NOT delete subscription and does NOT throw
    const serverErrSender = vi.fn().mockRejectedValueOnce(
      Object.assign(new Error("Upstream 503"), { statusCode: 503 })
    );

    const res503 = await sendSinglePush(
      {
        endpoint: "https://push.example.com/sub-valid",
        p256dh: "p256dh-val",
        auth: "auth-val",
      },
      {
        title: "Teste",
        body: "Corpo",
        url: "/",
        tag: "tag-2",
      },
      {
        vapidConfig,
        sender: serverErrSender,
        onDeleteEndpoint: async (endpoint) => {
          deletedEndpoints.push(endpoint);
        },
      }
    );

    expect(res503.ok).toBe(false);
    expect(res503.expired).toBe(false);
    expect(res503.statusCode).toBe(503);
    expect(deletedEndpoints).toHaveLength(1);
  });
});
