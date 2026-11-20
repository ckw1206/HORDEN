// A cross-process mutex for the architecture **negative controls** that plant a
// deliberately-violating fixture under `src/` and then run a *whole-project*
// tool over the tree (`AGENTS.md` §3/§6).
//
// `tests/architecture/negative.test.ts` and
// `tests/architecture/clock-determinism-lint.test.ts` each write a `src/**`
// fixture, spawn a whole-project tool (`dependency-cruiser` / `eslint`), and
// remove the fixture when done. Vitest runs the two FILES in parallel across
// workers, so one file's cleanup can delete the file the other file's tool is
// mid-read (`ENOENT: no such file or directory` for a file the failing test
// itself planted) -- a race, not a rule violation. The property under test --
// "the tool rejects a violation" -- has nothing to do with parallelism, so the
// two files serialise on this lock instead.
//
// The lock is a filesystem lockfile created with `O_EXCL` (`"wx"`), which is
// atomic on every OS this repo runs on and works across PROCESSES (vitest's
// default `forks` pool), unlike an in-process promise chain. A holder that dies
// without releasing is reclaimed after `STALE_MS` by removing the lockfile.
import { openSync, writeSync, closeSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LOCK_PATH = join(tmpdir(), "horden-architecture-plant.lock");
const POLL_MS = 25;
/**
 * A holder older than this is assumed dead and its lockfile is reclaimed. It matches the
 * planting controls' own test budget, so a live holder on a loaded host is never reclaimed.
 */
const STALE_MS = 180_000;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Acquire the lock, blocking (async) until no other worker holds it. */
async function acquire(): Promise<() => void> {
  for (;;) {
    try {
      const fd = openSync(LOCK_PATH, "wx");
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return () => rmSync(LOCK_PATH, { force: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      // Holder is gone or crashed: reclaim a stale lockfile and retry at once.
      try {
        if (Date.now() - statSync(LOCK_PATH).mtimeMs > STALE_MS) {
          rmSync(LOCK_PATH, { force: true });
          continue;
        }
      } catch {
        // The holder released between our open and our stat; retry immediately.
        continue;
      }
      await sleep(POLL_MS);
    }
  }
}

/** Run `fn` holding the plant lock, releasing it even if `fn` throws. */
export async function withPlantLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const release = await acquire();
  try {
    return await fn();
  } finally {
    release();
  }
}
