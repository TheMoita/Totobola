import { and, eq, inArray } from "drizzle-orm";
import {
  sendNotification,
  type PushSubscription as WebPushSubscription,
  type RequestOptions,
} from "web-push";
import { getDb } from "@/db";
import {
  predictions,
  pushSubscriptions,
  roundReminders,
  rounds,
  syncLogs,
  users,
} from "@/db/schema";
import {
  buildReminderPayload,
  isRoundInReminderWindow,
  REMINDER_TYPE_2H,
  selectUsersNeedingReminder,
  type PushNotificationPayload,
} from "@/lib/domain/push-reminders";

const PUSH_TIMEOUT_MS = 4000;

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SinglePushResult {
  ok: boolean;
  expired: boolean;
  statusCode: number | null;
  error: string | null;
}

export type PushSenderFn = (
  subscription: WebPushSubscription,
  payload?: string | Buffer | null,
  options?: RequestOptions
) => Promise<unknown>;

export function getVapidConfig(): VapidConfig | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:admin@totobola.local";

  if (!publicKey || !privateKey) {
    return null;
  }

  return { publicKey, privateKey, subject };
}

export function isVapidConfigured(): boolean {
  return getVapidConfig() !== null;
}

async function deleteExpiredEndpointFromDb(endpoint: string): Promise<void> {
  const db = getDb();
  await db
    .delete(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, endpoint));
}

export async function sendSinglePush(
  subscription: StoredPushSubscription,
  payload: PushNotificationPayload,
  options?: {
    timeoutMs?: number;
    vapidConfig?: VapidConfig | null;
    sender?: PushSenderFn;
    onDeleteEndpoint?: (endpoint: string) => Promise<void>;
  }
): Promise<SinglePushResult> {
  const vapid =
    options?.vapidConfig !== undefined ? options.vapidConfig : getVapidConfig();

  if (!vapid) {
    return {
      ok: false,
      expired: false,
      statusCode: null,
      error: "Chaves VAPID não configuradas.",
    };
  }

  const sender = options?.sender ?? sendNotification;
  const deleteEndpoint =
    options?.onDeleteEndpoint ?? deleteExpiredEndpointFromDb;

  try {
    await sender(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      },
      JSON.stringify(payload),
      {
        vapidDetails: vapid,
        TTL: 3600,
        timeout: options?.timeoutMs ?? PUSH_TIMEOUT_MS,
      }
    );

    return {
      ok: true,
      expired: false,
      statusCode: 201,
      error: null,
    };
  } catch (err) {
    const statusCode =
      typeof (err as { statusCode?: unknown })?.statusCode === "number"
        ? (err as { statusCode: number }).statusCode
        : null;
    const message =
      err instanceof Error ? err.message : "Erro ao enviar notificação push.";

    const expired = statusCode === 404 || statusCode === 410;
    if (expired) {
      await deleteEndpoint(subscription.endpoint).catch((delErr) => {
        console.error("Erro ao limpar subscrição expirada:", delErr);
      });
    }

    return {
      ok: false,
      expired,
      statusCode,
      error: message,
    };
  }
}

export async function sendPushToUser(
  userId: string,
  payload: PushNotificationPayload
): Promise<{
  sentCount: number;
  failedCount: number;
  expiredCount: number;
  totalDevices: number;
}> {
  const db = getDb();
  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));

  if (subs.length === 0) {
    return {
      sentCount: 0,
      failedCount: 0,
      expiredCount: 0,
      totalDevices: 0,
    };
  }

  const settled = await Promise.allSettled(
    subs.map((sub) =>
      sendSinglePush(
        {
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
        payload
      )
    )
  );

  let sentCount = 0;
  let failedCount = 0;
  let expiredCount = 0;

  for (const outcome of settled) {
    if (outcome.status === "fulfilled" && outcome.value.ok) {
      sentCount += 1;
    } else {
      failedCount += 1;
      if (outcome.status === "fulfilled" && outcome.value.expired) {
        expiredCount += 1;
      }
    }
  }

  return {
    sentCount,
    failedCount,
    expiredCount,
    totalDevices: subs.length,
  };
}

