/**
 * `ui/hub/tree/skill-tree` — the Skill Tree screen (`08` §16.3, `21` §8). A header (class tabs,
 * points, Essence, reset), a lane strip naming the core growth directions, the pannable and
 * zoomable graph (`tree-canvas`) and a detail panel with the node's icon, rank, effect, links,
 * price and the Allocate and Refund controls. The view is presentational: the container owns
 * the selection and the reset dialog and calls the host's handlers.
 */

import { useEffect, useState } from "react";
import { useStore } from "zustand";
import type { HubPort, ProfileReadModel } from "@/core/contracts";
import { TREE_GUARANTEE_MAX, treeByClass } from "@/content/skill-trees";
import {
  Confirm,
  DEFAULT_LOCALE,
  Glyph,
  InputPrompt,
  Notice,
  scheduleDismiss,
  ToastView,
  type Locale,
} from "../../root/kit";
import { PixelIcon, TreeCanvas } from "./tree-canvas";
import { createTreeStore } from "./tree-store";
import { TREE_REFUSAL_KEY, treeStrings } from "./tree-strings";
import { orientationFor, type Orientation } from "./tree-layout";
import { buildTreeView, defaultSelection, type HeartwoodInfo, type TreeView } from "./tree-view";

export interface SkillTreeViewProps {
  readonly view: TreeView;
  readonly locale?: Locale;
  /** The id that holds the roving tab stop. */
  readonly focusId: string;
  readonly confirmingRespec: boolean;
  /** A refusal line to show, or `null`. */
  readonly notice: string | null;
  /** The toast after a committed action, or `null`. */
  readonly toast?: string | null;
  readonly onClass: (classId: string) => void;
  readonly onSelect: (id: string) => void;
  readonly onAllocate: (id: string) => void;
  /** Select the first node of a lane. */
  readonly onLane: (index: number) => void;
  readonly onRespecAsk: () => void;
  readonly onRespecCancel: () => void;
  readonly onRespecConfirm: () => void;
}

/**
 * A card line as its figure and its label: "+6% Attack Speed" is `+6%` and `Attack Speed`; a
 * tuning line "Cleave: +20° arc" is `+20° arc` and `Cleave`.
 */
function splitLine(line: string): [string, string] {
  const colon = line.indexOf(": ");
  if (colon >= 0) return [line.slice(colon + 2), line.slice(0, colon)];
  const space = line.indexOf(" ");
  return space < 0 ? [line, ""] : [line.slice(0, space), line.slice(space + 1)];
}

