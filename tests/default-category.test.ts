import { describe, expect, it } from "vitest";
import {
  selectDefaultCategory,
  type RoundCategoryCandidate,
} from "@/lib/default-category";

function round(
  status: RoundCategoryCandidate["status"],
  lockTimeUtc: string
): RoundCategoryCandidate {
  return { status, lockTimeUtc };
}

describe("selectDefaultCategory", () => {
  const now = new Date("2026-12-09T12:00:00Z");

  it("picks whichever OPEN round closes earliest when both are open", () => {
    // European closes tomorrow (10 Dec), Domestic closes Saturday (12 Dec)
    expect(
      selectDefaultCategory(
        round("OPEN", "2026-12-12T17:00:00Z"),
        round("OPEN", "2026-12-10T17:00:00Z"),
        now
      )
    ).toBe("EUROPEAN");

    // Domestic closes earlier than European
    expect(
      selectDefaultCategory(
        round("OPEN", "2026-12-11T19:00:00Z"),
        round("OPEN", "2026-12-15T19:00:00Z"),
        now
      )
    ).toBe("DOMESTIC");

    // Exact tie prefers DOMESTIC
    expect(
      selectDefaultCategory(
        round("OPEN", "2026-12-12T17:00:00Z"),
        round("OPEN", "2026-12-12T17:00:00Z"),
        now
      )
    ).toBe("DOMESTIC");
  });

  it("picks the only open round when the other is locked, finished, or missing", () => {
    expect(
      selectDefaultCategory(
        round("LOCKED", "2026-12-08T17:00:00Z"),
        round("OPEN", "2026-12-10T17:00:00Z"),
        now
      )
    ).toBe("EUROPEAN");

    expect(
      selectDefaultCategory(
        null,
        round("OPEN", "2026-12-10T17:00:00Z"),
        now
      )
    ).toBe("EUROPEAN");

    expect(
      selectDefaultCategory(
        round("OPEN", "2026-12-12T17:00:00Z"),
        round("FINISHED", "2026-12-08T20:00:00Z"),
        now
      )
    ).toBe("DOMESTIC");

    expect(
      selectDefaultCategory(
        round("OPEN", "2026-12-12T17:00:00Z"),
        null,
        now
      )
    ).toBe("DOMESTIC");
  });

  it("prioritizes LOCKED rounds when neither is open and picks most recent lockTimeUtc if both locked", () => {
    // Neither open, only European locked
    expect(
      selectDefaultCategory(
        round("FINISHED", "2026-12-06T20:00:00Z"),
        round("LOCKED", "2026-12-08T19:00:00Z"),
        now
      )
    ).toBe("EUROPEAN");

    // Neither open, only Domestic locked (even if status still OPEN but lockTimeUtc <= now)
    expect(
      selectDefaultCategory(
        round("OPEN", "2026-12-09T11:30:00Z"),
        round("FINISHED", "2026-12-08T19:00:00Z"),
        now
      )
    ).toBe("DOMESTIC");

    // Both locked -> pick most recent lockTimeUtc
    expect(
      selectDefaultCategory(
        round("LOCKED", "2026-12-07T18:00:00Z"),
        round("LOCKED", "2026-12-09T11:00:00Z"),
        now
      )
    ).toBe("EUROPEAN");

    expect(
      selectDefaultCategory(
        round("LOCKED", "2026-12-09T11:00:00Z"),
        round("LOCKED", "2026-12-08T19:00:00Z"),
        now
      )
    ).toBe("DOMESTIC");
  });

  it("picks most recent FINISHED round when both are finished, and falls back to DOMESTIC when both are null", () => {
    expect(
      selectDefaultCategory(
        round("FINISHED", "2026-12-06T18:00:00Z"),
        round("FINISHED", "2026-12-08T19:00:00Z"),
        now
      )
    ).toBe("EUROPEAN");

    expect(
      selectDefaultCategory(
        round("FINISHED", "2026-12-09T10:00:00Z"),
        round("FINISHED", "2026-12-08T19:00:00Z"),
        now
      )
    ).toBe("DOMESTIC");

    expect(
      selectDefaultCategory(
        round("FINISHED", "2026-12-08T19:00:00Z"),
        round("FINISHED", "2026-12-08T19:00:00Z"),
        now
      )
    ).toBe("DOMESTIC");

    expect(selectDefaultCategory(null, null, now)).toBe("DOMESTIC");
    expect(selectDefaultCategory(undefined, undefined, now)).toBe("DOMESTIC");
  });
});
