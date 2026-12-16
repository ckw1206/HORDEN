/**
 * `ui/hud/defense-hud` — the goddess defense run's HUD and altar (D-682).
 *
 * Top-centre: Solenne's health and ward, the current round and what is left of it, Devotion. During the
 * prep (and once the final round is cleared) the Altar of Devotion opens on the right: four branches to buy
 * tiers of, the Kindling Draught, a Vow when one is offered, a revive while a hero is down (D-706),
 * and Begin round. Every action is the bridge's `defense` command, never UI-side state. Keys 1-4 buy,
 * 5 drinks, 6-8 swear a vow, 9 declines, 0 revives, Enter starts the round, so it plays under pointer lock; the buttons answer a pointer.
 */

import { useEffect } from "react";
import { OMENS, VOWS } from "@/content/defense";
import { DEFENSE_BRANCH_IDS, type DefenseUiCommand, type DefenseUiView } from "@/core/contracts";
import { fill } from "../root/kit";
import { useRunUiBridge, useRunUiSelector } from "../store";
import { useHudLocale } from "./hud-context";
import { defenseStrings, type DefenseStrings } from "./defense-strings";

const BRANCH_KEYS = ["Digit1", "Digit2", "Digit3", "Digit4"] as const;
const VOW_KEYS = ["Digit6", "Digit7", "Digit8"] as const;
const TIERS = 5;

/** The altar key table: a `KeyboardEvent.code` to the command it sends, or `null`. */
export function altarCommandForKey(code: string, view: DefenseUiView): DefenseUiCommand | null {
  if (!view.live) return null;
  const branch = (BRANCH_KEYS as readonly string[]).indexOf(code);
  if (view.phase === "PREP") {
    if (branch >= 0) return { kind: "buy", branch };
    if (code === "Digit5") return { kind: "kindling" };
    if (code === "Digit0" && view.fallen > 0) return { kind: "revive" };
    if (code === "Enter" || code === "NumpadEnter") return { kind: "skipPrep" };
    const vow = (VOW_KEYS as readonly string[]).indexOf(code);
    if (vow >= 0 && view.vowOffer.length > 0) return { kind: "vow", index: vow };
    if (code === "Digit9" && view.vowOffer.length > 0) return { kind: "vow", index: -1 };
  } else if (view.phase === "ASSAULT" && code === "Digit5") {
    return { kind: "kindling" };
  } else if (view.phase === "KINDLE") {
    if (code === "Digit1" || code === "Enter") return { kind: "kindle", endless: false };
    if (code === "Digit2") return { kind: "kindle", endless: true };
  }
  return null;
}

function Bar({ value, max, tone }: { value: number; max: number; tone: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <span className="hz-def-bar" data-tone={tone}>
      <span className="hz-def-fill" style={{ width: `${pct}%` }} />
    </span>
  );
}

