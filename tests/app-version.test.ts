import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getVersion } from "@/app/api/version/route";
import {
  isNewerVersionAvailable,
  resolveAppVersion,
  shouldRunVersionCheck,
  VERSION_CHECK_THROTTLE_MS,
} from "@/lib/domain/app-version";

describe("PWA App Version Detection & Throttle", () => {
  const originalVercelSha = process.env.VERCEL_GIT_COMMIT_SHA;
  const originalPublicVersion = process.env.NEXT_PUBLIC_APP_VERSION;

  beforeEach(() => {
    delete process.env.VERCEL_GIT_COMMIT_SHA;
    delete process.env.NEXT_PUBLIC_APP_VERSION;
  });

  afterEach(() => {
    if (originalVercelSha === undefined) {
      delete process.env.VERCEL_GIT_COMMIT_SHA;
    } else {
      process.env.VERCEL_GIT_COMMIT_SHA = originalVercelSha;
    }
    if (originalPublicVersion === undefined) {
      delete process.env.NEXT_PUBLIC_APP_VERSION;
    } else {
      process.env.NEXT_PUBLIC_APP_VERSION = originalPublicVersion;
    }
  });

  it("resolves version with VERCEL_GIT_COMMIT_SHA > NEXT_PUBLIC_APP_VERSION > dev", () => {
    expect(resolveAppVersion({})).toBe("dev");
    expect(
      resolveAppVersion({ NEXT_PUBLIC_APP_VERSION: "v1.0.0" })
    ).toBe("v1.0.0");
    expect(
      resolveAppVersion({
        VERCEL_GIT_COMMIT_SHA: "abc1234",
        NEXT_PUBLIC_APP_VERSION: "v1.0.0",
      })
    ).toBe("abc1234");
  });

  it("ignores 'dev' versions and detects SHA differences accurately", () => {
    expect(isNewerVersionAvailable("dev", "abc1234")).toBe(false);
    expect(isNewerVersionAvailable("abc1234", "dev")).toBe(false);
    expect(isNewerVersionAvailable(undefined, "abc1234")).toBe(false);
    expect(isNewerVersionAvailable("abc1234", "abc1234")).toBe(false);
    expect(isNewerVersionAvailable("abc1234", "def5678")).toBe(true);
  });

  it("enforces 60-second throttle between automatic visibility checks", () => {
    expect(VERSION_CHECK_THROTTLE_MS).toBe(60_000);
    expect(shouldRunVersionCheck(null, 1_000_000)).toBe(true);
    expect(shouldRunVersionCheck(1_000_000, 1_030_000)).toBe(false);
    expect(shouldRunVersionCheck(1_000_000, 1_059_999)).toBe(false);
    expect(shouldRunVersionCheck(1_000_000, 1_060_000)).toBe(true);
  });

  it("GET /api/version returns current version with Cache-Control: no-store, max-age=0", async () => {
    process.env.VERCEL_GIT_COMMIT_SHA = "sha-deploy-999";
    const res = await getVersion();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store, max-age=0");
    const body = await res.json();
    expect(body).toEqual({ version: "sha-deploy-999" });
  });
});
