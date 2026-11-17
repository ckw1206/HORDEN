/**
 * `ui/hub/tree/skill-tree` — the Skill Tree screen (`08` §16.3). The graph is plain SVG at the
 * record's layout coordinates; each node is a roving-tabindex button (arrow keys move to the
 * linked neighbour in that direction, Enter or Space selects). The Allocate control is a native
 * disabled button whose label is its refusal reason. The view is a hook-free tree: the
 * container owns the selection and the reset dialog and calls the host's handlers.
 */

import { useEffect, useState, type KeyboardEvent } from "react";
import { useStore } from "zustand";
import type { HubPort, ProfileReadModel } from "@/core/contracts";
import { treeByClass, type TreeNodeKind } from "@/content/skill-trees";
import {
  Confirm,
  DEFAULT_LOCALE,
  Glyph,
  Notice,
  scheduleDismiss,
  ToastView,
  type Locale,
} from "../../root/kit";
import { createTreeStore } from "./tree-store";
import { TREE_REFUSAL_KEY, treeStrings } from "./tree-strings";
import {
  buildTreeView,
  defaultSelection,
  graphLayout,
  neighbourInDirection,
  type HeartwoodInfo,
  type TreeNodeState,
  type TreeNodeView,
  type TreeView,
} from "./tree-view";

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
  readonly onRespecAsk: () => void;
  readonly onRespecCancel: () => void;
  readonly onRespecConfirm: () => void;
}

/** Screen directions as record `(dx, dy)`: the graph draws the record's `y` downward. */
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Corner points of a hexagon of circumradius `r`, flat top. */
function hexagon(r: number): string {
  const h = Math.round(r * 0.866 * 100) / 100;
  return `${r},0 ${r / 2},${h} ${-r / 2},${h} ${-r},0 ${-r / 2},${-h} ${r / 2},${-h}`;
}

/** Radius of the selected disc behind each kind, in graph px. */
const SELECT_RADIUS: Readonly<Record<TreeNodeKind, number>> = {
  start: 22,
  bud: 14,
  bloom: 18,
  heartwood: 23,
};

/**
 * Shape by kind (`08` §16.3): start gold diamond, bud 12px square, bloom 20px ringed circle,
 * heartwood 30px hexagon. State is the fill, the outline and the core: allocated is solid with
 * a gold core, available is outlined dashed with an ink core, locked is plain and faded.
 */
function Shape({ kind, state }: { readonly kind: TreeNodeKind; readonly state: TreeNodeState }) {
  const core = state === "locked" || kind === "start" ? null : state;
  const common = { className: "hz-shape", "data-kind": kind, "data-state": state } as const;
  const coreProps = { className: "hz-core", "data-state": state } as const;
  return (
    <g className="hz-shape-box" data-state={state}>
      {kind === "start" ? <polygon {...common} points="0,-14 14,0 0,14 -14,0" /> : null}
      {kind === "bud" ? <rect {...common} x={-6} y={-6} width={12} height={12} /> : null}
      {kind === "bloom" ? (
        <>
          <circle {...common} r={10} />
          <circle className="hz-ring" data-state={state} r={6.5} />
        </>
      ) : null}
      {kind === "heartwood" ? <polygon {...common} points={hexagon(15)} /> : null}
      {core === null ? null : kind === "bud" ? (
        <rect {...coreProps} x={-2} y={-2} width={4} height={4} />
      ) : kind === "bloom" ? (
        <circle {...coreProps} r={3} />
      ) : kind === "heartwood" ? (
        <polygon {...coreProps} points={hexagon(6)} />
      ) : null}
    </g>
  );
}

