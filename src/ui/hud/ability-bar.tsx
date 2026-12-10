/**
 * `ui/hud/ability-bar` — the skill bar (`08` §6.2 H6, H7, H14; design system, SkillBar and
 * SkillSlot): a dark glass tray of 56px slots. One slot per active ability with its icon on the
 * ability's element tile (the monogram when the def has none, UI v3 §4.2), its level badge and a
 * cooldown sweep; dashed empty sockets up to `SLOTS_ACTIVE_MAX` (`R-5.1`); the arrow attribute
 * socket (`R-21.14`); the ultimate with its key prompt and, while it cools, its whole seconds left;
 * a cooling slot (`data-cooling`) is veiled, with the share still to run swept dark over it;
 * and Flash, the class's dash (`R-21.2`), as a normal slot with its key prompt, a pip per charge
 * and the recharge sweep. Abilities fire on their own, so only the ultimate and Flash carry a key
 * prompt (`InputPrompt`: the key or the pad button, `R-33.11`), on its own line over the slot so
 * it never covers the icon; a long key name widens that slot's column. A name is the slot's accessible
 * name, not drawn text. Read-only display: no slot is focusable (`08` §10.7).
 */

import type { CSSProperties } from "react";
import { useShallow } from "zustand/react/shallow";
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { dashIconSrc, GameIcon, InputPrompt, SkillIconImg, skillIconSrc } from "../root/kit";
import {
  selectActiveAbilities,
  selectArrowAttribute,
  selectDash,
  selectStun,
  useRunUiSelector,
  type RunUiState,
} from "../store";
import { useHudLocale, useHudStrings } from "./hud-context";
import { fillPercent } from "./hud-view";
import {
  buildAbilityBarView,
  buildArrowAttributeView,
  buildUltimateView,
  type AbilitySlotView,
  type ArrowAttributeView,
  type UltimateView,
} from "./ability-view";
import { buildDashView } from "./run-extras-view";

/**
 * A slot's picture: the v2 full-colour icon card when the ability has one (it fills the navy well),
 * otherwise its game-icon in ink on the element tile.
 */
function SlotArt(props: {
  readonly iconId: string | null;
  readonly name: string;
  readonly size: number;
}) {
  const src = skillIconSrc(props.iconId);
  if (src !== null) return <SkillIconImg src={src} />;
  return (
    <span className="hz-slot-art" aria-hidden="true">
      <GameIcon iconId={props.iconId} name={props.name} size={props.size} />
    </span>
  );
}

/** The slots of a view. Pure: the same slots always render the same markup. */
export function AbilityBarView({ slots }: { readonly slots: readonly AbilitySlotView[] }) {
  const strings = useHudStrings();
  return (
    <div
      className="hz-dock-slots"
      role="list"
      aria-label={strings.abilities}
      data-testid="hud-abilities"
    >
      {slots.map((slot) =>
        slot.state === "empty" ? (
          <div
            key={slot.index}
            className="hz-slot"
            role="listitem"
            aria-label={strings.emptySlot}
            data-testid={`hud-ability-slot-${slot.index}`}
            data-state="empty"
          />
        ) : (
          <div
            key={slot.index}
            className="hz-slot"
            role="listitem"
            aria-label={`${slot.name}, ${strings.levelShort} ${slot.level}`}
            data-testid={`hud-ability-slot-${slot.index}`}
            data-state="filled"
            data-icon={skillIconSrc(slot.iconId) === null ? undefined : "card"}
            data-el={slot.element ?? undefined}
            data-ability-id={slot.abilityId}
            data-level={slot.level}
            data-cooling={slot.cooldownPct > 0 ? "true" : "false"}
            style={{ "--hz-cooldown": slot.cooldownPct } as CSSProperties}
          >
            <SlotArt iconId={slot.iconId} name={slot.name} size={34} />
            <span className="hz-slot-sweep" aria-hidden="true" />
            <span className="hz-slot-badge" aria-hidden="true">
              {slot.level}
            </span>
          </div>
        ),
      )}
    </div>
  );
}

