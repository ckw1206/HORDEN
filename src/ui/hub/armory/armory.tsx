/**
 * `ui/hub/armory/armory` — `Armory` (`08` §16.2), the Armory tab after Laboratory: the class
 * switcher (native radios, so `←`/`→` move inside it), the class's slot grid, the inventory
 * with its slot and rarity filters, the item card and the materials bar. Rarity is shown as a
 * colour swatch and as a word (`08` §12). A disabled control is a native disabled button with
 * no click handler, and the sentence under it says why. Salvage of an Epic or Ultimate item
 * asks first (C14). The view is a hook-free tree; the container binds it to the store, the
 * port and the toast timer.
 */

import { useEffect, useState } from "react";
import { useStore } from "zustand";
import type { GearRarity, GearSlot } from "@/content/keys";
import type { HubPort, ProfileReadModel } from "@/core/contracts";
import {
  Confirm,
  DEFAULT_LOCALE,
  gearStrings,
  Notice,
  scheduleDismiss,
  ToastView,
  type Locale,
} from "../../root/kit";
import { createArmoryStore } from "./armory-store";
import { armoryStrings, CAMP_REFUSAL_KEY } from "./armory-strings";
import {
  armoryDoneText,
  buildArmoryView,
  FILTER_ALL,
  type ArmoryActionView,
  type ArmoryChip,
  type ArmoryView,
} from "./armory-view";

/** What the tab's controls do; the container wires each to the store. */
export interface ArmoryActions {
  readonly onClass: (classId: string) => void;
  readonly onSelectItem: (uid: number) => void;
  /** An empty doll slot filters the inventory to that slot. */
  readonly onEmptySlot: (slot: GearSlot) => void;
  readonly onSlotFilter: (slot: GearSlot | null) => void;
  readonly onRarityFilter: (rarity: GearRarity | null) => void;
  readonly onEquip: (uid: number) => void;
  readonly onUnequip: (slot: GearSlot) => void;
  readonly onUpgrade: (uid: number) => void;
  readonly onSelectAffix: (index: number) => void;
  readonly onReroll: (uid: number) => void;
  /** Salvage: asks first for an Epic or Ultimate item, otherwise salvages. */
  readonly onSalvage: (uid: number, confirm: boolean) => void;
  readonly onConfirmSalvage: (uid: number) => void;
  readonly onCancelSalvage: () => void;
}

export interface ArmoryViewProps {
  readonly view: ArmoryView;
  readonly actions: ArmoryActions;
  readonly locale?: Locale;
  readonly slotFilter: GearSlot | null;
  readonly rarityFilter: GearRarity | null;
  readonly rerollIndex: number | null;
  /** The C13 toast after a committed action, or `null`. */
  readonly toast: string | null;
  /** The C13 notice for a refused action, or `null`. */
  readonly refusal: string | null;
  readonly pending: boolean;
}

function RarityTag({ rarity, word }: { readonly rarity: GearRarity; readonly word: string }) {
  return (
    <span className="hz-armory-rarity" data-rarity={rarity} data-testid="armory-rarity-word">
      {word}
    </span>
  );
}

function Cell(props: {
  readonly chip: ArmoryChip;
  readonly testId: string;
  readonly onClick: () => void;
}) {
  const { chip } = props;
  return (
    <button
      type="button"
      className="hz-armory-cell"
      data-rarity={chip.rarity}
      data-selected={chip.selected ? "true" : "false"}
      data-testid={props.testId}
      aria-pressed={chip.selected}
      onClick={props.onClick}
    >
      <span className="hz-armory-slotword">{chip.slotWord}</span>
      <span className="hz-armory-itemname">
        {chip.name} +{chip.level}
      </span>
      <RarityTag rarity={chip.rarity} word={chip.rarityWord} />
    </button>
  );
}

