/**
 * `core/contracts/key-bindings` — which keyboard actions a player may rebind, and which keys
 * no action may take (R-33.11, D-670). L0, so the settings record's validator and the input
 * table read the same lists. Only gameplay keys rebind: the menu keys (Esc, Enter, the arrows,
 * Tab and the digits) are the same on every screen and stay fixed, and the pad is not rebound.
 */

/** The actions with one rebindable keyboard key each, in the order the Controls list shows them. */
export const REBINDABLE_ACTIONS = [
  "moveForward",
  "moveLeft",
  "moveBack",
  "moveRight",
  "jump",
  "dash",
  "ultimate",
] as const;

export type RebindableAction = (typeof REBINDABLE_ACTIONS)[number];

/** The keys the menus own: no action may be bound to one. */
export const RESERVED_KEY_CODES: readonly string[] = [
  "Escape",
  "Enter",
  "NumpadEnter",
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "KeyP",
  ...Array.from({ length: 9 }, (_, i) => `Digit${i + 1}`),
];

/** The shape of a `KeyboardEvent.code` the table accepts: letters and digits only, short. */
const KEY_CODE_SHAPE = /^[A-Za-z][A-Za-z0-9]{0,23}$/;

/** True when `code` can be saved as an action's key. */
export function isBindableKeyCode(code: string): boolean {
  return KEY_CODE_SHAPE.test(code) && !RESERVED_KEY_CODES.includes(code);
}

/** True when `id` names a rebindable action. */
export function isRebindableAction(id: string): id is RebindableAction {
  return (REBINDABLE_ACTIONS as readonly string[]).includes(id);
}

/** The default key of each rebindable action: the table in `services/input/action-bindings` agrees (a test pins it). */
export const DEFAULT_KEY_BINDINGS: Readonly<Record<RebindableAction, string>> = {
  moveForward: "KeyW",
  moveLeft: "KeyA",
  moveBack: "KeyS",
  moveRight: "KeyD",
  jump: "Space",
  dash: "ShiftLeft",
  ultimate: "KeyR",
};

/** The overrides as stored: an action id to a key code, for the actions moved off their default. */
export type KeyOverrides = Readonly<Record<string, string>>;

/** Each rebindable action's key now: its override, else its default. */
export function effectiveKeys(overrides: KeyOverrides): Record<RebindableAction, string> {
  const out = { ...DEFAULT_KEY_BINDINGS };
  for (const action of REBINDABLE_ACTIONS) {
    const code = overrides[action];
    if (code !== undefined) out[action] = code;
  }
  return out;
}

/**
 * The overrides a save may keep: rebindable actions, bindable codes, no code twice across the
 * effective keys, and nothing equal to the default (which is no override). An override that
 * collides with a key already claimed is dropped, so the action keeps its default.
 */
export function sanitizeKeyOverrides(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const given = raw as Record<string, unknown>;
  const wanted: [RebindableAction, string][] = [];
  for (const action of REBINDABLE_ACTIONS) {
    const code = given[action];
    if (
      typeof code === "string" &&
      code !== DEFAULT_KEY_BINDINGS[action] &&
      isBindableKeyCode(code)
    ) {
      wanted.push([action, code]);
    }
  }
  const claimed = new Set<string>(
    REBINDABLE_ACTIONS.filter((a) => !wanted.some(([w]) => w === a)).map(
      (a) => DEFAULT_KEY_BINDINGS[a],
    ),
  );
  for (const [action, code] of wanted) {
    if (claimed.has(code)) continue;
    claimed.add(code);
    out[action] = code;
  }
  return out;
}

export interface RebindResult {
  readonly overrides: Record<string, string>;
  /** The action that held the key and took this action's old key in exchange, or `null`. */
  readonly swapped: RebindableAction | null;
}

/**
 * Bind `code` to `action`. A key another rebindable action holds is swapped: that action takes
 * this action's old key, so no key is ever unbound or shared. Returns `null` for a key no action
 * may take. Binding an action to its own key changes nothing.
 */
export function rebindKey(
  overrides: KeyOverrides,
  action: RebindableAction,
  code: string,
): RebindResult | null {
  if (!isBindableKeyCode(code)) return null;
  const keys = effectiveKeys(overrides);
  if (keys[action] === code) return { overrides: { ...overrides }, swapped: null };
  const holder = REBINDABLE_ACTIONS.find((other) => other !== action && keys[other] === code);
  const next = { ...keys, [action]: code };
  if (holder !== undefined) next[holder] = keys[action];
  const out: Record<string, string> = {};
  for (const a of REBINDABLE_ACTIONS) {
    if (next[a] !== DEFAULT_KEY_BINDINGS[a]) out[a] = next[a];
  }
  return { overrides: out, swapped: holder ?? null };
}