/** H7: the ultimate slot, with the gold glow while the projection says `ready`. */
export function UltimateSlotView({ view }: { readonly view: UltimateView }) {
  const strings = useHudStrings();
  const state = view.ready
    ? strings.ready
    : view.secondsText === null
      ? strings.cooldown
      : `${strings.cooldown} ${view.secondsText}`;
  return (
    <div
      className="hz-ult"
      role="img"
      aria-label={`${strings.ultimate}: ${view.name}, ${state}`}
      data-testid="hud-ultimate"
      data-ready={view.ready ? "true" : "false"}
      data-ability-id={view.abilityId}
    >
      <span className="hz-slot-prompt">
        <InputPrompt action="ultimate" className="hz-slot-key" testId="hud-ultimate-key" hidden />
      </span>
      <div
        className="hz-slot hz-slot-ult"
        data-icon={skillIconSrc(view.iconId) === null ? undefined : "card"}
        data-el={view.element ?? undefined}
        data-cooling={view.cooldownPct > 0 ? "true" : "false"}
        style={{ "--hz-cooldown": view.cooldownPct } as CSSProperties}
      >
        <SlotArt iconId={view.iconId} name={view.name} size={34} />
        <span className="hz-slot-sweep" aria-hidden="true" />
        {view.secondsText !== null ? (
          <span className="hz-slot-seconds" aria-hidden="true" data-testid="hud-ultimate-seconds">
            {view.secondsText}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * `R-21.14`: the arrow attribute badge, its own socket beside the skill slots: the active
 * attribute's icon, its name as the accessible name. Nothing draws while no attribute is active.
 */
export function ArrowAttributeBadgeView({ view }: { readonly view: ArrowAttributeView | null }) {
  const strings = useHudStrings();
  if (view === null) return null;
  return (
    <div
      className="hz-slot hz-slot-attr"
      role="img"
      aria-label={`${strings.arrowAttribute}: ${view.name}`}
      title={view.name}
      data-testid="hud-arrow-attribute"
      data-attribute-id={view.attributeId}
    >
      <span className="hz-slot-art" aria-hidden="true">
        <GameIcon iconId={view.iconId} name={view.name} size={24} />
      </span>
    </div>
  );
}

/**
 * The dash style's icon (`08` §16.4): three chevrons for the dash, a diamond for the blink, an
 * arc for the leap. Each is a distinct shape, so the read does not rest on colour.
 */
const DASH_ICON_PATHS: Readonly<Record<string, string>> = {
  dash: "M2 4l4 4-4 4M7 4l4 4-4 4M12 4l4 4-4 4",
  blink: "M9 2l6 6-6 6-6-6z M9 6l2 2-2 2-2-2z",
  leap: "M2 13q7-12 14 0 M13 8l3 5-5-1",
};

/** H14: the slot's name for each dash style (`R-21.2`); an absent or unknown style reads `dash`. */
const DASH_LABEL_KEYS: Readonly<Record<string, "dash" | "dash_blink" | "dash_leap">> = {
  dash: "dash",
  blink: "dash_blink",
  leap: "dash_leap",
};

/** Seconds left with one decimal, as a slot's cooldown readout shows it. */
function tenths(seconds: number): string {
  return (Math.ceil(seconds * 10) / 10).toFixed(1);
}

/**
 * H14 as the Flash slot: the dash style's icon, the key prompt, one pip per charge (lit, the
 * recharging one, or empty), and with no charge left the recharge sweep and its seconds.
 */
export function FlashSlotView({
  dash,
  dashStyle,
  stun,
}: {
  /** The class's dash style key (`R-21.2`); no icon is drawn when it is absent or unknown. */
  readonly dashStyle?: string;
  /** The stun's `left` of `max` seconds (`R-30.8`); a drain bar shows over the slot while `left` is above 0. */
  readonly stun?: { readonly left: number; readonly max: number } | null;
  readonly dash: {
    readonly charges: number;
    readonly chargesMax: number;
    readonly rechargeLeft: number;
    readonly rechargeMax: number;
  };
}) {
  const strings = useHudStrings();
  const view = buildDashView(dash);
  const label =
    strings[(dashStyle === undefined ? undefined : DASH_LABEL_KEYS[dashStyle]) ?? "dash"];
  const spent = view.charges === 0 && dash.rechargeLeft > 0;
  return (
    <div
      className="hz-flash"
      role="group"
      aria-label={`${label} ${view.charges} / ${view.chargesMax}`}
      data-testid="hud-dash"
    >
      {stun !== undefined && stun !== null && stun.left > 0 ? (
        <div
          className="hz-stun-bar"
          role="progressbar"
          aria-label={strings.stunned}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={fillPercent(stun.left, stun.max)}
          data-testid="hud-stun-bar"
        >
          <div
            className="hz-stun-fill"
            data-testid="hud-stun-fill"
            style={{ "--hz-stun": fillPercent(stun.left, stun.max) } as CSSProperties}
          />
        </div>
      ) : null}
      <span className="hz-slot-prompt">
        <InputPrompt action="dash" className="hz-slot-key" testId="hud-dash-key" hidden />
      </span>
      <div
        className="hz-slot hz-slot-flash"
        data-icon={dashIconSrc(dashStyle) === null ? undefined : "card"}
        data-el="shadow"
        data-flash="true"
        data-spent={spent ? "true" : "false"}
        data-cooling={spent ? "true" : "false"}
        style={{ "--hz-cooldown": spent ? view.rechargeLeftPct : 0 } as CSSProperties}
      >
        {dashIconSrc(dashStyle) !== null ? (
          <SkillIconImg
            src={dashIconSrc(dashStyle)!}
            testId="hud-dash-icon"
            {...(dashStyle === undefined ? {} : { dashStyle })}
          />
        ) : (
          <span className="hz-slot-art" aria-hidden="true">
            {dashStyle !== undefined && DASH_ICON_PATHS[dashStyle] !== undefined ? (
              <svg
                className="hz-dash-icon"
                viewBox="0 0 18 16"
                width="30"
                height="27"
                aria-hidden="true"
                data-testid="hud-dash-icon"
                data-dash-style={dashStyle}
              >
                <path
                  d={DASH_ICON_PATHS[dashStyle]}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <span className="hz-icon-mono">{label.slice(0, 2)}</span>
            )}
          </span>
        )}
        <span className="hz-slot-sweep" aria-hidden="true" />
        {spent ? (
          <span className="hz-slot-seconds" aria-hidden="true" data-testid="hud-dash-seconds">
            {tenths(dash.rechargeLeft)}
          </span>
        ) : null}
      </div>
      <span className="hz-flash-pips" aria-hidden="true">
        {view.pips.map((state, i) => (
          <span
            key={i}
            className="hz-dash-pip"
            data-testid={`hud-dash-pip-${i + 1}`}
            data-state={state}
            style={
              state === "recharging"
                ? ({ "--hz-recharge": view.rechargeLeftPct } as CSSProperties)
                : undefined
            }
          />
        ))}
      </span>
    </div>
  );
}

/** The bar wired to the store: it redraws when the projection republishes (an edge or the heartbeat). */
export function ConnectedAbilityBar() {
  const rows = useRunUiSelector(selectActiveAbilities);
  const attribute = useRunUiSelector(selectArrowAttribute);
  const locale = useHudLocale();
  return (
    <>
      <AbilityBarView slots={buildAbilityBarView(rows, SLOTS_ACTIVE_MAX, locale)} />
      <ArrowAttributeBadgeView view={buildArrowAttributeView(attribute, locale)} />
    </>
  );
}

function selectUltimate(state: RunUiState) {
  return state.projection?.ultimate ?? null;
}

/** H7 wired to the store. */
export function ConnectedUltimate() {
  const ultimate = useRunUiSelector(useShallow(selectUltimate));
  const locale = useHudLocale();
  if (ultimate === null) return null;
  return <UltimateSlotView view={buildUltimateView(ultimate, locale)} />;
}

/** H14 wired to the store; nothing while the class has no dash charge. */
export function ConnectedFlashSlot() {
  const dash = useRunUiSelector(useShallow(selectDash));
  const dashStyle = useRunUiSelector((state) => state.dashStyle);
  const stun = useRunUiSelector(useShallow(selectStun));
  if (dash === null || !(dash.chargesMax > 0)) return null;
  return <FlashSlotView dash={dash} stun={stun} {...(dashStyle === null ? {} : { dashStyle })} />;
}
