/**
 * `ui/hub/armory/armory` — `Armory` (`08` §16.2), the Armory tab after Collection: the class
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
  GameIcon,
  gearStrings,
  Notice,
  scheduleDismiss,
  ToastView,
  type Locale,
} from "../../root/kit";
import { createArmoryStore, type ArmoryBagTab } from "./armory-store";
import { armoryStrings, CAMP_REFUSAL_KEY } from "./armory-strings";
import {
  armoryDoneFailed,
  armoryDoneText,
  buildArmoryView,
  FILTER_ALL,
  type ArmoryActionView,
  type ArmoryGlyphPanel,
  type ArmoryGlyphView,
  type ArmoryChip,
  type ArmoryLineView,
  type ArmoryView,
} from "./armory-view";

/** What the tab's controls do; the container wires each to the store. */
export interface ArmoryActions {
  readonly onClass: (classId: string) => void;
  readonly onSelectItem: (uid: number) => void;
  /** An empty doll slot filters the inventory to that slot. */
  readonly onEmptySlot: (slot: GearSlot) => void;
  readonly onSlotFilter: (slot: GearSlot | null) => void;
  /** `08` §16.2 — switch the inventory window's tab. */
  readonly onBagTab?: (tab: ArmoryBagTab) => void;
  readonly onRarityFilter: (rarity: GearRarity | null) => void;
  readonly onEquip: (uid: number) => void;
  readonly onUnequip: (slot: GearSlot) => void;
  readonly onUpgrade: (uid: number) => void;
  readonly onAwaken: (uid: number) => void;
  readonly onRepair: (uid: number) => void;
  readonly onSelectAffix: (index: number) => void;
  readonly onReroll: (uid: number) => void;
  /** Salvage: asks first for an Epic or Ultimate item, otherwise salvages. */
  readonly onSalvage: (uid: number, confirm: boolean) => void;
  readonly onConfirmSalvage: (uid: number) => void;
  readonly onCancelSalvage: () => void;
  /** `08` §16.2 — batch salvage: opens its confirm dialog, then salvages `uids`. */
  readonly onBatchSalvage?: () => void;
  readonly onConfirmBatchSalvage?: (uids: readonly number[]) => void;
  readonly onCancelBatchSalvage?: () => void;
  /** `R-23.40` — socket a glyph in weapon `itemUid`, or take it out with `null`. */
  readonly onSocketGlyph?: (glyphUid: number, itemUid: number | null) => void;
  readonly onFuseGlyph?: (glyphUid: number) => void;
  readonly onRerollGlyph?: (glyphUid: number) => void;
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
  /** The toast reports an upgrade attempt that did not succeed (`R-23.24`). */
  readonly toastFailed?: boolean;
  /** The C13 notice for a refused action, or `null`. */
  readonly refusal: string | null;
  readonly pending: boolean;
  /** Items with a uid above this are new since the last visit and wear a red pip; `undefined` marks none. */
  readonly newAbove?: number | undefined;
}

function RarityTag({ rarity, word }: { readonly rarity: GearRarity; readonly word: string }) {
  return (
    <span className="hz-armory-rarity" data-rarity={rarity} data-testid="armory-rarity-word">
      {word}
    </span>
  );
}

/** A 56px rarity-tiled item button: icon, `+level` badge, corner class letter for another class's item. */
function Tile(props: {
  readonly chip: ArmoryChip;
  readonly testId: string;
  readonly onClick: () => void;
  /** An item first seen on this visit: a small red pip and the word for a screen reader. */
  readonly isNew?: boolean;
  readonly newWord?: string;
}) {
  const { chip } = props;
  return (
    <button
      type="button"
      className="hz-armory-tile"
      data-new={props.isNew === true ? "true" : undefined}
      data-rarity={chip.rarity}
      data-selected={chip.selected ? "true" : "false"}
      data-other-class={chip.otherClassLetter === null ? undefined : "true"}
      data-testid={props.testId}
      aria-pressed={chip.selected}
      onClick={props.onClick}
    >
      <GameIcon iconId={chip.iconId} name={chip.name} size={32} />
      <span className="hz-armory-badge" aria-hidden="true">
        +{chip.level}
      </span>
      {chip.otherClassLetter === null ? null : (
        <span className="hz-armory-corner" aria-hidden="true">
          {chip.otherClassLetter}
        </span>
      )}
      {props.isNew === true ? <span className="hz-armory-newpip" aria-hidden="true" /> : null}
      <span className="hz-visually-hidden">
        {props.isNew === true ? `${props.newWord ?? ""} ` : ""}
        {chip.name} +{chip.level} <RarityTag rarity={chip.rarity} word={chip.rarityWord} />
      </span>
    </button>
  );
}

