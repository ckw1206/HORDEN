/**
 * `app/cloud/leaderboard-controller` — wires the cloud client's leaderboard calls to the
 * Settings panel's {@link LeaderboardPort} and submits finished runs (`17-backend-and-services.md`
 * §15.5, §15.6). L6.
 *
 * Nothing here ranks anything: a submission is a tape and a claim, the server replays the tape,
 * and the board shows only what the replay produced. A failed or refused submission never touches
 * the local save; the run is the player's either way.
 */

import { classById } from "@/content/classes";
import type { CharacterDef } from "@/content/creatures";
import { DEFAULT_MAP_ID, type MapDef } from "@/content/maps";
import type {
  BoardQuery,
  BoardRow,
  CloudClient,
  LeaderboardClient,
  MySubmission,
} from "@/services/cloud";
import {
  LEADERBOARD_IDLE_STATE,
  leaderboardStrings,
  type BoardHero,
  type BoardMap,
  type BoardSelection,
  type BoardTeamSize,
  type LeaderboardMessage,
  type LeaderboardPort,
  type LeaderboardUiState,
  type SubmissionRowView,
  type SubmissionView,
} from "@/ui/settings";
import type { Locale } from "@/ui/root/kit";
import type { ResultsRank } from "@/ui/overlays";
import type { RecordedRun } from "../run/run-lifecycle";

export const BOARD_PAGE = 25;
export const RECENT_RUNS = 5;
/** How often, and how long, a queued run is re-checked for its verdict. */
export const VERDICT_POLL_MS = 10_000;
export const VERDICT_POLL_LIMIT = 30;

export interface LeaderboardControllerDeps {
  readonly client: CloudClient;
  readonly contentVersion: string;
  readonly heroes: readonly BoardHero[];
  /** The maps the boards are split by, default first; absent means the default map alone. */
  readonly maps?: readonly BoardMap[];
  readonly locale: () => Locale;
  /** A one-line, non-blocking message for the player (the notices layer). */
  readonly notify: (text: string) => void;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
  readonly log?: (entry: Record<string, unknown>) => void;
}

export interface LeaderboardController extends LeaderboardPort {
  /**
   * Submit a finished, rankable run when the player is signed in.
   * `onRank` hears where a submitted run stands: checking, the verdict, then the player's place.
   */
  offerRun(run: RecordedRun, onRank?: (rank: ResultsRank) => void): void;
  dispose(): void;
}

/** The hero filter: a board is keyed by creature id and labelled with the hero who plays it (D-562). */
export function boardHeroes(defs: readonly CharacterDef[]): BoardHero[] {
  return defs.map((def) => {
    const played = classById(def.classId);
    if (played === undefined) return { id: def.id, name: def.id, nameZhHant: def.id };
    const zhClass = played.nameZhHant ?? played.displayName;
    return {
      id: def.id,
      name: `${played.heroName} (${played.displayName})`,
      nameZhHant: `${played.heroNameZhHant ?? played.heroName}（${zhClass}）`,
    };
  });
}

/** The map filter: a board is keyed by map id, `""` for the default map (`R-26.1`). */
export function boardMaps(defs: readonly MapDef[]): BoardMap[] {
  return defs.map((def) => ({
    id: def.id === DEFAULT_MAP_ID ? "" : def.id,
    name: def.displayName,
    nameZhHant: def.nameZhHant ?? def.displayName,
  }));
}

/** Players in a run, as a board's team size. */
function teamSizeOf(run: RecordedRun): BoardTeamSize {
  const n = run.setup.playerCount ?? 1;
  return n === 2 || n === 3 || n === 4 ? n : 1;
}

/** The claim `run_submit` validates (`backend/migrations/0002_leaderboards.sql`, `0010_mode_boards.sql`). */
export function buildClaim(run: RecordedRun): Record<string, unknown> {
  const teamSize = teamSizeOf(run);
  return {
    mode: run.setup.mode,
    difficulty: run.setup.difficulty,
    outcome: run.result.outcome,
    creature_id: run.setup.creatureId,
    content_version: run.contentVersion,
    seed: String(run.seed),
    score: run.result.score,
    run_time_s: run.result.runTimeS,
    final_hash: run.tape.finalHash,
    has_build: run.hasBuild,
    ...(run.setup.mapId === undefined ? {} : { map_id: run.setup.mapId }),
    ...(teamSize === 1 ? {} : { team_size: teamSize }),
  };
}

/**
 * Whether a finished run can ever reach a board (the server applies the same rules). Goddess and
 * co-op runs have boards from migration 0010 on (D-706); `modeBoards` says whether it is applied.
 */