export async function processPendingRoundReminders(
  nowUtc: Date = new Date()
): Promise<{
  remindersSkipped: boolean;
  remindersSent: number;
  errors: string[];
}> {
  if (!isVapidConfigured()) {
    return {
      remindersSkipped: true,
      remindersSent: 0,
      errors: [],
    };
  }

  const db = getDb();
  const openRounds = await db
    .select()
    .from(rounds)
    .where(eq(rounds.status, "OPEN"));

  const roundsInWindow = openRounds.filter((r) =>
    isRoundInReminderWindow(r, nowUtc)
  );

  if (roundsInWindow.length === 0) {
    return {
      remindersSkipped: false,
      remindersSent: 0,
      errors: [],
    };
  }

  const allUsers = await db.select({ id: users.id }).from(users);
  const allUserIds = allUsers.map((u) => u.id);

  if (allUserIds.length === 0) {
    return {
      remindersSkipped: false,
      remindersSent: 0,
      errors: [],
    };
  }

  const allSubs = await db.select().from(pushSubscriptions);
  const subsByUserId = new Map<string, StoredPushSubscription[]>();
  for (const sub of allSubs) {
    const list = subsByUserId.get(sub.userId) ?? [];
    list.push({
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
    });
    subsByUserId.set(sub.userId, list);
  }

  if (subsByUserId.size === 0) {
    return {
      remindersSkipped: false,
      remindersSent: 0,
      errors: [],
    };
  }

  const roundIds = roundsInWindow.map((r) => r.id);
  const [roundPredictions, existingReminders] = await Promise.all([
    db
      .select({ roundId: predictions.roundId, userId: predictions.userId })
      .from(predictions)
      .where(inArray(predictions.roundId, roundIds)),
    db
      .select({
        roundId: roundReminders.roundId,
        userId: roundReminders.userId,
      })
      .from(roundReminders)
      .where(
        and(
          inArray(roundReminders.roundId, roundIds),
          eq(roundReminders.reminderType, REMINDER_TYPE_2H)
        )
      ),
  ]);

  let remindersSent = 0;
  const errors: string[] = [];

  for (const round of roundsInWindow) {
    const submittedUserIds = roundPredictions
      .filter((p) => p.roundId === round.id)
      .map((p) => p.userId);
    const alreadyRemindedUserIds = existingReminders
      .filter((r) => r.roundId === round.id)
      .map((r) => r.userId);

    const targetUserIds = selectUsersNeedingReminder({
      allUserIds,
      submittedUserIds,
      alreadyRemindedUserIds,
      subscribedUserIds: subsByUserId.keys(),
    });

    if (targetUserIds.length === 0) continue;

    const payload = buildReminderPayload(round);

    const userResults = await Promise.allSettled(
      targetUserIds.map(async (userId) => {
        const userSubs = subsByUserId.get(userId) ?? [];
        const deviceResults = await Promise.allSettled(
          userSubs.map((sub) => sendSinglePush(sub, payload))
        );

        let delivered = false;
        for (const res of deviceResults) {
          if (res.status === "fulfilled" && res.value.ok) {
            delivered = true;
          } else if (res.status === "fulfilled" && res.value.error && !res.value.expired) {
            errors.push(`${round.weekKey}: ${res.value.error}`);
          } else if (res.status === "rejected") {
            errors.push(
              res.reason instanceof Error
                ? res.reason.message
                : String(res.reason)
            );
          }
        }

        if (delivered) {
          await db
            .insert(roundReminders)
            .values({
              roundId: round.id,
              userId,
              reminderType: REMINDER_TYPE_2H,
            })
            .onConflictDoNothing();
          return true;
        }
        return false;
      })
    );

    for (const outcome of userResults) {
      if (outcome.status === "fulfilled" && outcome.value) {
        remindersSent += 1;
      }
    }
  }

  if (errors.length > 0) {
    await db
      .insert(syncLogs)
      .values({
        jobName: "cron-push-reminders",
        status: "warning",
        details: `Lembretes push com avisos (${remindersSent} enviados): ${errors.slice(0, 3).join(" | ")}`,
      })
      .catch((logErr) => {
        console.error("Erro ao gravar sync_logs para push reminders:", logErr);
      });
  }

  return {
    remindersSkipped: false,
    remindersSent,
    errors,
  };
}
