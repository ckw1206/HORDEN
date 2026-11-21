/**
 * `tests/unit/sim/hash/design-hash-transcription` — a **machine reader for the
 * design documents' hash-field lists** (`AGENTS.md` §1: the design is the source
 * of truth; the transcription conforms).
 *
 * **Why this exists (review, H-1, High).** The guard lineage is
 * `design doc → DESIGN_* transcription → HASHED_FIELDS/WORLD_FIELD_PLACEMENT →
 * the fold`. Every link was checked **except the first**: the `DESIGN_*` literals
 * in `hashed-coverage.test.ts` are hand-typed from the design, and nothing read
 * the design. So the reproduced attack — drop `regen` from the manifest, drop it
 * from the transcription too (the two agree by construction), delete its mutator,
 * regenerate the tape — left every gate green with a design-mandated hash input
 * unfolded. A transcription that is edited by the same party it transcribes is a
 * second copy, not an independent reference.
 *
 * **The only shape that closes the class** is a reader where the reference (the
 * design text on disk) is **not authored by the party being checked**. This
 * module parses the design's own lists; the test compares the manifest against
 * what the design *actually says*, not against a literal someone can edit in
 * lockstep.
 *
 * **Scope — declared, and asserted by a test.** This is not a general markdown
 * parser. It reads exactly five lists, each in one documented shape:
 *  1. `02` §7.4.1's per-store table (the `=hashed` field lists) — the row shape
 *     `| \`Store\` | **Yes** — <spec> | <reason> |` / `| \`Store\` | **No** | ... |`.
 *  2. `R-16.5`'s stream list — "the five gameplay RNG stream states (indices
 *     0–3 and 5)", whose names come from `R-16.1`'s index table in `01-core-rules.md`.
 *  3. `02` §7.4 step 5's five explicitly backticked stream names.
 *  4. `02` §2.2's `World` member table — the row shape `| \`member\` | \`Type\` | … |`.
 *  5. `02` §7.4 step 3's run sub-fields — the session-phase enum (mapped from the
 *     `R-1.14` cross-reference) followed by the backticked `runTimeS`, `outcome`
 *     and `regionIndex`.
 *
 * **Which lists are machine-read is asserted, not commented.** `READER_COVERAGE`
 * records every list bound to a parser, and a test in
 * `design-transcription.test.ts` asserts it — so a list that silently drops out
 * of the reader fails the suite rather than quietly checking less (`AGENTS.md` §3:
 * a comment is not a check).
 *
 * **`all fields` resolution.** `02` §7.4.1 resolves "all fields" and a bare
 * "`**Yes**`" against §4.4's inline field declaration for that store —
 * `| \`Health\` (health, maxHealth, shield, shieldMax, regen) | **SoA** | ... |`.
 * That is where `regen` is named, so the reader catches the reproduced attack
 * without a hand-typed list anywhere in the chain.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Absolute path to a design document, resolved from this file's location. */
export function designDocPath(relative: string): string {
  return fileURLToPath(new URL(`../../../../docs/design/${relative}`, import.meta.url));
}

export function readDesignDoc(relative: string): string {
  return readFileSync(designDocPath(relative), "utf8");
}

/**
 * Slice `doc` from the heading line matching `startPattern` up to the next
 * heading at the same or a higher level (fewer-or-equal leading `#`). Scoping the
 * parsers this way is what keeps the store-row regex off every other markdown
 * table in the document (events, session phases, …). Returns `null` if the
 * heading is absent, so a renamed section fails loudly.
 */
export function sliceSection(doc: string, startPattern: RegExp): string | null {
  const lines = doc.split("\n");
  const start = lines.findIndex((line) => startPattern.test(line));
  if (start === -1) return null;
  const level = /^#+/.exec(lines[start]!)?.[0].length ?? 0;
  const end = lines.findIndex(
    (line, index) =>
      index > start && /^#+ /.test(line) && (/^#+/.exec(line)?.[0].length ?? 0) <= level,
  );
  return lines.slice(start, end === -1 ? lines.length : end).join("\n");
}

