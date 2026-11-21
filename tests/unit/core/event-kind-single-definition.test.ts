/**
 * `tests/unit/core/event-kind-single-definition` — `02` §8.1 and §8.5: `EventKind` and its
 * payload map are declared once, in `core/events`, and that declaration is the
 * transcription of the `02` §8.2 catalogue. No second catalogue exists anywhere.
 *
 * Three checks, each failing on its own defect:
 * - exactly one `type EventKind` and one `interface EventPayload` in `src/`;
 * - the union's members equal the catalogue's rows, both directions (a kind in the code
 *   with no row, or a row with no kind — including the five `Round*` kinds);
 * - every member has a payload declaration, and the round kinds are lane S (R-19.2).
 *
 * The catalogue is read from the design document on disk, not hand-typed here, so
 * deleting a `Round*` member from the code fails against the rows the design still has.
 */

import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { LANE_D_EVENTS } from "@/core/events";

const EVENTS_SOURCE = readFileSync("src/core/events/index.ts", "utf8");
const SIM_DOC = readFileSync("docs/design/02-simulation.md", "utf8");

/** The five round event kinds (R-19.2, R-19.10), in `02` §8.2's order. */
const ROUND_KINDS = [
  "RoundStarted",
  "RoundEventStarted",
  "RoundEventEnded",
  "RoundCleared",
  "RoundChoiceOffered",
] as const;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

/** The members of `export type EventKind = | "A" | "B" …;` in `core/events`. */
function eventKindMembers(): string[] {
  const match = EVENTS_SOURCE.match(/export type EventKind =([\s\S]*?);/);
  if (match === null) throw new Error("`export type EventKind` not found in core/events");
  return [...match[1]!.matchAll(/\|\s*"([A-Za-z]+)"/g)].map((m) => m[1]!);
}

/** The live event names in `02` §8.2's catalogue tables (first column, backticked). */
function catalogueRows(): string[] {
  return catalogueRowsWhere(false);
}

/** The rows the frozen catalogue keeps but marks **Retired** (R-15.15): never an `EventKind`. */
function retiredRows(): string[] {
  return catalogueRowsWhere(true);
}

function catalogueRowsWhere(retired: boolean): string[] {
  const start = SIM_DOC.indexOf("### 8.2 ");
  const end = SIM_DOC.indexOf("### 8.3 ");
  if (start < 0 || end < 0) throw new Error("02 §8.2 not found");
  return [...SIM_DOC.slice(start, end).matchAll(/^\| `([A-Z][A-Za-z]+)` \| (\*\*Retired\*\*)?/gm)]
    .filter((m) => (m[2] !== undefined) === retired)
    .map((m) => m[1]!);
}

describe("02 §8.1/§8.5: EventKind has one definition", () => {
  it("declares `type EventKind` and `interface EventPayload` exactly once in src/, in core/events", () => {
    const kindSites: string[] = [];
    const payloadSites: string[] = [];
    for (const file of sourceFiles("src")) {
      const text = readFileSync(file, "utf8");
      if (/\b(?:type|interface)\s+EventKind\b/.test(text)) kindSites.push(file);
      if (/\binterface\s+EventPayload\b/.test(text)) payloadSites.push(file);
    }
    expect(kindSites).toEqual(["src/core/events/index.ts"]);
    expect(payloadSites).toEqual(["src/core/events/index.ts"]);
  });
});

describe("02 §8.2: the catalogue and EventKind agree", () => {
  it("parses a non-vacuous number of members and rows", () => {
    expect(eventKindMembers().length).toBeGreaterThanOrEqual(45);
    expect(catalogueRows().length).toBeGreaterThanOrEqual(45);
  });

  it("every catalogue row is an EventKind member, and the reverse", () => {
    expect([...eventKindMembers()].sort()).toEqual([...catalogueRows()].sort());
  });

  it("R-15.15: a retired catalogue row is no EventKind member", () => {
    expect(retiredRows()).toEqual(["MetaUpgradePurchased"]);
    for (const kind of retiredRows()) expect(eventKindMembers()).not.toContain(kind);
  });

  it("has no duplicate member", () => {
    const members = eventKindMembers();
    expect(new Set(members).size).toBe(members.length);
  });

  it("declares a payload for every member", () => {
    const body = EVENTS_SOURCE.slice(EVENTS_SOURCE.indexOf("export interface EventPayload"));
    for (const kind of eventKindMembers()) {
      expect(body, `${kind} has no payload declaration in EventPayload`).toMatch(
        new RegExp(String.raw`\b${kind}\s*:\s*\{`),
      );
    }
  });

  it.each(ROUND_KINDS)("R-19.2: %s is a catalogue event and a lane-S event", (kind) => {
    expect(eventKindMembers()).toContain(kind);
    expect(catalogueRows()).toContain(kind);
    expect(LANE_D_EVENTS as readonly string[]).not.toContain(kind);
  });
});