/** The top-centre goddess readout. */
export function GoddessBar({ view, t }: { view: DefenseUiView; t: DefenseStrings }) {
  const endless = view.round > view.rounds;
  const roundText = endless
    ? fill(t.roundEndless, { n: view.round })
    : fill(t.roundOf, { n: view.round, total: view.rounds });
  const phaseText =
    view.phase === "PREP"
      ? fill(t.prepTimer, { s: view.prepSeconds })
      : view.phase === "ASSAULT"
        ? fill(t.remaining, { n: view.remaining })
        : "";
  return (
    <div className="hz-def-top" data-testid="goddess-bar" data-phase={view.phase}>
      <div className="hz-def-name">
        <b>{t.goddess}</b>
        <span>{t.goddessTitle}</span>
      </div>
      <div
        className="hz-def-hp"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={view.hpMax}
        aria-valuenow={Math.ceil(view.hp)}
        aria-label={t.goddess}
      >
        <Bar value={view.hp} max={view.hpMax} tone="hp" />
        {view.ward > 0 ? (
          <Bar value={view.ward} max={Math.max(1, view.hpMax * 0.25)} tone="ward" />
        ) : null}
        <span className="hz-def-hptext" data-testid="goddess-hp">
          {Math.ceil(view.hp)} / {view.hpMax}
        </span>
      </div>
      <div className="hz-def-meta">
        <span data-testid="defense-round">{roundText}</span>
        <span data-testid="defense-phase">{phaseText}</span>
        <span className="hz-def-devotion" data-testid="defense-devotion">
          {t.devotion} <b>{view.devotion}</b>
        </span>
      </div>
      {view.elite || view.boss ? (
        <div className="hz-def-tags">
          {view.boss ? <span className="hz-tag">{t.bossRound}</span> : null}
          {view.elite ? <span className="hz-tag">{t.eliteRound}</span> : null}
          {view.omen >= 0 && OMENS[view.omen] !== undefined ? (
            <span
              className="hz-tag"
              title={t[`omen_${OMENS[view.omen]!.id}_desc` as keyof DefenseStrings]}
            >
              {t.omen}: {t[`omen_${OMENS[view.omen]!.id}` as keyof DefenseStrings]}
            </span>
          ) : null}
        </div>
      ) : null}
      {view.vow >= 0 && VOWS[view.vow] !== undefined ? (
        <div className="hz-def-tags">
          <span
            className="hz-tag"
            title={t[`vow_${VOWS[view.vow]!.id}_desc` as keyof DefenseStrings]}
          >
            {t.vowActive}: {t[`vow_${VOWS[view.vow]!.id}` as keyof DefenseStrings]}
          </span>
        </div>
      ) : null}
      {view.carried > 0 ? (
        <div className="hz-def-obj" role="status" data-testid="defense-carry">
          {fill(t.carrying, { n: view.carried })}
        </div>
      ) : null}
      {view.anchorsLeft > 0 ? (
        <div className="hz-def-obj hz-def-obj-warn" role="status" data-testid="defense-eclipse">
          {fill(t.eclipse, { n: view.anchorsLeft })}
        </div>
      ) : null}
      {view.braziersLit > 0 ? (
        <div className="hz-def-obj" data-testid="defense-braziers">
          {fill(t.braziers, { n: view.braziersLit })}
        </div>
      ) : null}
      {view.watching > 0 ? (
        <div className="hz-def-down" role="status" data-testid="hero-down">
          {fill(t.heroDown, { n: view.watching })}
        </div>
      ) : null}
    </div>
  );
}