/**
 * Slice `doc` from the `**R-<id> …` rule heading to the next `**R-<n>.` heading
 * (rule texts are bold paragraphs, not `#` headings). Returns `null` if absent.
 */
export function sliceRule(doc: string, id: string): string | null {
  const lines = doc.split("\n");
  const start = lines.findIndex(
    (line) => line.startsWith(`**${id} `) || line.startsWith(`**${id}—`),
  );
  if (start === -1) return null;
  const end = lines.findIndex((line, index) => index > start && /^\*\*R-\d+\.\d+ /.test(line));
  return lines.slice(start, end === -1 ? lines.length : end).join("\n");
}

/**
 * `02` §4.4's per-store field declaration, store name → declared field names.
 * The shape is `| \`Store\` (f1, f2, …) | **SoA**|**AoS** | … |`; a store whose
 * declaration has no parenthesised field list (e.g. `StatusEffects`, which the
 * design describes as an inline array) yields `[]` and is handled by the caller.
 */
export function parseStoreFieldDeclarations(simDoc: string): Map<string, string[]> {
  const section = sliceSection(simDoc, /^### 4\.4 /);
  if (section === null) throw new Error("02 §4.4 heading not found");
  const declarations = new Map<string, string[]>();
  const row = /^\|\s*`([A-Za-z0-9_]+)`(?:\s*\(([^)]*)\))?\s*\|/gm;
  for (const match of section.matchAll(row)) {
    const store = match[1]!;
    const fields = (match[2] ?? "")
      .split(",")
      .map((field) => field.trim())
      .filter((field) => field.length > 0);
    declarations.set(store, fields);
  }
  return declarations;
}

/** One `02` §7.4.1 row: the store, its raw "Hashed?" cell, and the row text. */
export interface StoreHashDecision {
  readonly store: string;
  readonly hashedCell: string;
}

/**
 * Parse `02` §7.4.1's store-by-store table. Every row whose first column is a
 * backticked name is one store decision.
 */