/** One Equipped row: the tile, the slot word, the item name and the rarity mark with its word. */
function DollRow(props: {
  readonly chip: ArmoryChip;
  readonly testId: string;
  readonly onClick: () => void;
}) {
  const { chip } = props;
  return (
    <div className="hz-armory-row">
      <Tile chip={chip} testId={props.testId} onClick={props.onClick} />
      <span className="hz-armory-rowtext">
        <span className="hz-armory-slotword">{chip.slotWord}</span>
        <span className="hz-armory-itemname">
          {chip.name} +{chip.level}
        </span>
        <span className="hz-armory-mark" data-testid="armory-row-mark">
          <span aria-hidden="true">{chip.rarityMark}</span> {chip.rarityWord}
        </span>
      </span>
    </div>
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
        <span>{props.action.label}</span>
        {props.action.amountText === null ? null : (
          <span className="hz-armory-amount" data-testid={`armory-${props.id}-amount`}>
            {props.action.amountText}
          </span>
        )}
      </button>
      {props.action.reason === null ? null : (
        <span className="hz-armory-reason" data-testid={`armory-${props.id}-reason`}>
          {props.action.reason}
        </span>
      )}
    </div>
  );
}

/** One glyph with its Socket or Remove, Fuse and Reroll controls (`R-23.40`, `R-23.41`). */
function GlyphRow(props: {
  readonly glyph: ArmoryGlyphView;
  readonly pending: boolean;
  readonly actions: ArmoryActions;
}) {
  const { glyph, pending, actions } = props;
  return (
    <li className="hz-armory-glyph" data-testid={`armory-glyph-${glyph.uid}`}>
      <span className="hz-armory-itemname">{glyph.name}</span>
      <span className="hz-armory-word">{glyph.subText}</span>
      <div className="hz-armory-glyph-actions">
        <Action
          id={`glyph-${glyph.uid}-place`}
          action={glyph.place}
          pending={pending}
          onClick={() => actions.onSocketGlyph?.(glyph.uid, glyph.place.target)}
        />
        <Action
          id={`glyph-${glyph.uid}-fuse`}
          action={glyph.fuse}
          pending={pending}
          onClick={() => actions.onFuseGlyph?.(glyph.uid)}
        />
        <Action
          id={`glyph-${glyph.uid}-reroll`}
          action={glyph.reroll}
          pending={pending}
          onClick={() => actions.onRerollGlyph?.(glyph.uid)}
        />
      </div>
    </li>
  );
}

