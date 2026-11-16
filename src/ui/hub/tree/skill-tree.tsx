/**
 * `ui/hub/tree/skill-tree` — the Skill Tree screen (`08` §16.3). The graph is plain SVG at the
 * record's layout coordinates; each node is a roving-tabindex button (arrow keys move to the
 * linked neighbour in that direction, Enter or Space selects). The Allocate control is a native
 * disabled button whose label is its refusal reason. The view is a hook-free tree: the
 * container owns the selection and the reset dialog and calls the host's handlers.
 */

import { useEffect, useState, type KeyboardEvent } from "react";
import { useStore } from "zustand";
import { isKind } from "@/content/skill-trees";
import type { HubPort, ProfileReadModel } from "@/core/contracts";
import { treeByClass } from "@/content/skill-trees";
import {
  Confirm,
  DEFAULT_LOCALE,
  Notice,
  scheduleDismiss,
  ToastView,
  type Locale,
} from "../../root/kit";
import { createTreeStore } from "./tree-store";
import { TREE_REFUSAL_KEY, treeStrings } from "./tree-strings";
import {
  buildTreeView,
  neighbourInDirection,
  type HeartwoodInfo,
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

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

function radius(kind: TreeNodeView["kind"]): number {
  if (kind === "heartwood") return 0.75;
  if (kind === "bloom") return 0.55;
  return kind === "start" ? 0.65 : 0.38;
}

/** Shape by kind: start square, bud circle, bloom ringed circle, heartwood diamond. */
function Shape({ node }: { readonly node: TreeNodeView }) {
  const r = radius(node.kind);
  if (isKind(node, "start")) {
    return <rect className="hz-shape" x={-r} y={-r} width={2 * r} height={2 * r} />;
  }
  if (isKind(node, "heartwood")) {
    return <polygon className="hz-shape" points={`0,${-r} ${r},0 0,${r} ${-r},0`} />;
  }
  return (
    <>
      <circle className="hz-shape" r={r} />
      {isKind(node, "bloom") ? <circle className="hz-shape" r={r * 0.6} fill="none" /> : null}
    </>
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
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      props.onSelect(node.id);
    }
  };
  const card = view.card;
  return (
    <main
      className="hz-screen hz-v2 hz-tree"
      lang={locale}
      data-testid="skill-tree"
      aria-labelledby="hz-tree-title"
    >
      <section className="hz-window hz-tree-window">
        <header className="hz-window-bar">
          <h1 id="hz-tree-title" className="hz-window-title" tabIndex={-1}>
            {strings.heading}
          </h1>
          <span className="hz-tree-caption">{strings.caption}</span>
          <span className="hz-tree-num" data-testid="tree-points">
            {strings.points} {view.pointsText}
          </span>
        </header>
        <div
          className="hz-tree-classes"
          role="group"
          aria-label={strings.classes}
          data-testid="tree-classes"
        >
          {view.classes.map((entry, index) => (
            <button
              key={entry.id}
              type="button"
              className="hz-btn"
              data-variant={entry.active ? "primary" : "secondary"}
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
        <div className="hz-window-body hz-tree-body">
          <svg
            className="hz-tree-graph"
            viewBox="-16 -16 32 32"
            role="group"
            aria-label={strings.graphLabel}
            data-testid="tree-graph"
          >
            {view.nodes.map((node) =>
              node.links.map((id) =>
                id > node.id ? (
                  <line
                    key={`${node.id}|${id}`}
                    className="hz-tree-link"
                    data-on={
                      node.state === "allocated" && byId[id]?.state === "allocated"
                        ? "true"
                        : "false"
                    }
                    x1={node.x}
                    y1={-node.y}
                    x2={byId[id]?.x ?? 0}
                    y2={-(byId[id]?.y ?? 0)}
                  />
                ) : null,
              ),
            )}
            {view.nodes.map((node) => (
              <g
                key={node.id}
                className="hz-tree-node"
                transform={`translate(${node.x} ${-node.y})`}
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
                <Shape node={node} />
                <circle className="hz-sel" r={radius(node.kind) + 0.3} />
              </g>
            ))}
          </svg>
          <aside className="hz-tree-card" data-testid="tree-card">
            {card === null ? null : (
              <>
                <strong className="hz-tree-card-name" data-testid="tree-card-name">
                  {card.name}
                </strong>
                <span className="hz-tree-num">{card.kindLabel}</span>
                <ul className="hz-tree-card-lines" data-testid="tree-card-lines">
                  {card.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <span className="hz-tree-num" data-testid="tree-card-price">
                  {strings.price} {card.priceText === "—" ? "—" : `◆ ${card.priceText}`}
                </span>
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
              </>
            )}
            <button
              type="button"
              className="hz-btn"
              data-variant="secondary"
              data-testid="tree-respec"
              disabled={!view.canRespec}
              onClick={view.canRespec ? props.onRespecAsk : undefined}
            >
              {view.canRespec ? `${strings.respec} (+◆ ${view.refundText})` : strings.respecNothing}
            </button>
          </aside>
        </div>
      </section>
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
  const view = buildTreeView(
    {
      tree,
      allocated: saved?.allocated ?? [],
      spent: saved?.essenceSpent ?? 0,
      essenceBalance: state.profile.essenceBalance,
      selectedId: state.selectedId,
      heartwoods,
    },
    locale,
  );
  const start = tree.startNodeId;
  const commit = async (action: () => Promise<void>): Promise<void> => {
    await action();
    if (store.getState().done !== null) onProfileChange?.(store.getState().profile);
  };
  return (
    <SkillTreeView
      view={view}
      locale={locale}
      focusId={state.selectedId ?? start}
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