export function parseStoreHashDecisions(simDoc: string): StoreHashDecision[] {
  const section = sliceSection(simDoc, /^#### 7\.4\.1 /);
  if (section === null) throw new Error("02 §7.4.1 heading not found");
  const rows: StoreHashDecision[] = [];
  const row = /^\|\s*`([A-Za-z0-9_]+)`\s*\|\s*(.+?)\s*\|/gm;
  for (const match of section.matchAll(row)) {
    rows.push({ store: match[1]!, hashedCell: match[2]! });
  }
  return rows;
}

/**
 * Names `02` §7.4.1 uses in a middle cell that are **not** literal field
 * identifiers but a cross-reference to a shape §4.4 declares. Each is mapped to
 * the manifest's field name(s); the mapping is explicit so an unmapped prose
 * token fails loudly rather than being dropped silently.
 */
const HASHED_CELL_ALIASES: Readonly<Record<string, readonly string[]>> = {
  // `Boss` row: "**Yes** — FSM state, `phaseIndex`, `moveIndex`, `telegraphPhase`".
  "FSM state": ["phaseFsmState"],
  // `StatusEffects` row: "**Yes** — the instance array and count, `stunUntilTick`, …".
  "the instance array and count": ["instances", "count"],
};

const YES_MARKER = "**Yes**";
const NO_MARKER = "**No**";

/**
 * Resolve one `02` §7.4.1 middle cell to the field names the design mandates as
 * hashed. Returns `null` for a malformed cell, so the caller can assert every
 * row resolved (an unparsed row must not silently become "no fields hashed").
 *
 *  - `**No**` → `[]` (the design's deliberate exclusion).
 *  - `**Yes**` with no em-dash spec, or `all fields` → every field §4.4 declares
 *    for that store.
 *  - Otherwise: backticked field names, plus any alias token, in cell order.
 */
export function resolveHashedCell(
  cell: string,
  declaredFields: readonly string[],
): string[] | null {
  if (cell.includes(NO_MARKER)) return [];
  if (!cell.includes(YES_MARKER)) return null;

  const spec = cell.split("—").slice(1).join("—").trim();
  if (spec.length === 0 || /^all fields$/i.test(spec)) return [...declaredFields];

  const resolved: string[] = [];
  for (const alias of Object.keys(HASHED_CELL_ALIASES)) {
    if (spec.includes(alias)) resolved.push(...HASHED_CELL_ALIASES[alias]!);
  }
  for (const match of spec.matchAll(/`([A-Za-z0-9_]+)`/g)) resolved.push(match[1]!);
  return resolved;
}

/** The store → design-mandated `=hashed` field set, parsed from `02` §7.4.1. */
export interface DesignHashedStores {
  readonly stores: Map<string, string[]>;
  /** Rows the reader could not resolve, with the offending cell — asserted empty. */
  readonly unresolved: { store: string; cell: string }[];
}

export function parseDesignHashedStores(simDoc: string): DesignHashedStores {
  const declared = parseStoreFieldDeclarations(simDoc);
  const stores = new Map<string, string[]>();
  const unresolved: { store: string; cell: string }[] = [];
  for (const { store, hashedCell } of parseStoreHashDecisions(simDoc)) {
    const fields = resolveHashedCell(hashedCell, declared.get(store) ?? []);
    if (fields === null) {
      unresolved.push({ store, cell: hashedCell });
      continue;
    }
    stores.set(store, fields);
  }
  return { stores, unresolved };
}

/**
 * Parse `R-16.5`'s stream list. R-16.5 says "the five gameplay RNG stream states
 * (indices 0–3 and 5)" and excludes `STREAM_COSMETIC`; the *names* are `R-16.1`'s
 * index table in `01-core-rules.md`. This reads that table and returns the
 * entries whose index the R-16.5 range, or its trailing "and N" index, includes,
 * in index order.
 *
 * Returns `null` if the R-16.5 sentence's index range cannot be read, so a
 * reworded rule fails loudly instead of yielding an empty list.
 */
export function parseR165StreamList(coreDoc: string): string[] | null {
  const rule = sliceRule(coreDoc, "R-16.5");
  if (rule === null) return null;
  const range = rule.match(/indices\s+(\d+)\s*[–-]\s*(\d+)((?:\s*(?:,|and)\s+\d+)*)/);
  if (range === null) return null;
  const [, loRaw, hiRaw, extraRaw] = range;
  const lo = Number(loRaw);
  const hi = Number(hiRaw);
  const extra = [...(extraRaw ?? "").matchAll(/\d+/g)].map((match) => Number(match[0]));

  // R-16.5 defers the names to R-16.1's index table.
  const section = sliceRule(coreDoc, "R-16.1");
  if (section === null) return null;
  const entries: { index: number; name: string }[] = [];
  const row = /^\|\s*(\d+)\s*\|\s*`([A-Z_]+)`\s*\|/gm;
  for (const match of section.matchAll(row)) {
    entries.push({ index: Number(match[1]), name: match[2]! });
  }
  return entries
    .filter((entry) => (entry.index >= lo && entry.index <= hi) || extra.includes(entry.index))
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.name);
}

/**
 * Parse `02` §7.4 step 5's explicit stream names — the backticked tokens on
 * the "5. the five gameplay RNG stream states (…)" line. Returns `null` if the
 * line cannot be found.
 */
