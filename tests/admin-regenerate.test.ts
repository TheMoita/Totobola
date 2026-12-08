import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth";

const mockRequireAdminUser = vi.fn();
const mockGenerateRound = vi.fn();
const mockBatch = vi.fn();
const mockInsertValues = vi.fn();

let mockRoundRow: {
  id: string;
  roundNumber: number;
  category: "DOMESTIC" | "EUROPEAN";
  status: "OPEN" | "LOCKED" | "FINISHED";
  lockTimeUtc: Date;
} | null = null;
let mockPredictionRows: Array<{ id: string }> = [];
let selectCallCount = 0;

vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return {
    ...actual,
    requireAdminUser: () => mockRequireAdminUser(),
  };
});

vi.mock("@/lib/services/round-service", () => ({
  generateRoundForCategory: (...args: unknown[]) => mockGenerateRound(...args),
}));

vi.mock("@/db", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: () => {
          selectCallCount += 1;
          if (selectCallCount === 1) {
            return {
              limit: async () => (mockRoundRow ? [mockRoundRow] : []),
            };
          }
          return Promise.resolve(mockPredictionRows);
        },
      }),
    }),
    delete: () => ({
      where: (arg: unknown) => ({ deletedWhere: arg }),
    }),
    batch: (ops: unknown[]) => mockBatch(ops),
    insert: () => ({
      values: (val: unknown) => mockInsertValues(val),
    }),
  }),
}));

import { POST as regeneratePost } from "@/app/api/admin/rounds/[id]/regenerate/route";

describe("POST /api/admin/rounds/[id]/regenerate", () => {
  beforeEach(() => {
    selectCallCount = 0;
    mockRoundRow = null;
    mockPredictionRows = [];
    mockRequireAdminUser.mockReset();
    mockGenerateRound.mockReset();
    mockBatch.mockReset();
    mockInsertValues.mockReset();

    mockRequireAdminUser.mockResolvedValue({
      id: "admin-1",
      email: "admin@exemplo.pt",
      displayName: "Admin",
      avatarColor: "#C8102E",
      isAdmin: true,
    });
    mockBatch.mockResolvedValue([]);
    mockInsertValues.mockResolvedValue(undefined);
  });

  it("rejects non-admin or unauthenticated callers", async () => {
    mockRequireAdminUser.mockRejectedValueOnce(
      new AuthError("Acesso restrito ao administrador.", 403)
    );

    const res = await regeneratePost(
      new Request("https://example.com/api/admin/rounds/r1/regenerate", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "r1" }) }
    );
    expect(res.status).toBe(403);
    expect(mockBatch).not.toHaveBeenCalled();
  });

  it("blocks LOCKED and FINISHED rounds (and past lockTimeUtc) without deleting anything", async () => {
    const futureLock = new Date(Date.now() + 3600_000);

    for (const status of ["LOCKED", "FINISHED"] as const) {
      selectCallCount = 0;
      mockRoundRow = {
        id: "r1",
        roundNumber: 1,
        category: "DOMESTIC",
        status,
        lockTimeUtc: futureLock,
      };
      const res = await regeneratePost(
        new Request("https://example.com/api/admin/rounds/r1/regenerate", {
          method: "POST",
        }),
        { params: Promise.resolve({ id: "r1" }) }
      );
      expect(res.status).toBe(409);
      expect(mockBatch).not.toHaveBeenCalled();
    }

    // Even if DB status is OPEN, past lockTimeUtc is blocked
    selectCallCount = 0;
    mockRoundRow = {
      id: "r1",
      roundNumber: 1,
      category: "DOMESTIC",
      status: "OPEN",
      lockTimeUtc: new Date(Date.now() - 60_000),
    };
    const pastLockRes = await regeneratePost(
      new Request("https://example.com/api/admin/rounds/r1/regenerate", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "r1" }) }
    );
    expect(pastLockRes.status).toBe(409);
    expect(mockBatch).not.toHaveBeenCalled();
  });

  it("atomically deletes an OPEN round and its predictions via db.batch and regenerates it", async () => {
    mockRoundRow = {
      id: "r1",
      roundNumber: 2,
      category: "DOMESTIC",
      status: "OPEN",
      lockTimeUtc: new Date(Date.now() + 3600_000),
    };
    mockPredictionRows = [{ id: "p-1" }, { id: "p-2" }];
    mockGenerateRound.mockResolvedValueOnce({
      created: true,
      roundId: "r2",
      roundNumber: 2,
      weekKey: "DOMESTIC-2026-12-11",
      totalMatches: 15,
    });

    const res = await regeneratePost(
      new Request("https://example.com/api/admin/rounds/r1/regenerate", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "r1" }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      deletedPredictionsCount: 2,
      created: true,
      roundNumber: 2,
      totalMatches: 15,
    });

    // 5 deletes in atomic batch: prediction_items, predictions, round_reminders, matches, rounds
    expect(mockBatch).toHaveBeenCalledTimes(1);
    expect(mockBatch.mock.calls[0][0]).toHaveLength(5);
    expect(mockGenerateRound).toHaveBeenCalledWith(
      "DOMESTIC",
      expect.objectContaining({ jobName: "admin-regenerate" })
    );
  });
});