/** The altar: shown in the prep and once the final round is cleared. */
export function AltarPanel({
  view,
  t,
  send,
}: {
  view: DefenseUiView;
  t: DefenseStrings;
  send: (command: DefenseUiCommand) => void;
}) {
  if (view.phase === "KINDLE") {
    return (
      <div className="hz-altar" data-testid="altar" data-mode="kindle">
        <h3>{t.kindleTitle}</h3>
        <p>{fill(t.kindleBody, { n: view.rounds })}</p>
        <button
          type="button"
          className="hz-altar-go"
          onClick={() => send({ kind: "kindle", endless: false })}
        >
          <span className="hz-altar-key">1</span> {t.kindleBank}
        </button>
        <button
          type="button"
          className="hz-altar-go"
          onClick={() => send({ kind: "kindle", endless: true })}
        >
          <span className="hz-altar-key">2</span> {t.kindleOn}
        </button>
      </div>
    );
  }
  if (view.phase !== "PREP") return null;
  return (
    <div className="hz-altar" data-testid="altar" data-mode="prep">
      <h3>{t.altar}</h3>
      <p className="hz-altar-hint">{t.altarHint}</p>
      {view.vowOffer.length > 0 ? (
        <div className="hz-vows" data-testid="vow-offer">
          <h4>{t.vowTitle}</h4>
          <p className="hz-altar-hint">{t.vowHint}</p>
          {view.vowOffer.map((vowIndex, i) => {
            const id = VOWS[vowIndex]?.id ?? "embers";
            return (
              <button
                type="button"
                key={vowIndex}
                className="hz-vow"
                onClick={() => send({ kind: "vow", index: i })}
              >
                <span className="hz-altar-key">{6 + i}</span>
                <b>{t[`vow_${id}` as keyof DefenseStrings]}</b>
                <span>{t[`vow_${id}_desc` as keyof DefenseStrings]}</span>
              </button>
            );
          })}
          <button type="button" className="hz-vow" onClick={() => send({ kind: "vow", index: -1 })}>
            <span className="hz-altar-key">9</span> {t.vowNone}
          </button>
        </div>
      ) : null}
      {DEFENSE_BRANCH_IDS.map((id, i) => {
        const tier = view.tiers[i] ?? 0;
        const maxed = tier >= TIERS;
        const buyable = view.canBuy[i] === true;
        return (
          <button
            type="button"
            key={id}
            className="hz-branch"
            data-branch={id}
            data-buyable={buyable ? "true" : "false"}
            data-maxed={maxed ? "true" : "false"}
            disabled={!buyable}
            onClick={() => send({ kind: "buy", branch: i })}
            data-testid={`branch-${id}`}
          >
            <span className="hz-altar-key">{i + 1}</span>
            <b>{t[`branch_${id}` as keyof DefenseStrings]}</b>
            <span className="hz-pips" aria-label={fill(t.tier, { n: tier })}>
              {Array.from({ length: TIERS }, (_, k) => (
                <i key={k} data-on={k < tier ? "true" : "false"} />
              ))}
            </span>
            <span className="hz-branch-desc">{t[`branch_${id}_desc` as keyof DefenseStrings]}</span>
            <span className="hz-branch-cost">
              {maxed ? t.maxed : fill(t.cost, { n: view.costs[i] ?? 0 })}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        className="hz-branch hz-kindling"
        disabled={!view.canKindle}
        onClick={() => send({ kind: "kindling" })}
        data-testid="kindling"
      >
        <span className="hz-altar-key">5</span>
        <b>{t.kindling}</b>
        <span className="hz-branch-desc">{t.kindlingHint}</span>
        <span className="hz-branch-cost">
          {view.kindlingCost < 0 ? t.maxed : fill(t.cost, { n: view.kindlingCost })}
        </span>
      </button>
      {view.fallen > 0 ? (
        <button
          type="button"
          className="hz-branch hz-kindling"
          disabled={!view.canRevive}
          onClick={() => send({ kind: "revive" })}
          data-testid="revive"
        >
          <span className="hz-altar-key">0</span>
          <b>{t.revive}</b>
          <span className="hz-branch-desc">{fill(t.reviveHint, { n: view.fallen })}</span>
          <span className="hz-branch-cost">{fill(t.cost, { n: view.reviveCost })}</span>
        </button>
      ) : null}
      <button
        type="button"
        className="hz-altar-go"
        onClick={() => send({ kind: "skipPrep" })}
        data-testid="begin-round"
      >
        <span className="hz-altar-key">⏎</span> {t.skipPrep}
      </button>
    </div>
  );
}

/** The altar wired to the store, with its keys; renders nothing outside a defense run. */
export function ConnectedDefenseHud() {
  const view = useRunUiSelector((state) => state.defense);
  const bridge = useRunUiBridge();
  const locale = useHudLocale();
  const t = defenseStrings(locale);
  useEffect(() => {
    if (view === null) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.repeat) return;
      const command = altarCommandForKey(event.code, view);
      if (command === null) return;
      event.preventDefault();
      bridge.defense?.(command);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, bridge]);
  if (view === null || view.phase === "OVER") return null;
  return <AltarPanel view={view} t={t} send={(c) => bridge.defense?.(c)} />;
}

/**
 * Solenne's bar wired to the store, for the HUD's top-centre column: a boss bar stacks under it
 * there instead of drawing over it. Renders nothing outside a defense run.
 */
export function ConnectedGoddessBar() {
  const view = useRunUiSelector((state) => state.defense);
  const t = defenseStrings(useHudLocale());
  if (view === null || view.phase === "OVER") return null;
  return <GoddessBar view={view} t={t} />;
}