export function parseStepFiveStreams(simDoc: string): string[] | null {
  const section = sliceSection(simDoc, /^### 7\.4 /);
  if (section === null) return null;
  const line = section
    .split("\n")
    .find((l) => /^5\.\s+the (?:five|six|seven) gameplay RNG stream states/.test(l));
  if (line === undefined) return null;
  const names = [...line.matchAll(/`(STREAM_[A-Z]+)`/g)].map((match) => match[1]!);
  return names.length > 0 ? names : null;
}

/**
 * The design list each reader function is bound to. This makes the reader's
 * **coverage** a value a test can assert, not a sentence in a comment
 * (requirement 3): a future change that removes a list from the reader must also
 * remove it here, or the coverage test fails. `parses` names the exported
 * function, so the binding is checkable by identity.
 */
export const READER_COVERAGE = [
  { list: "02 §4.4 store field declarations", parses: "parseStoreFieldDeclarations" },
  { list: "02 §7.4.1 per-store =hashed decisions", parses: "parseDesignHashedStores" },
  { list: "R-16.5 stream range (via R-16.1)", parses: "parseR165StreamList" },
  { list: "02 §7.4 step 5 stream names", parses: "parseStepFiveStreams" },
  { list: "02 §2.2 World members", parses: "parseWorldMembers" },
  { list: "02 §7.4 step 3 run sub-fields", parses: "parseRunSubfields" },
] as const;

/** A `02` §2.2 `World` member table row: the field name and its declared type. */
export interface WorldMemberRow {
  readonly field: string;
  readonly type: string;
}

/**
 * Parse `02` §2.2's `World` member table — the shape
 * `| \`tick\` | \`u32\` | monotonic tick counter (R-1.1) |`. The same row shape
 * `parseStoreFieldDeclarations` reads for §4.4, so the regex applies verbatim.
 * The heading slice keeps it off every other table in the document.
 *
 * Returns `null` if the §2.2 heading is absent, so a renamed section fails
 * loudly rather than yielding an empty list.
 */
export function parseWorldMembers(simDoc: string): WorldMemberRow[] | null {
  const section = sliceSection(simDoc, /^### 2\.2 /);
  if (section === null) return null;
  const rows: WorldMemberRow[] = [];
  const row = /^\|\s*`([A-Za-z0-9_]+)`\s*\|\s*`([A-Za-z0-9<>]+)`\s*\|/gm;
  for (const match of section.matchAll(row)) {
    rows.push({ field: match[1]!, type: match[2]! });
  }
  return rows;
}

/**
 * The `02` §7.4 step 3 run sub-field names the prose names indirectly. The cell
 * is: "the session-phase enum (R-1.14) followed by `runTimeS` (R-1.15), `outcome`
 * (R-1.11) and `regionIndex` (R-13)". The three latter are backticked and parsed
 * directly; the phase enum is named only by its rule `R-1.14`, so it is mapped to
 * the manifest's field name here — the same alias treatment `HASHED_CELL_ALIASES`
 * gives §7.4.1's prose tokens.
 */
const RUN_PHASE_ALIAS: Readonly<Record<string, string>> = {
  "R-1.14": "phase",
};

/**
 * Parse `02` §7.4 step 3's run sub-fields from the stepped hash-input list.
 *
 * The line is prose, not a table, but it is **parseable**: it names the session
 * phase by its rule cross-reference (`R-1.14`) and the other three by backticks.
 * The parser anchors on the step-3 line, maps the one prose token through
 * `RUN_PHASE_ALIAS`, and takes the remaining backticked identifiers in order.
 *
 * Returns `null` if the step-3 line is absent, so a reworded list fails loudly
 * instead of yielding an empty set.
 */
export function parseRunSubfields(simDoc: string): string[] | null {
  const section = sliceSection(simDoc, /^### 7\.4 /);
  if (section === null) return null;
  const line = section.split("\n").find((l) => /^3\.\s+the run state:/.test(l));
  if (line === undefined) return null;

  const fields: string[] = [];
  // The prose token: the session-phase enum, named only by its rule ID.
  for (const [alias, field] of Object.entries(RUN_PHASE_ALIAS)) {
    if (new RegExp(`\\(${alias}\\)`).test(line)) fields.push(field);
  }
  // The backticked field identifiers (`runTimeS`, `outcome`, `regionIndex`).
  for (const match of line.matchAll(/`([A-Za-z0-9_]+)`/g)) fields.push(match[1]!);
  return fields.length > 0 ? fields : null;
}
