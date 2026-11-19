/**
 * `ui/admin/filter` — the panel's search and grouping, pure over the view-model so a test can
 * hold them without a DOM (`DECISIONS.md` D-541).
 */

import type { TunableView } from "./types";

/** Whether `row` matches every word of `query` (case-insensitive, across id, label, group, sub and rule). */
export function matchesQuery(row: TunableView, query: string): boolean {
  const words = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return true;
  const hay =
    `${row.id} ${row.label} ${row.group} ${row.sub} ${row.rule} ${row.effect}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** One group of tunables, split by sub-heading. */
export interface TunableGroupView {
  readonly group: string;
  readonly subs: readonly { readonly sub: string; readonly rows: readonly TunableView[] }[];
  readonly count: number;
  readonly changed: number;
}

/** Group the matching rows by group then sub-heading, keeping the registry's order. */
export function groupTunables(rows: readonly TunableView[], query: string): TunableGroupView[] {
  const groups = new Map<string, Map<string, TunableView[]>>();
  for (const row of rows) {
    if (!matchesQuery(row, query)) continue;
    let subs = groups.get(row.group);
    if (subs === undefined) {
      subs = new Map();
      groups.set(row.group, subs);
    }
    const list = subs.get(row.sub) ?? [];
    list.push(row);
    subs.set(row.sub, list);
  }
  return [...groups].map(([group, subs]) => {
    const list = [...subs].map(([sub, subRows]) => ({ sub, rows: subRows }));
    const all = list.flatMap((s) => s.rows);
    return { group, subs: list, count: all.length, changed: all.filter((r) => r.changed).length };
  });
}
