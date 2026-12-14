/**
 * `ui/hub/history/history-screen` — the History tab (`08` §4.4a): the player's finished runs,
 * newest first, from the play history (`12` §17). `RunHistory` reads the list through the hub
 * port each time the tab opens, and a row opens that run's results screen; `RunHistoryView` is
 * the list's markup alone.
 */

import { useEffect, useRef, useState } from "react";
import type { HubPort, RunHistoryEntry } from "@/core/contracts";
import { DEFAULT_LOCALE, Glyph, type Locale } from "../../root/kit";
import { hubStrings } from "../hub-strings";
import { RunHistoryDetail } from "./history-detail";
import { historyStrings } from "./history-strings";
import { buildHistoryRows } from "./history-view";

export interface RunHistoryViewProps {
  /** The stored runs, newest first; `null` while the read is in flight. */
  readonly runs: readonly RunHistoryEntry[] | null;
  readonly locale?: Locale;
  /** A row was pressed: open that run's results screen. */
  readonly onOpen?: (id: string) => void;
}

export function RunHistoryView({ runs, locale = DEFAULT_LOCALE, onOpen }: RunHistoryViewProps) {
  const strings = historyStrings(locale);
  const rows = runs === null ? [] : buildHistoryRows(runs, locale);
  return (
    <main
      className="hz-screen hz-v2 hz-history-tab"
      lang={locale}
      data-testid="history-screen"
      aria-labelledby="hz-history-title"
      aria-busy={runs === null}
    >
      <section className="hz-window hz-history-window">
        <header className="hz-window-bar">
          <Glyph name="clock" size={16} />
          <h1 id="hz-history-title" className="hz-window-title" tabIndex={-1}>
            {strings.heading}
          </h1>
          <span className="hz-window-caption">{strings.caption}</span>
        </header>
        <div className="hz-window-body">
          {runs !== null && rows.length === 0 ? (
            <p className="hz-help" data-testid="history-empty">
              {strings.empty}
            </p>
          ) : (
            <ol
              className="hz-history-list"
              aria-label={strings.listLabel}
              data-testid="history-list"
            >
              {rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="hz-history-row"
                    data-testid={`history-row-${row.id}`}
                    aria-label={`${row.hero}, ${row.outcome}, ${row.date}`}
                    onClick={() => onOpen?.(row.id)}
                  >
                    <span className="hz-history-who">
                      <span className="hz-history-hero">{row.hero}</span>
                      <span className="hz-history-outcome" data-outcome={row.outcomeKind}>
                        {row.outcome}
                      </span>
                    </span>
                    <span className="hz-history-when">
                      {row.date} · {row.mode} · {row.difficulty}
                    </span>
                    <span className="hz-history-stats">
                      <span className="hz-history-stat">
                        <span className="hz-history-stat-label">{strings.time}</span>
                        <span className="hz-history-stat-value" data-testid="history-time">
                          {row.time}
                        </span>
                      </span>
                      <span className="hz-history-stat">
                        <span className="hz-history-stat-label">{strings.kills}</span>
                        <span className="hz-history-stat-value" data-testid="history-kills">
                          {row.kills}
                        </span>
                      </span>
                      <span className="hz-history-stat">
                        <span className="hz-history-stat-label">{strings.level}</span>
                        <span className="hz-history-stat-value">{row.level}</span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </main>
  );
}

export interface RunHistoryProps {
  readonly port: Pick<HubPort, "readRunHistory">;
  readonly locale?: Locale;
}

/** The tab: reads the history when it opens, shows it, and opens a run's results on a row. */
export function RunHistory({ port, locale = DEFAULT_LOCALE }: RunHistoryProps) {
  const [runs, setRuns] = useState<readonly RunHistoryEntry[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const closed = useRef<string | null>(null);
  useEffect(() => {
    let live = true;
    void port.readRunHistory().then((next) => {
      if (live) setRuns(next);
    });
    return () => {
      live = false;
    };
  }, [port]);
  // Back returns focus to the row that opened the run (UI v2 §6).
  useEffect(() => {
    if (openId !== null || closed.current === null) return;
    document.querySelector<HTMLElement>(`[data-testid="history-row-${closed.current}"]`)?.focus();
    closed.current = null;
  }, [openId]);
  const open = openId === null ? undefined : runs?.find((run) => run.id === openId);
  return (
    <>
      <RunHistoryView runs={runs} locale={locale} onOpen={setOpenId} />
      {open === undefined ? null : (
        <RunHistoryDetail
          entry={open}
          locale={locale}
          backLabel={hubStrings(locale).back}
          onBack={() => {
            closed.current = open.id;
            setOpenId(null);
          }}
        />
      )}
    </>
  );
}