function Action(props: {
  readonly id: string;
  readonly action: ArmoryActionView;
  readonly pending: boolean;
  readonly variant?: "primary" | "secondary" | "danger";
  readonly onClick: () => void;
}) {
  const enabled = props.action.enabled && !props.pending;
  return (
    <div className="hz-armory-action">
      <button
        type="button"
        className="hz-btn"
        data-variant={props.variant ?? "secondary"}
        data-testid={`armory-${props.id}`}
        disabled={!enabled}
        onClick={enabled ? props.onClick : undefined}
      >
        {props.action.label}
      </button>
      {props.action.amountText === null ? null : (
        <span className="hz-armory-amount" data-testid={`armory-${props.id}-amount`}>
          {props.action.amountText}
        </span>
      )}
      {props.action.reason === null ? null : (
        <span className="hz-armory-reason" data-testid={`armory-${props.id}-reason`}>
          {props.action.reason}
        </span>
      )}
    </div>
  );
}

export function ArmoryTabView({
  view,
  actions,
  locale = DEFAULT_LOCALE,
  slotFilter,
  rarityFilter,
  rerollIndex,
  toast,
  refusal,
  pending,
}: ArmoryViewProps) {
  const t = armoryStrings(locale);
  const gear = gearStrings(locale);
  const card = view.card;
  return (
    <main
      className="hz-screen hz-v2 hz-armory"
      lang={locale}
      data-testid="armory"
      aria-labelledby="hz-armory-title"
    >
      <section className="hz-window hz-armory-window">
        <header className="hz-window-bar">
          <h1 id="hz-armory-title" className="hz-window-title" tabIndex={-1}>
            {t.heading}
          </h1>
          <span className="hz-lab-caption">{t.caption}</span>
        </header>
        <div className="hz-window-body hz-armory-body">
          <div className="hz-armory-left">
            <fieldset className="hz-armory-class-group" data-testid="armory-class-group">
              <legend className="hz-visually-hidden">{t.classLegend}</legend>
              {view.classes.map((entry) => (
                <label
                  key={entry.id}
                  className="hz-armory-class"
                  data-checked={entry.selected ? "true" : "false"}
                >
                  <input
                    type="radio"
                    className="hz-visually-hidden"
                    name="armory-class"
                    checked={entry.selected}
                    data-testid={`armory-class-${entry.id}`}
                    data-autofocus={entry.selected ? "true" : undefined}
                    onChange={() => actions.onClass(entry.id)}
                  />
                  {entry.name}
                </label>
              ))}
            </fieldset>
            <h2 className="hz-armory-sub">{t.paperDoll}</h2>
            <ul className="hz-armory-doll" data-testid="armory-doll">
              {view.slots.map((cell) => (
                <li key={cell.slot} data-testid={`armory-slot-${cell.slot}`}>
                  {cell.item === null ? (
                    <button
                      type="button"
                      className="hz-armory-cell"
                      data-selected="false"
                      data-testid={`armory-slot-${cell.slot}-empty`}
                      onClick={() => actions.onEmptySlot(cell.slot)}
                    >
                      <span className="hz-armory-slotword">{cell.label}</span>
                      <span className="hz-armory-itemname">{t.slotEmpty}</span>
                    </button>
                  ) : (
                    <Cell
                      chip={cell.item}
                      testId={`armory-slot-${cell.slot}-item`}
                      onClick={() => actions.onSelectItem(cell.item?.uid ?? 0)}
                    />
                  )}
                </li>
              ))}
            </ul>
            <h2 className="hz-armory-sub">
              {t.inventory}{" "}
              <span
                className="hz-armory-count"
                data-over={view.over ? "true" : "false"}
                data-testid="armory-count"
              >
                {view.countText}
              </span>
              {view.over ? (
                <span className="hz-tag" data-kind="status" data-testid="armory-over">
                  {t.inventoryOver}
                </span>
              ) : null}
            </h2>
            <div className="hz-armory-filters">
              <label>
                {t.filterSlot}
                <select
                  data-testid="armory-filter-slot"
                  value={slotFilter ?? FILTER_ALL}
                  onChange={(event) =>
                    actions.onSlotFilter(
                      event.target.value === FILTER_ALL ? null : (event.target.value as GearSlot),
                    )
                  }
                >
                  {view.slotOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.filterRarity}
                <select
                  data-testid="armory-filter-rarity"
                  value={rarityFilter ?? FILTER_ALL}
                  onChange={(event) =>
                    actions.onRarityFilter(
                      event.target.value === FILTER_ALL ? null : (event.target.value as GearRarity),
                    )
                  }
                >
                  {view.rarityOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {view.inventory.length === 0 ? (
              <p className="hz-help" data-testid="armory-empty">
                {t.inventoryEmpty}
              </p>
            ) : (
              <ul className="hz-armory-list" data-testid="armory-list">
                {view.inventory.map((chip) => (
                  <li key={chip.uid}>
                    <Cell
                      chip={chip}
                      testId={`armory-item-${chip.uid}`}
                      onClick={() => actions.onSelectItem(chip.uid)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="hz-armory-right">
            <p className="hz-armory-bar" data-testid="armory-materials" aria-label={t.materials}>
              <span data-testid="armory-gold">
                {gear.gold} {view.gold}
              </span>
              <span data-testid="armory-shards">
                {gear.emberShards} {view.shards}
              </span>
              <span data-testid="armory-cores">
                {gear.aetherCores} {view.cores}
              </span>
            </p>
            {card === null ? (
              <p className="hz-help" data-testid="armory-no-selection">
                {t.noSelection}
              </p>
            ) : (
              <article className="hz-armory-card" data-testid="armory-card" data-uid={card.uid}>
                <div className="hz-armory-card-head">
                  <span data-testid="armory-card-name">{card.name}</span>
                  <RarityTag rarity={card.rarity} word={card.rarityWord} />
                  {card.equippedHere ? (
                    <span className="hz-tag" data-kind="status" data-testid="armory-card-equipped">
                      {t.equipped}
                    </span>
                  ) : null}
                </div>
                <p className="hz-armory-meta" data-testid="armory-card-meta">
                  {[card.slotWord, card.classText, card.weaponWord, card.levelText]
                    .filter((part) => part !== null)
                    .join(" · ")}
                </p>
                <ul className="hz-armory-lines" data-testid="armory-lines">
                  {card.lines.map((line) => (
                    <li
                      key={line.id}
                      className="hz-armory-line"
                      data-testid={`armory-line-${line.id}`}
                    >
                      {line.affixIndex === null ? (
                        <>
                          <span className="hz-armory-word">{t.implicit}</span>
                          <span>
                            {line.label} {line.value}
                          </span>
                        </>
                      ) : (
                        <label>
                          <input
                            type="radio"
                            name="armory-affix"
                            checked={rerollIndex === line.affixIndex}
                            aria-label={`${t.rerollPick}: ${line.word ?? ""}`}
                            data-testid={`armory-affix-pick-${line.affixIndex}`}
                            onChange={() => actions.onSelectAffix(line.affixIndex ?? 0)}
                          />
                          <span className="hz-armory-word">{line.word}</span>
                          <span>
                            {"· "}
                            {line.label} {line.value}
                          </span>
                        </label>
                      )}
                      {line.next === null ? null : (
                        <span className="hz-armory-next" data-testid={`armory-next-${line.id}`}>
                          {t.nextLevel}: {line.next}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                {card.maxed ? <p className="hz-armory-meta">{t.maxLevelLine}</p> : null}
                <p className="hz-armory-meta" data-testid="armory-rerolls">
                  {card.rerollsText}
                </p>
                <div className="hz-armory-actions">
                  <Action
                    id="equip"
                    action={card.equip}
                    pending={pending}
                    variant="primary"
                    onClick={() =>
                      card.equip.mode === "unequip"
                        ? actions.onUnequip(card.equip.slot)
                        : actions.onEquip(card.uid)
                    }
                  />
                  <Action
                    id="upgrade"
                    action={card.upgrade}
                    pending={pending}
                    onClick={() => actions.onUpgrade(card.uid)}
                  />
                  <Action
                    id="reroll"
                    action={card.reroll}
                    pending={pending}
                    onClick={() => actions.onReroll(card.uid)}
                  />
                  <Action
                    id="salvage"
                    action={card.salvage}
                    pending={pending}
                    variant="danger"
                    onClick={() => actions.onSalvage(card.uid, card.salvage.confirm)}
                  />
                </div>
                {card.confirmMessage === null ? null : (
                  <Confirm
                    title={t.confirmTitle}
                    message={card.confirmMessage}
                    safeLabel={t.confirmKeep}
                    confirmLabel={t.confirmSalvage}
                    onSafe={actions.onCancelSalvage}
                    onConfirm={() => actions.onConfirmSalvage(card.uid)}
                    testId="armory-confirm"
                  />
                )}
              </article>
            )}
          </div>
        </div>
      </section>
      <div className="hz-armory-notice" aria-live="polite" data-testid="armory-notice">
        {toast === null ? null : <ToastView text={`✓ ${toast}`} testId="armory-toast" />}
        {refusal === null ? null : <Notice text={refusal} tone="warning" testId="armory-refusal" />}
      </div>
    </main>
  );
}

export interface ArmoryProps {
  readonly port: Pick<
    HubPort,
    "equipItem" | "upgradeItem" | "rerollAffix" | "salvageItem" | "readProfile"
  >;
  readonly profile: ProfileReadModel;
  /** The class the tab opens on: the highlighted creature's class (`08` §16.2). */
  readonly classId: string;
  readonly locale?: Locale;
  /** The re-read durable profile after each committed action, for the host's chips. */
  readonly onProfileChange?: (profile: ProfileReadModel) => void;
}

/** The Armory bound to a port; every figure is re-read after each committed action. */
export function Armory({
  port,
  profile,
  classId,
  locale = DEFAULT_LOCALE,
  onProfileChange,
}: ArmoryProps) {
  const [store] = useState(() => createArmoryStore(port, profile, classId));
  const state = useStore(store);
  const { done, dismiss } = state;
  useEffect(() => (done === null ? undefined : scheduleDismiss(dismiss)), [done, dismiss]);
  const t = armoryStrings(locale);
  /** Run `action`, then hand the host the durable profile if it committed. */
  const commit = async (action: () => Promise<void>): Promise<void> => {
    await action();
    if (store.getState().done !== null) onProfileChange?.(store.getState().profile);
  };
  return (
    <ArmoryTabView
      view={buildArmoryView(state, locale)}
      locale={locale}
      slotFilter={state.slotFilter}
      rarityFilter={state.rarityFilter}
      rerollIndex={state.rerollIndex}
      toast={done === null ? null : armoryDoneText(done, locale)}
      refusal={state.refusal === null ? null : t[CAMP_REFUSAL_KEY[state.refusal]]}
      pending={state.pending}
      actions={{
        onClass: state.selectClass,
        onSelectItem: state.selectItem,
        onEmptySlot: state.setSlotFilter,
        onSlotFilter: state.setSlotFilter,
        onRarityFilter: state.setRarityFilter,
        onEquip: (uid) => void commit(() => state.equip(uid)),
        onUnequip: (slot) => void commit(() => state.unequip(slot)),
        onUpgrade: (uid) => void commit(() => state.upgrade(uid)),
        onSelectAffix: state.selectAffix,
        onReroll: (uid) => void commit(() => state.reroll(uid)),
        onSalvage: (uid, confirm) =>
          confirm ? state.askSalvage() : void commit(() => state.salvage(uid)),
        onConfirmSalvage: (uid) => void commit(() => state.salvage(uid)),
        onCancelSalvage: state.cancelSalvage,
      }}
    />
  );
}