export function SkillTreeView(props: SkillTreeViewProps) {
  const { view, focusId, confirmingRespec, notice } = props;
  const locale = props.locale ?? DEFAULT_LOCALE;
  const strings = treeStrings(locale);
  const stateText = {
    allocated: strings.stateAllocated,
    allocatable: strings.stateAllocatable,
    locked: strings.stateLocked,
  } as const;
  const card = view.card;
  const activeClass = view.classes.find((entry) => entry.active)?.name ?? "";
  return (
    <main
      className="hz-screen hz-v2 hz-tree"
      lang={locale}
      data-testid="skill-tree"
      aria-labelledby="hz-tree-title"
    >
      <h1 id="hz-tree-title" className="hz-visually-hidden" tabIndex={-1}>
        {strings.heading} · {activeClass}
      </h1>
      <div className="hz-tree-head">
        <div
          className="hz-seg hz-tree-classes"
          role="group"
          aria-label={strings.classes}
          data-testid="tree-classes"
        >
          {view.classes.map((entry, index) => (
            <button
              key={entry.id}
              type="button"
              data-testid={`tree-class-${entry.id}`}
              aria-pressed={entry.active}
              onClick={() => props.onClass(entry.id)}
              onKeyDown={(event) => {
                const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                if (step === 0) return;
                event.preventDefault();
                const next =
                  view.classes[(index + step + view.classes.length) % view.classes.length];
                if (next !== undefined) props.onClass(next.id);
              }}
            >
              {entry.name}
              <span className="hz-tree-class-role" data-testid={`tree-class-role-${entry.id}`}>
                {entry.role}
              </span>
            </button>
          ))}
        </div>
        <span className="hz-tree-grow" />
        <span className="hz-tree-chip hz-tree-num" data-testid="tree-points">
          {strings.pointsUsed} {view.pointsText}
          <span className="hz-tree-left" data-testid="tree-points-left">
            {strings.pointsLeft} {view.pointsLeft}
          </span>
        </span>
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="tree-respec"
          disabled={!view.canRespec}
          onClick={view.canRespec ? props.onRespecAsk : undefined}
        >
          {view.canRespec ? (
            <>
              {strings.respec}{" "}
              <span className="hz-tree-num hz-tree-refund">
                {strings.refund} ◆ {view.refundText}
              </span>
            </>
          ) : (
            strings.respecNothing
          )}
        </button>
        <span className="hz-tree-saved" data-testid="tree-saved">
          ✓ {strings.saved}
        </span>
      </div>
      <ul className="hz-tree-lanes" data-testid="tree-lanes">
        {view.lanes.map((lane) => (
          <li key={lane.index}>
            <button
              type="button"
              className="hz-tree-lane"
              data-lane={lane.index}
              aria-pressed={view.focusLane === null ? undefined : view.focusLane === lane.index}
              data-testid={`tree-lane-chip-${lane.index}`}
              onClick={() => props.onLane(lane.index)}
            >
              <strong>{lane.name}</strong>
              <span className="hz-tree-lane-theme">{lane.fantasy}</span>
              <span className="hz-tree-num">
                {lane.guaranteed ? "★ " : ""}
                {lane.points} / {lane.maxPoints}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="hz-tree-body">
        <TreeCanvas
          view={view}
          focusId={focusId}
          sceneKey={`${view.classId}:${view.layout.orientation}:${view.focusLane ?? "all"}`}
          canAllocate={card?.canAllocate === true}
          onSelect={props.onSelect}
          onAllocate={props.onAllocate}
          labels={{
            zoomIn: strings.zoomIn,
            zoomOut: strings.zoomOut,
            zoomFit: strings.zoomFit,
            zoomReset: strings.zoomReset,
            graphLabel: strings.graphLabel,
            hint: strings.graphHint,
            stateText,
            rank: strings.rank,
          }}
        />
        <aside
          className="hz-window hz-tree-card"
          data-testid="tree-card"
          aria-label={strings.detail}
        >
          {card === null ? (
            <p className="hz-tree-card-body">{strings.noSelection}</p>
          ) : (
            <>
              <header className="hz-window-bar">
                <PixelIcon icon={card.icon.primary} badge={card.icon.badge} size={36} />
                <strong className="hz-tree-card-name" data-testid="tree-card-name">
                  {card.name}
                </strong>
                <span className="hz-tree-grow" />
                <span className="hz-tag" data-kind="category" data-testid="tree-card-kind">
                  {card.kindLabel}
                </span>
              </header>
              <div className="hz-tree-card-body">
                <div className="hz-tree-card-row">
                  <span
                    className="hz-tag hz-tree-state"
                    data-state={card.state}
                    data-testid="tree-card-state"
                  >
                    {card.state === "locked" ? "🔒 " : card.state === "allocated" ? "✓ " : ""}
                    {stateText[card.state]}
                  </span>
                  <span className="hz-tree-num" data-testid="tree-card-rank">
                    {strings.rank} {card.rank}/{card.maxRank}
                  </span>
                  {card.laneName === "" ? null : (
                    <span className="hz-tree-card-lane" data-testid="tree-card-lane">
                      {strings.lane}: {card.laneName}
                    </span>
                  )}
                </div>
                <p className="hz-tree-card-desc" data-testid="tree-card-desc">
                  {card.description}
                </p>
                {card.lines.length === 0 ? null : (
                  <>
                    <span className="hz-tree-card-label">{strings[card.linesLabel]}</span>
                    <ul className="hz-tree-card-lines" data-testid="tree-card-lines">
                      {card.lines.map((line) => {
                        const [value, label] = splitLine(line);
                        return (
                          <li key={line}>
                            <span className="hz-tree-num">{value}</span> <span>{label}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
                {card.drawback.length === 0 ? null : (
                  <>
                    <span className="hz-tree-card-label">{strings.drawback}</span>
                    {card.drawback.map((line) => (
                      <p
                        key={line}
                        className="hz-tree-card-drawback"
                        data-testid="tree-card-drawback"
                      >
                        {line}
                      </p>
                    ))}
                  </>
                )}
                {card.signature === null ? null : (
                  <p className="hz-tree-card-signature" data-testid="tree-card-signature">
                    {strings.signatureLine
                      .replace("{n}", String(TREE_GUARANTEE_MAX))
                      .replace("{a}", card.signature)}
                  </p>
                )}
                {card.gate === null ? null : (
                  <p
                    className="hz-tree-card-gate"
                    data-met={card.gate.have >= card.gate.need ? "true" : "false"}
                    data-testid="tree-card-gate"
                  >
                    {strings.gatePoints
                      .replace("{n}", String(card.gate.need))
                      .replace("{h}", String(card.gate.have))}
                  </p>
                )}
                {card.prerequisites.length === 0 ? null : (
                  <>
                    <span className="hz-tree-card-label">{strings.prerequisites}</span>
                    <ul className="hz-tree-prereq" data-testid="tree-card-prereq">
                      {card.prerequisites.map((pre) => (
                        <li key={pre.id} data-met={pre.met ? "true" : "false"}>
                          <button type="button" onClick={() => props.onSelect(pre.id)}>
                            {pre.met ? "✓" : "○"} {pre.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <span className="hz-tree-price hz-tree-num" data-testid="tree-card-price">
                  <span>{strings.price}</span>
                  {card.priceText === "—" ? (
                    <span>—</span>
                  ) : (
                    <span className="hz-tree-amount">
                      <span className="hz-tree-tile">
                        <Glyph name="essence" size={13} />
                      </span>
                      {card.priceText}
                    </span>
                  )}
                </span>
                <div className="hz-tree-allocate">
                  <button
                    type="button"
                    className="hz-btn"
                    data-variant="primary"
                    data-testid="tree-allocate"
                    disabled={!card.canAllocate}
                    onClick={card.canAllocate ? () => props.onAllocate(card.id) : undefined}
                  >
                    {card.allocateLabel}
                  </button>
                  {card.canAllocate ? <InputPrompt action="allocate" /> : null}
                </div>
                {card.showRefund ? (
                  <div className="hz-tree-refund-row">
                    <button
                      type="button"
                      className="hz-btn"
                      data-variant="secondary"
                      data-testid="tree-refund-node"
                      disabled
                      title={strings.refundNodeReason}
                    >
                      {strings.refundNode}
                    </button>
                    <span className="hz-tree-caption" data-testid="tree-refund-reason">
                      {strings.refundNodeReason}
                    </span>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </aside>
      </div>
      <div className="hz-tree-notice" aria-live="polite" data-testid="tree-notice">
        {props.toast === undefined || props.toast === null ? null : (
          <ToastView text={`✓ ${props.toast}`} testId="tree-toast" />
        )}
        {notice === null ? null : <Notice text={notice} tone="warning" testId="tree-refusal" />}
      </div>
      {confirmingRespec ? (
        <Confirm
          testId="tree-respec-confirm"
          title={strings.respecTitle}
          message={`${strings.respecMessage} ◆ ${view.refundText}`}
          safeLabel={strings.respecKeep}
          confirmLabel={strings.respecConfirm}
          onSafe={props.onRespecCancel}
          onConfirm={props.onRespecConfirm}
        />
      ) : null}
    </main>
  );
}

/** The window's orientation: portrait runs the lanes down the screen, landscape across it. */
function useOrientation(): Orientation {
  const read = (): Orientation =>
    typeof window === "undefined"
      ? "across"
      : orientationFor(window.innerWidth, window.innerHeight);
  const [value, setValue] = useState<Orientation>(read);
  useEffect(() => {
    const onResize = () => setValue(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return value;
}

/**
 * R-22.11 (value in R-22.20) — the widest window, CSS px, that shows one direction at a time:
 * three lanes side by side do not fit a phone.
 */
export const TREE_PHONE_MAX_WIDTH = 600;
function usePhone(): boolean {
  const read = (): boolean =>
    typeof window !== "undefined" && window.innerWidth <= TREE_PHONE_MAX_WIDTH;
  const [value, setValue] = useState<boolean>(read);
  useEffect(() => {
    const onResize = () => setValue(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return value;
}

export interface SkillTreeProps {
  readonly port: Pick<HubPort, "allocateTreeNode" | "resetSkillTree" | "readProfile">;
  readonly profile: ProfileReadModel;
  /** The class whose tree opens first. */
  readonly classId: string;
  /** The heartwood effects by id, for the node card's text. */
  readonly heartwoods: Readonly<Record<string, HeartwoodInfo>>;
  readonly locale?: Locale;
  /** The re-read durable profile after each committed action, for the host's Essence chip. */
  readonly onProfileChange?: (profile: ProfileReadModel) => void;
}

/** The Tree screen bound to a port; every figure is re-read after each committed action. */
export function SkillTree({
  port,
  profile,
  classId,
  heartwoods,
  locale = DEFAULT_LOCALE,
  onProfileChange,
}: SkillTreeProps) {
  const [store] = useState(() => createTreeStore(port, profile, classId));
  const state = useStore(store);
  const { done, dismiss } = state;
  useEffect(() => (done === null ? undefined : scheduleDismiss(dismiss)), [done, dismiss]);
  const strings = treeStrings(locale);
  const orientation = useOrientation();
  const phone = usePhone();
  const [lanePick, setLanePick] = useState(0);
  const tree = treeByClass(state.classId) ?? treeByClass(classId);
  if (tree === undefined) return null;
  const saved = state.profile.skillTrees[tree.classId];
  const allocated = saved?.allocated ?? {};
  const selectedId = state.selectedId ?? defaultSelection(tree, allocated);
  const selectedLane = tree.nodes.find((n) => n.id === selectedId)?.direction;
  const selectedLaneIndex = tree.directions.findIndex((d) => d === selectedLane);
  const focusLane = !phone
    ? undefined
    : selectedLaneIndex >= 0
      ? selectedLaneIndex
      : Math.min(lanePick, tree.directions.length - 1);
  const view = buildTreeView(
    {
      tree,
      focusLane,
      allocated,
      spent: saved?.essenceSpent ?? 0,
      essenceBalance: state.profile.essenceBalance,
      selectedId,
      heartwoods,
      orientation,
    },
    locale,
  );
  const commit = async (action: () => Promise<void>): Promise<void> => {
    await action();
    if (store.getState().done !== null) onProfileChange?.(store.getState().profile);
  };
  return (
    <SkillTreeView
      view={view}
      locale={locale}
      focusId={selectedId}
      confirmingRespec={state.confirming}
      notice={state.refusal === null ? null : strings[TREE_REFUSAL_KEY[state.refusal]]}
      toast={
        done === null ? null : done === "allocated" ? strings.allocatedToast : strings.resetToast
      }
      onClass={state.selectClass}
      onSelect={state.selectNode}
      onAllocate={(id) => void commit(() => state.allocate(id))}
      onLane={(index) => {
        setLanePick(index);
        const dir = tree.directions[index];
        const root = tree.nodes.find(
          (n) => n.direction === dir && n.links.includes(tree.startNodeId),
        )?.id;
        if (root !== undefined) state.selectNode(root);
      }}
      onRespecAsk={state.askRespec}
      onRespecCancel={state.cancelRespec}
      onRespecConfirm={() => void commit(() => state.respec())}
    />
  );
}