export function isRankable(run: RecordedRun, modeBoards = true): boolean {
  if (run.setup.challengeId !== undefined) return false;
  if (!modeBoards && (run.setup.mode === "defense" || teamSizeOf(run) !== 1)) return false;
  const outcome = run.result.outcome;
  if (run.setup.mode === "classic") return outcome === "victory";
  return outcome === "victory" || outcome === "failure";
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

const TERMINAL: readonly string[] = ["verified", "rejected", "stale", "error"];

function viewStatus(status: MySubmission["status"]): SubmissionView {
  return status === "pending" || status === "running" ? "queued" : status;
}

export function createLeaderboardController(
  deps: LeaderboardControllerDeps,
): LeaderboardController {
  const lb: LeaderboardClient | undefined = deps.client.leaderboard;
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const listeners = new Set<() => void>();
  const timers = new Set<unknown>();
  let disposed = false;
  // Not shown: the player cannot change it, and a rename keeps it as the server has it.
  let hidden = false;
  let state: LeaderboardUiState = {
    ...LEADERBOARD_IDLE_STATE,
    heroes: deps.heroes,
    maps: deps.maps ?? [],
    selection: { ...LEADERBOARD_IDLE_STATE.selection, creatureId: deps.heroes[0]?.id ?? "" },
  };
  /** Migration 0009 applied: goddess and team boards exist. Asked once; a failed ask says no. */
  const modeBoards = (): Promise<boolean> =>
    lb?.hasModeBoards === undefined ? Promise.resolve(true) : lb.hasModeBoards().catch(() => false);
  let boardSeq = 0;

  function set(patch: Partial<LeaderboardUiState>): void {
    if (disposed) return;
    state = { ...state, ...patch };
    for (const l of listeners) l();
  }

  const query = (sel: BoardSelection): BoardQuery => ({
    mode: sel.mode,
    creatureId: sel.creatureId,
    difficulty: sel.difficulty,
    contentVersion: deps.contentVersion,
    mapId: sel.mapId,
    teamSize: sel.teamSize,
  });

  const rowView = (r: BoardRow) => ({
    rank: r.rank,
    name: r.displayName,
    value: r.value,
    kills: r.totalKills,
    level: r.playerLevel,
    hasBuild: r.hasBuild,
    isMe: r.isMe,
  });

  const submissionView = (s: MySubmission): SubmissionRowView => ({
    id: s.id,
    status: viewStatus(s.status),
    mode: s.mode === "classic" || s.mode === "defense" ? s.mode : "survival",
    creatureId: s.creatureId,
    value: s.mode === "classic" ? s.runTimeS : s.score,
    reason: s.reason,
  });

  async function loadBoard(): Promise<void> {
    if (lb === undefined || state.selection.creatureId === "") return;
    const seq = ++boardSeq;
    const q = query(state.selection);
    set({ load: "loading" });
    try {
      if ((q.mode === "defense" || q.teamSize !== 1) && !(await modeBoards())) {
        if (seq === boardSeq) set({ load: "unavailable", rows: [], mine: null });
        return;
      }
      const [rows, mine] = await Promise.all([
        lb.top(q, BOARD_PAGE, 0),
        state.signedIn ? lb.myRank(q).catch(() => null) : Promise.resolve(null),
      ]);
      if (seq !== boardSeq) return;
      const inRows = rows.some((r) => r.isMe);
      set({ load: "idle", rows: rows.map(rowView), mine: inRows ? null : mine });
    } catch (error) {
      deps.log?.({ where: "leaderboard", boardFailed: String(error) });
      if (seq === boardSeq) set({ load: "error", rows: [], mine: null });
    }
  }

  async function loadProfileAndRecent(): Promise<void> {
    if (lb === undefined || !state.signedIn) return;
    try {
      const profile = await lb.join();
      hidden = profile.hidden;
      set({
        displayName: profile.displayName,
        ...(profile.created ? { namePrompt: true } : {}),
      });
      set({ recent: (await lb.mySubmissions(RECENT_RUNS)).map(submissionView) });
    } catch (error) {
      deps.log?.({ where: "leaderboard", profileFailed: String(error) });
    }
  }

  function refresh(): void {
    void loadProfileAndRecent();
    void loadBoard();
  }

  function applySession(signedIn: boolean): void {
    if (state.signedIn === signedIn) return;
    set({
      signedIn,
      ...(signedIn ? {} : { displayName: null, namePrompt: false, recent: [], mine: null }),
    });
    if (signedIn) void loadProfileAndRecent();
  }

  const offSession = deps.client.onSessionChange((s) => applySession(s !== null));
  void deps.client.getSession().then(
    (s) => applySession(s !== null),
    () => undefined,
  );

  /** The run's own board: its verdict lands there. */
  const runBoard = (run: RecordedRun): BoardQuery => ({
    mode: run.setup.mode,
    creatureId: run.setup.creatureId,
    difficulty: run.setup.difficulty,
    contentVersion: run.contentVersion,
    mapId: run.setup.mapId ?? "",
    teamSize: teamSizeOf(run),
  });

  /** Report a verdict; a verified run also reports the player's place on the run's board. */
  function reportVerdict(
    status: SubmissionView,
    board: BoardQuery,
    onRank: ((rank: ResultsRank) => void) | undefined,
  ): void {
    if (onRank === undefined) return;
    onRank({ status });
    if (status !== "verified" || lb === undefined) return;
    void lb.myRank(board).then(
      (mine) => {
        if (mine !== null && !disposed) onRank({ status, place: mine.rank });
      },
      () => undefined,
    );
  }

  /** Poll a queued run until the server has a verdict, then tell the player. */
  function watch(
    id: string,
    board: BoardQuery,
    onRank?: (rank: ResultsRank) => void,
    attempt = 0,
  ): void {
    if (lb === undefined || disposed) return;
    const handle = setTimer(() => {
      timers.delete(handle);
      void lb.mySubmissions(RECENT_RUNS).then(
        (list) => {
          if (disposed) return;
          set({ recent: list.map(submissionView) });
          const mine = list.find((s) => s.id === id);
          if (mine !== undefined && TERMINAL.includes(mine.status)) {
            reportVerdict(viewStatus(mine.status), board, onRank);
            const t = leaderboardStrings(deps.locale());
            deps.notify(
              mine.status === "verified"
                ? t.noticeVerified
                : mine.status === "stale"
                  ? t.noticeStale
                  : t.noticeRejected,
            );
            if (mine.status === "verified") void loadBoard();
          } else if (attempt + 1 < VERDICT_POLL_LIMIT) {
            watch(id, board, onRank, attempt + 1);
          }
        },
        () => {
          if (attempt + 1 < VERDICT_POLL_LIMIT) watch(id, board, onRank, attempt + 1);
        },
      );
    }, VERDICT_POLL_MS);
    timers.add(handle);
  }

  async function submit(run: RecordedRun, onRank?: (rank: ResultsRank) => void): Promise<void> {
    if (lb === undefined) return;
    const t = leaderboardStrings(deps.locale());
    onRank?.({ status: "queued" });
    try {
      const result = await lb.submit(toBase64(run.tape.blob), buildClaim(run));
      if (result.status === "rejected") {
        onRank?.({ status: result.reason === "not-ranked" ? "rejected" : "error" });
        deps.notify(
          result.reason === "rate-limited" ||
            result.reason === "too-many-pending" ||
            result.reason === "busy" ||
            result.reason === "blocked"
            ? t.noticeLimit
            : result.reason === "not-ranked"
              ? t.noticeRejected
              : t.noticeFailed,
        );
        return;
      }
      deps.notify(t.noticeQueued);
      void loadProfileAndRecent();
      // A duplicate is the same run sent again: its verdict is read the same way.
      watch(result.id, runBoard(run), onRank);
    } catch (error) {
      deps.log?.({ where: "leaderboard", submitFailed: String(error) });
      onRank?.({ status: "error" });
      deps.notify(t.noticeFailed);
    }
  }

  async function guarded(
    action: () => Promise<LeaderboardMessage | null>,
    after?: () => void,
  ): Promise<void> {
    set({ busy: true, message: null });
    try {
      const message = await action();
      set({ busy: false, message });
      after?.();
    } catch (error) {
      deps.log?.({ where: "leaderboard", actionFailed: String(error) });
      set({ busy: false, message: "failed" });
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh,
    select(patch) {
      set({ selection: { ...state.selection, ...patch } });
      void loadBoard();
    },
    saveProfile(name) {
      if (lb === undefined) return;
      void guarded(
        async () => {
          const result = await lb.setProfile(name, hidden);
          if (result.ok) {
            set({ displayName: name, namePrompt: false });
            return "saved";
          }
          return result.reason === "bad-name"
            ? "badName"
            : result.reason === "name-taken"
              ? "nameTaken"
              : result.reason === "rate-limited"
                ? "rateLimited"
                : "failed";
        },
        () => void loadProfileAndRecent(),
      );
    },
    closeNamePrompt() {
      set({ namePrompt: false, message: null });
    },
    offerRun(run, onRank) {
      if (lb === undefined || disposed) return;
      if (!state.signedIn || state.displayName === null) return;
      if (!isRankable(run)) return;
      void modeBoards().then((ready) => {
        if (!disposed && isRankable(run, ready)) void submit(run, onRank);
      });
    },
    dispose() {
      disposed = true;
      offSession();
      for (const h of timers) clearTimer(h);
      timers.clear();
      listeners.clear();
    },
  };
}
