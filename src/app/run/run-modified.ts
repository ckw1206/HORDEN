/**
 * `app/run/run-modified` — whether the live run is a modified run (`DECISIONS.md` D-541).
 *
 * The dev admin overlay marks a run modified when it applies an override or a content toggle,
 * or runs a debug command. A modified run saves no progress and unlocks nothing: `run-lifecycle`
 * refuses the rank write and the keep-progress conversion while the flag is set, and the results
 * screen says so. The flag lives here, in the app layer, and never enters the sim or its hash.
 *
 * In production nothing sets it, so every run stays unmodified.
 */

let modified = false;
const listeners = new Set<(modified: boolean) => void>();

/** Whether the live run is modified. */
export function isRunModified(): boolean {
  return modified;
}

/** Set or clear the flag; listeners hear only a change. */
export function setRunModified(next: boolean): void {
  if (modified === next) return;
  modified = next;
  for (const listener of listeners) listener(next);
}

/** Listen for the flag changing; returns the unsubscribe. */
export function subscribeRunModified(listener: (modified: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The player-facing line shown where a modified run's save was refused. */
export const NOTICE_MODIFIED_RUN = "Modified run: progress was not saved.";