export function SkillTreeView(props: SkillTreeViewProps) {
  const { view, focusId, confirmingRespec, notice } = props;
  const locale = props.locale ?? DEFAULT_LOCALE;
  const strings = treeStrings(locale);
  const byId: Record<string, TreeNodeView> = {};
  for (const node of view.nodes) byId[node.id] = node;
  const stateText = {
    allocated: strings.stateAllocated,
    allocatable: strings.stateAllocatable,
    locked: strings.stateLocked,
  } as const;
  const onKey = (event: KeyboardEvent<SVGGElement>, node: TreeNodeView) => {
    const arrow = ARROWS[event.key];
    if (arrow !== undefined) {
      const next = neighbourInDirection(view, node.id, arrow[0], arrow[1]);
      event.preventDefault();
      if (next === null) return;
      const svg = event.currentTarget.ownerSVGElement;
      svg?.querySelector<SVGGElement>(`[data-node-id="${next}"]`)?.focus();
      props.onSelect(next);
    } else if (event.key === "Enter" && node.selected && view.card?.canAllocate === true) {
      event.preventDefault();
      props.onAllocate(node.id);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      props.onSelect(node.id);
    }
  };
  const card = view.card;
  const activeClass = view.classes.find((entry) => entry.active)?.name ?? "";
  const layout = graphLayout(view.nodes);
  const linkState = (a: TreeNodeView, b: TreeNodeView): "allocated" | "frontier" | "locked" =>
    a.state === "allocated" && b.state === "allocated"
      ? "allocated"
      : a.state === "allocated" || b.state === "allocated"
        ? "frontier"
        : "locked";
  const legend: readonly (readonly [TreeNodeKind, TreeNodeState, string])[] = [
    ["bud", "allocated", strings.stateAllocated],
    ["bud", "allocatable", strings.stateAllocatable],
    ["bud", "locked", strings.stateLocked],
    ["bud", "allocatable", strings.kindBud],
    ["bloom", "allocatable", strings.kindBloom],
    ["heartwood", "allocatable", strings.kindHeartwood],
  ];
  return (
    <main
      className="hz-screen hz-v2 hz-tree"
      lang={locale}
      data-testid="skill-tree"
      aria-labelledby="hz-tree-title"
    >
      <div className="hz-tree-head">
        <span className="hz-tree-label">{strings.classes}</span>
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
            </button>
          ))}
        </div>
        <span className="hz-tree-caption" aria-label={strings.classKeys}>
          <kbd className="hz-key">←</kbd> <kbd className="hz-key">→</kbd>
        </span>
        <span className="hz-tree-grow" />
        <span className="hz-tree-chip hz-tree-num" data-testid="tree-points">
          {strings.points} {view.pointsText}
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
      </div>
      <div className="hz-tree-body">
        <section className="hz-window hz-tree-window">
          <header className="hz-window-bar">
            <h1 id="hz-tree-title" className="hz-window-title" tabIndex={-1}>
              {strings.heading} · {activeClass}
            </h1>
            <span className="hz-tree-grow" />
            <span className="hz-tree-caption">{strings.graphHint}</span>
          </header>
          <svg
            className="hz-tree-graph"
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="group"
            aria-label={strings.graphLabel}
            data-testid="tree-graph"
          >
            {view.nodes.map((node) =>
              node.links.map((id) => {
                const other = byId[id];
                const from = layout.at[node.id];
                const to = layout.at[id];
                if (id <= node.id || other === undefined || from === undefined || to === undefined)
                  return null;
                return (
                  <line
                    key={`${node.id}|${id}`}
                    className="hz-tree-link"
                    data-link={linkState(node, other)}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                  />
                );
              }),
            )}
            {layout.branches.map((branch) => (
              <text
                key={branch.name}
                className="hz-tree-branch"
                x={branch.x}
                y={branch.y}
                textAnchor={branch.x > layout.width / 2 ? "start" : "end"}
                data-testid={`tree-branch-${branch.name.toLowerCase()}`}
              >
                {branch.name}
              </text>
            ))}
            {view.nodes.map((node) => {
              const at = layout.at[node.id] ?? { x: 0, y: 0 };
              return (
                <g
                  key={node.id}
                  className="hz-tree-node"
                  transform={`translate(${at.x} ${at.y})`}
                  role="button"
                  tabIndex={node.id === focusId ? 0 : -1}
                  aria-label={`${node.name} — ${stateText[node.state]}`}
                  aria-pressed={node.selected}
                  data-node-id={node.id}
                  data-testid={`tree-node-${node.id}`}
                  data-kind={node.kind}
                  data-state={node.state}
                  data-selected={node.selected ? "true" : "false"}
                  onClick={() => props.onSelect(node.id)}
                  onKeyDown={(event) => onKey(event, node)}
                >
                  <circle className="hz-sel" r={SELECT_RADIUS[node.kind]} />
                  <Shape kind={node.kind} state={node.state} />
                </g>
              );
            })}
          </svg>
          <ul className="hz-tree-legend" aria-label={strings.legend} data-testid="tree-legend">
            {legend.map(([kind, state, text]) => (
              <li key={text}>
                <svg width="32" height="32" viewBox="-16 -16 32 32" aria-hidden="true">
                  <Shape kind={kind} state={state} />
                </svg>
                {text}
              </li>
            ))}
          </ul>
        </section>
        <aside className="hz-window hz-tree-card" data-testid="tree-card">
          {card === null ? null : (
            <>
              <header className="hz-window-bar">
                <strong className="hz-tree-card-name" data-testid="tree-card-name">
                  {card.name}
                </strong>
                <span className="hz-tree-grow" />
                <span className="hz-tag" data-kind="category" data-testid="tree-card-kind">
                  {card.kindLabel}
                </span>
              </header>
              <div className="hz-tree-card-body">
                <span
                  className="hz-tag hz-tree-state"
                  data-state={card.state}
                  data-testid="tree-card-state"
                >
                  {stateText[card.state]}
                </span>
                {card.lines.length === 0 ? null : (
                  <>
                    <span className="hz-tree-card-label">{strings[card.linesLabel]}</span>
                    <ul className="hz-tree-card-lines" data-testid="tree-card-lines">
                      {card.lines.map((line) => (
                        <li key={line}>
                          <span className="hz-tree-num">{line.slice(0, line.indexOf(" "))}</span>{" "}
                          <span>{line.slice(line.indexOf(" ") + 1)}</span>
                        </li>
                      ))}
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
                  {card.canAllocate ? <kbd className="hz-key">{strings.allocateKey}</kbd> : null}
                </div>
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
  const tree = treeByClass(state.classId) ?? treeByClass(classId);
  if (tree === undefined) return null;
  const saved = state.profile.skillTrees[tree.classId];
  const allocated = saved?.allocated ?? [];
  const selectedId = state.selectedId ?? defaultSelection(tree, allocated);
  const view = buildTreeView(
    {
      tree,
      allocated,
      spent: saved?.essenceSpent ?? 0,
      essenceBalance: state.profile.essenceBalance,
      selectedId,
      heartwoods,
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
      onRespecAsk={state.askRespec}
      onRespecCancel={state.cancelRespec}
      onRespecConfirm={() => void commit(() => state.respec())}
    />
  );
}