/** A weapon card's glyphs: the sockets and their lines, then the loose glyphs (`R-23.40`). */
function GlyphPanel(props: {
  readonly panel: ArmoryGlyphPanel;
  readonly looseLabel: string;
  readonly pending: boolean;
  readonly actions: ArmoryActions;
}) {
  const { panel, pending, actions } = props;
  return (
    <div className="hz-armory-lines" data-testid="armory-glyphs">
      {panel.mastery.map((line) => (
        <p key={line} className="hz-armory-meta" data-testid="armory-mastery">
          {line}
        </p>
      ))}
      <span className="hz-armory-label">{panel.heading}</span>
      {panel.lines.map((line) => (
        <p key={line.id} className="hz-armory-line" data-testid={`armory-line-${line.id}`}>
          <span className="hz-armory-statname">{line.label}</span>
          <span className="hz-armory-val">{line.value}</span>
        </p>
      ))}
      <ul className="hz-armory-glyphs">
        {panel.socketed.map((glyph) => (
          <GlyphRow key={glyph.uid} glyph={glyph} pending={pending} actions={actions} />
        ))}
      </ul>
      {panel.emptyText === null ? null : <p className="hz-armory-meta">{panel.emptyText}</p>}
      {panel.loose.length === 0 ? null : (
        <>
          <span className="hz-armory-label">{props.looseLabel}</span>
          <ul className="hz-armory-glyphs" data-scroll="true" data-testid="armory-glyphs-loose">
            {panel.loose.map((glyph) => (
              <GlyphRow key={glyph.uid} glyph={glyph} pending={pending} actions={actions} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** The current value, then the greyed next-level value once there is one. */
function LineValue({
  line,
  nextWord,
}: {
  readonly line: ArmoryLineView;
  readonly nextWord: string;
}) {
  return (
    <>
      <span className="hz-armory-statname">{line.label}</span>
      <span className="hz-armory-val">{line.value}</span>
      {line.next === null ? null : (
        <span className="hz-armory-next" data-testid={`armory-next-${line.id}`}>
          <span aria-hidden="true">→ </span>
          <span className="hz-visually-hidden">{nextWord}: </span>
          {line.next}
        </span>
      )}
      {line.inert === null ? null : (
        <span className="hz-tag" data-kind="status" data-testid={`armory-inert-${line.id}`}>
          {line.inert}
        </span>
      )}
    </>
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
  toastFailed,
  refusal,
  pending,
  newAbove,
}: ArmoryViewProps) {
  const t = armoryStrings(locale);
  const gear = gearStrings(locale);
  const card = view.card;
  const at = view.classes.findIndex((entry) => entry.selected);
  const step = (by: number): void => {
    const target = view.classes[(at + by + view.classes.length) % view.classes.length];
    if (target !== undefined) actions.onClass(target.id);
  };
  return (
    <main
      className="hz-screen hz-v2 hz-armory"
      lang={locale}
      data-testid="armory"
      aria-labelledby="hz-armory-title"
    >
      <div className="hz-armory-header">
        <h1 id="hz-armory-title" className="hz-visually-hidden" tabIndex={-1}>
          {t.heading}
        </h1>
        <span className="hz-armory-label" aria-hidden="true">
          {t.classLegend}
        </span>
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
        <button
          type="button"
          className="hz-btn hz-armory-step"
          data-testid="armory-class-prev"
          aria-label={t.classPrev}
          onClick={() => step(-1)}
        >
          ←
        </button>
        <button
          type="button"
          className="hz-btn hz-armory-step"
          data-testid="armory-class-next"
          aria-label={t.classNext}
          onClick={() => step(1)}
        >
          →
        </button>
        <span className="hz-armory-label hz-armory-materials-label" aria-hidden="true">
          {t.materials}
        </span>
        <p className="hz-armory-bar" data-testid="armory-materials" aria-label={t.materials}>
          <span className="hz-armory-chip" data-shape="gold" data-testid="armory-gold">
            <i aria-hidden="true" />
            {gear.gold} {view.gold}
          </span>
          <span className="hz-armory-chip" data-shape="diamond" data-testid="armory-shards">
            <i aria-hidden="true" />
            {gear.emberShards} {view.shards}
          </span>
          <span className="hz-armory-chip" data-shape="round" data-testid="armory-cores">
            <i aria-hidden="true" />
            {gear.aetherCores} {view.cores}
          </span>
          <span className="hz-armory-chip" data-shape="round" data-testid="armory-sigils">
            <i aria-hidden="true" />
            {t.sigils} {view.sigils}
          </span>
          <span className="hz-armory-chip" data-shape="round" data-testid="armory-warden-seals">
            <i aria-hidden="true" />
            {gear.wardenSeals} {view.wardenSeals}
          </span>
          <span className="hz-armory-chip" data-shape="round" data-testid="armory-hardened-seals">
            <i aria-hidden="true" />
            {gear.hardenedSeals} {view.hardenedSeals}
          </span>
          <span className="hz-armory-chip" data-shape="ink" data-testid="armory-ink">
            <i aria-hidden="true" />
            {gear.ink} {view.ink}
          </span>
        </p>
      </div>
      <div className="hz-armory-body">
        <section className="hz-window hz-armory-equipped" aria-labelledby="hz-armory-equipped">
          <header className="hz-window-bar">
            <h2 id="hz-armory-equipped" className="hz-window-title">
              {t.paperDoll} · {view.classes[at]?.name}
            </h2>
          </header>
          <ul className="hz-window-body hz-armory-doll" data-testid="armory-doll">
            {view.slots.map((cell) => (
              <li key={cell.slot} data-testid={`armory-slot-${cell.slot}`}>
                {cell.item === null ? (
                  <button
                    type="button"
                    className="hz-armory-row hz-armory-empty"
                    data-testid={`armory-slot-${cell.slot}-empty`}
                    onClick={() => actions.onEmptySlot(cell.slot)}
                  >
                    <span className="hz-armory-tile" aria-hidden="true">
                      <GameIcon iconId={`gear_${cell.slot}`} name="" size={32} />
                    </span>
                    <span className="hz-armory-rowtext">
                      <span className="hz-armory-slotword">{cell.label}</span>
                      <span className="hz-armory-itemname">{t.slotEmpty}</span>
                    </span>
                  </button>
                ) : (
                  <DollRow
                    chip={cell.item}
                    testId={`armory-slot-${cell.slot}-item`}
                    onClick={() => actions.onSelectItem(cell.item?.uid ?? 0)}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
        <section className="hz-window hz-armory-inventory" aria-labelledby="hz-armory-inventory">
          <header className="hz-window-bar">
            <h2 id="hz-armory-inventory" className="hz-visually-hidden">
              {t.inventory}
            </h2>
            <div className="hz-armory-tabs" role="tablist" aria-label={t.inventory}>
              {view.bagTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`hz-armory-tab-${tab.id}`}
                  className="hz-armory-tab"
                  aria-selected={tab.selected}
                  aria-controls="hz-armory-tabpanel"
                  data-testid={`armory-tab-${tab.id}`}
                  onClick={() => actions.onBagTab?.(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span
              className="hz-armory-count"
              data-over={view.over ? "true" : "false"}
              data-testid="armory-count"
            >
              {view.countText}
            </span>
          </header>
          <div
            className="hz-window-body"
            role="tabpanel"
            id="hz-armory-tabpanel"
            aria-labelledby={`hz-armory-tab-${view.bagTab}`}
          >
            {view.over ? (
              <span className="hz-tag" data-kind="status" data-testid="armory-over">
                {t.inventoryOver}
              </span>
            ) : null}
            {view.bagTab === "materials" ? (
              <>
                <ul className="hz-armory-mats" data-testid="armory-mats">
                  {view.materialRows.map((row) => (
                    <li key={row.id} data-testid={`armory-mat-${row.id}`}>
                      <span className="hz-armory-chip" data-shape={row.shape}>
                        <i aria-hidden="true" />
                        {row.name}
                      </span>
                      <strong data-testid={`armory-mat-${row.id}-amount`}>{row.amount}</strong>
                    </li>
                  ))}
                </ul>
                <p className="hz-armory-note" data-testid="armory-marks-note">
                  {view.marksNote}
                </p>
              </>
            ) : (
              <>
                <div className="hz-armory-filters">
                  {view.bagTab === "apparel" ? (
                    <div className="hz-armory-filter">
                      <span className="hz-armory-label" aria-hidden="true">
                        {t.filterSlot}
                      </span>
                      <button
                        type="button"
                        className="hz-btn"
                        data-testid="armory-filter-slot"
                        data-active={slotFilter === null ? "false" : "true"}
                        onClick={() => actions.onSlotFilter(view.slotNext)}
                      >
                        {view.slotFilterText}
                      </button>
                    </div>
                  ) : null}
                  <div className="hz-armory-filter">
                    <span className="hz-armory-label" aria-hidden="true">
                      {t.filterRarity}
                    </span>
                    <div
                      className="hz-seg"
                      role="radiogroup"
                      aria-label={t.filterRarity}
                      data-testid="armory-filter-rarity"
                    >
                      {view.rarityOptions.map((option) => {
                        const checked = (rarityFilter ?? FILTER_ALL) === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            role="radio"
                            aria-checked={checked}
                            aria-label={option.label}
                            title={option.label}
                            data-testid={`armory-filter-rarity-${option.id}`}
                            onClick={() =>
                              actions.onRarityFilter(
                                option.id === FILTER_ALL ? null : (option.id as GearRarity),
                              )
                            }
                          >
                            {option.mark}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                {view.inventory.length === 0 ? (
                  <p className="hz-help" data-testid="armory-empty">
                    {t.inventoryEmpty}
                  </p>
                ) : (
                  <ul className="hz-armory-grid" data-testid="armory-list">
                    {view.inventory.map((chip) => (
                      <li key={chip.uid}>
                        <Tile
                          chip={chip}
                          testId={`armory-item-${chip.uid}`}
                          isNew={newAbove !== undefined && chip.uid > newAbove}
                          newWord={t.newItem}
                          onClick={() => actions.onSelectItem(chip.uid)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                <p className="hz-armory-note" data-testid="armory-note">
                  {t.sortNote}
                </p>
                <div className="hz-armory-batch">
                  <Action
                    id="batch-salvage"
                    action={view.batch}
                    pending={pending}
                    variant="danger"
                    onClick={() => actions.onBatchSalvage?.()}
                  />
                  <p className="hz-armory-note" data-testid="armory-batch-note">
                    {t.batchNote}
                  </p>
                </div>
                {view.batch.confirmMessage === null ? null : (
                  <Confirm
                    title={t.batchTitle}
                    message={view.batch.confirmMessage}
                    safeLabel={t.batchKeep}
                    confirmLabel={t.confirmSalvage}
                    onSafe={() => actions.onCancelBatchSalvage?.()}
                    onConfirm={() => actions.onConfirmBatchSalvage?.(view.batch.uids)}
                    testId="armory-batch-confirm"
                  />
                )}
              </>
            )}
          </div>
        </section>
        <section className="hz-window hz-armory-cardwin" aria-label={t.heading}>
          <div className="hz-window-body">
            {card === null ? (
              <p className="hz-help" data-testid="armory-no-selection">
                {t.noSelection}
              </p>
            ) : (
              <article className="hz-armory-card" data-testid="armory-card" data-uid={card.uid}>
                <div className="hz-armory-card-head" data-rarity={card.rarity}>
                  <span className="hz-armory-icon" aria-hidden="true">
                    <GameIcon iconId={card.iconId} name={card.name} size={40} />
                  </span>
                  <span className="hz-armory-card-title">
                    <span data-testid="armory-card-name">{card.name}</span>
                    <span className="hz-armory-card-sub" data-testid="armory-card-meta">
                      <span aria-hidden="true">{card.rarityMark}</span>{" "}
                      <RarityTag rarity={card.rarity} word={card.rarityWord} /> · {card.slotWord} ·
                      +{card.level}
                    </span>
                  </span>
                  {card.equippedHere ? (
                    <span className="hz-tag" data-kind="status" data-testid="armory-card-equipped">
                      {t.equipped}
                    </span>
                  ) : null}
                  {card.broken ? (
                    <span className="hz-tag" data-kind="warning" data-testid="armory-card-broken">
                      {t.brokenTag}
                    </span>
                  ) : null}
                </div>
                <div className="hz-armory-tags">
                  <span className="hz-tag" data-kind="category">
                    {card.classText}
                  </span>
                  {card.weaponWord === null ? null : (
                    <span className="hz-tag">{card.weaponWord}</span>
                  )}
                  <span className="hz-tag">{card.levelText}</span>
                  <span
                    className="hz-tag hz-armory-stars"
                    data-testid="armory-stars"
                    data-stars={card.awakening}
                    aria-label={card.starsText}
                    title={card.starsText}
                  >
                    {card.starsMark}
                  </span>
                  <span className="hz-tag" data-testid="armory-rerolls">
                    {card.rerollsText}
                  </span>
                </div>
                <div className="hz-armory-lines" data-testid="armory-lines">
                  <span className="hz-armory-label">{t.implicit}</span>
                  {card.lines
                    .filter((line) => line.affixIndex === null)
                    .map((line) => (
                      <p
                        key={line.id}
                        className="hz-armory-line"
                        data-testid={`armory-line-${line.id}`}
                      >
                        <LineValue line={line} nextWord={t.nextLevel} />
                      </p>
                    ))}
                  <span className="hz-armory-label">{t.affixesHead}</span>
                  <div role="radiogroup" aria-label={t.rerollPick} className="hz-armory-affixes">
                    {card.lines
                      .filter((line) => line.affixIndex !== null)
                      .map((line) => (
                        <label
                          key={line.id}
                          className="hz-armory-line hz-armory-affix"
                          data-selected={rerollIndex === line.affixIndex ? "true" : "false"}
                          data-testid={`armory-line-${line.id}`}
                        >
                          <input
                            type="radio"
                            className="hz-visually-hidden"
                            name="armory-affix"
                            checked={rerollIndex === line.affixIndex}
                            aria-label={`${t.rerollPick}: ${line.word ?? ""}`}
                            data-testid={`armory-affix-pick-${line.affixIndex}`}
                            onChange={() => actions.onSelectAffix(line.affixIndex ?? 0)}
                          />
                          <span className="hz-armory-box" aria-hidden="true" />
                          <span className="hz-armory-word">{line.word}</span>
                          <LineValue line={line} nextWord={t.nextLevel} />
                        </label>
                      ))}
                  </div>
                </div>
                {card.glyphs === null ? null : (
                  <GlyphPanel
                    panel={card.glyphs}
                    looseLabel={t.glyphsLoose}
                    pending={pending}
                    actions={actions}
                  />
                )}
                {card.maxed ? <p className="hz-armory-meta">{t.maxLevelLine}</p> : null}
                {card.brokenText === null ? null : (
                  <p className="hz-armory-meta" data-testid="armory-broken-text">
                    {card.brokenText}
                  </p>
                )}
                {card.oddsText === null ? null : (
                  <p className="hz-armory-meta" data-testid="armory-odds">
                    {card.oddsText}
                  </p>
                )}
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
                  {card.awaken === null ? null : (
                    <Action
                      id="awaken"
                      action={card.awaken}
                      pending={pending}
                      variant="primary"
                      onClick={() => actions.onAwaken(card.uid)}
                    />
                  )}
                  {card.repair === null ? null : (
                    <Action
                      id="repair"
                      action={card.repair}
                      pending={pending}
                      variant="primary"
                      onClick={() => actions.onRepair(card.uid)}
                    />
                  )}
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
        </section>
      </div>
      <div className="hz-armory-notice" aria-live="polite" data-testid="armory-notice">
        {toast === null ? null : (
          <ToastView text={`${toastFailed === true ? "✕" : "✓"} ${toast}`} testId="armory-toast" />
        )}
        {refusal === null ? null : <Notice text={refusal} tone="warning" testId="armory-refusal" />}
      </div>
    </main>
  );
}

export interface ArmoryProps {
  readonly port: Pick<
    HubPort,
    | "equipItem"
    | "upgradeItem"
    | "awakenItem"
    | "repairItem"
    | "rerollAffix"
    | "salvageItem"
    | "socketGlyph"
    | "fuseGlyph"
    | "rerollGlyph"
    | "readProfile"
  >;
  readonly profile: ProfileReadModel;
  /** The class the tab opens on: the highlighted creature's class (`08` §16.2). */
  readonly classId: string;
  readonly locale?: Locale;
  /** The re-read durable profile after each committed action, for the host's chips. */
  readonly onProfileChange?: (profile: ProfileReadModel) => void;
  /** The highest item uid already seen before this visit (`SettingsModel.armorySeenUid`); items above it are new. */
  readonly seenUid?: number | undefined;
}

/** The Armory bound to a port; every figure is re-read after each committed action. */
export function Armory({
  port,
  profile,
  classId,
  locale = DEFAULT_LOCALE,
  onProfileChange,
  seenUid,
}: ArmoryProps) {
  // Fixed for the visit: the host marks the items seen when the tab is left, so the pips stay put while the player looks.
  const [newAbove] = useState(seenUid);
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
      toastFailed={done !== null && armoryDoneFailed(done)}
      refusal={state.refusal === null ? null : t[CAMP_REFUSAL_KEY[state.refusal]]}
      pending={state.pending}
      newAbove={newAbove}
      actions={{
        onClass: state.selectClass,
        onSelectItem: state.selectItem,
        onEmptySlot: state.setSlotFilter,
        onSlotFilter: state.setSlotFilter,
        onBagTab: state.setBagTab,
        onRarityFilter: state.setRarityFilter,
        onEquip: (uid) => void commit(() => state.equip(uid)),
        onUnequip: (slot) => void commit(() => state.unequip(slot)),
        onUpgrade: (uid) => void commit(() => state.upgrade(uid)),
        onAwaken: (uid) => void commit(() => state.awaken(uid)),
        onRepair: (uid) => void commit(() => state.repair(uid)),
        onSelectAffix: state.selectAffix,
        onReroll: (uid) => void commit(() => state.reroll(uid)),
        onSalvage: (uid, confirm) =>
          confirm ? state.askSalvage() : void commit(() => state.salvage(uid)),
        onConfirmSalvage: (uid) => void commit(() => state.salvage(uid)),
        onCancelSalvage: state.cancelSalvage,
        onBatchSalvage: state.askBatchSalvage,
        onConfirmBatchSalvage: (uids) => void commit(() => state.salvageBatch(uids)),
        onCancelBatchSalvage: state.cancelBatchSalvage,
        onSocketGlyph: (glyphUid, itemUid) =>
          void commit(() => state.socketGlyph(glyphUid, itemUid)),
        onFuseGlyph: (glyphUid) => void commit(() => state.fuseGlyph(glyphUid)),
        onRerollGlyph: (glyphUid) => void commit(() => state.rerollGlyph(glyphUid)),
      }}
    />
  );
}
