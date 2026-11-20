/**
 * `ui/hub/tree/tree-canvas` — the pannable, zoomable graph of the Tree screen (`21` §8,
 * R-22.10, R-22.11). The graph is one SVG whose content group carries the camera transform.
 * Wheel and pinch zoom about the pointer, a drag pans, `+`, `-` and `0` (and the buttons) zoom
 * and fit, arrow keys move between linked nodes (the camera follows the focus), and
 * Shift+arrows pan. Pointer maths lives in `tree-camera`; the layout in `tree-layout`.
 */

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  clampCamera,
  ensureRectVisible,
  fitCamera,
  openCamera,
  panBy,
  rectInView,
  TREE_WHEEL_RATE,
  TREE_ZOOM_STEP,
  zoomAbout,
  type Camera,
  type Size,
} from "./tree-camera";
import { GameIcon, Hint, hintPlain } from "../../root/kit";
import { ABILITY_ICON_PREFIX, iconBitmap, iconPath } from "./tree-icons";
import type { LayoutLabel, Pt, Rect } from "./tree-layout";
import { NAME_FONT, nodeBoxes } from "./tree-layout";
import { neighbourInDirection, type TreeNodeView, type TreeView } from "./tree-view";

/** Screen directions of the arrow keys. */
const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
/** Pixels a drag must travel before it is a pan and not a click. */
const DRAG_PX = 5;
/** Pixels one Shift+arrow press pans. */
const KEY_PAN_PX = 80;
/** Below this zoom the rank counters are hidden, so a far view stays readable. */
const RANK_MIN_SCALE = 0.5;
/** Pixel size of one icon cell per tier, world px. */
const CELL: Readonly<Record<string, number>> = { core: 3, skill: 3, passive: 2 };

/** A node's main icon: a pixel bitmap, or the game icon of the ability the node changes. */
function Glyph({
  icon,
  cell,
  x,
  y,
}: {
  readonly icon: string;
  readonly cell: number;
  readonly x?: number | undefined;
  readonly y?: number | undefined;
}) {
  if (!icon.startsWith(ABILITY_ICON_PREFIX)) return <Pixels icon={icon} cell={cell} x={x} y={y} />;
  const size = 12 * cell;
  return (
    <g transform={`translate(${x ?? -size / 2} ${y ?? -size / 2})`} className="tn-icon-game">
      <GameIcon iconId={icon.slice(ABILITY_ICON_PREFIX.length)} name="" size={size} />
    </g>
  );
}

function octagon(r: number): string {
  const k = r * 0.4142;
  return `${-k},${-r} ${k},${-r} ${r},${-k} ${r},${k} ${k},${r} ${-k},${r} ${-r},${k} ${-r},${-k}`;
}

function Pixels({
  icon,
  cell,
  x,
  y,
  className,
}: {
  readonly icon: string;
  readonly cell: number;
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly className?: string;
}) {
  const bitmap = iconBitmap(icon);
  if (bitmap === undefined) return null;
  const left = x ?? -(bitmap.w * cell) / 2;
  const top = y ?? -(bitmap.h * cell) / 2;
  return (
    <path
      className={className ?? "tn-icon"}
      d={iconPath(icon)}
      transform={`translate(${left} ${top}) scale(${cell})`}
      shapeRendering="crispEdges"
      data-icon={icon}
    />
  );
}

export interface TreeCanvasLabels {
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly zoomFit: string;
  readonly zoomReset: string;
  readonly graphLabel: string;
  readonly hint: string;
  readonly stateText: Readonly<Record<TreeNodeView["state"], string>>;
  readonly rank: string;
}

export interface TreeCanvasProps {
  readonly view: TreeView;
  readonly focusId: string;
  readonly labels: TreeCanvasLabels;
  /** Changes when the camera should open afresh (class or orientation). */
  readonly sceneKey: string;
  readonly onSelect: (id: string) => void;
  readonly onAllocate: (id: string) => void;
  readonly canAllocate: boolean;
}

export function TreeCanvas({
  view,
  focusId,
  labels,
  sceneKey,
  onSelect,
  onAllocate,
  canAllocate,
}: TreeCanvasProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [camera, setCamera] = useState<Camera | null>(null);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const { layout } = view;
  const bounds = layout.bounds;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const across = layout.orientation === "across";
  const boxes = useMemo(() => nodeBoxes(layout), [layout]);
  const bodies = useMemo(() => nodeBoxes(layout, false), [layout]);
  const boxesRef = useRef(boxes);
  boxesRef.current = boxes;
  const bodiesRef = useRef(bodies);
  bodiesRef.current = bodies;

  // Track the viewport's size.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (box === null) return undefined;
    const measure = () => setSize({ w: box.clientWidth, h: box.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // Open afresh when the scene changes, and keep the camera inside its limits when the size does.
  const openedFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (size.w === 0 || size.h === 0) return;
    if (openedFor.current !== sceneKey) {
      openedFor.current = sceneKey;
      setCamera(openCamera(size, boundsRef.current, across, boxesRef.current, bodiesRef.current));
    } else {
      setCamera((cam) => {
        if (cam === null) return cam;
        const next = clampCamera(cam, size, boundsRef.current);
        return next.scale === cam.scale && next.x === cam.x && next.y === cam.y ? cam : next;
      });
    }
  }, [size, sceneKey, across, bounds.x, bounds.y, bounds.w, bounds.h]);

  const cameraRef = useRef<Camera | null>(camera);
  cameraRef.current = camera;
  const update = (next: (cam: Camera, s: Size, b: Rect) => Camera) =>
    setCamera((cam) => (cam === null ? cam : next(cam, sizeRef.current, boundsRef.current)));

  // Wheel zoom about the pointer needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const box = boxRef.current;
    if (box === null) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = box.getBoundingClientRect();
      const lines = event.deltaMode === 1 ? 16 : 1;
      const factor = Math.exp(-event.deltaY * lines * TREE_WHEEL_RATE);
      update((cam, s, b) =>
        zoomAbout(cam, factor, event.clientX - rect.left, event.clientY - rect.top, s, b),
      );
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, []);

  // Follow the keyboard or a lane chip to the focused node.
  const lastFocus = useRef({ id: focusId, scene: sceneKey });
  useEffect(() => {
    const was = lastFocus.current;
    lastFocus.current = { id: focusId, scene: sceneKey };
    // A new scene opens at its own start; only a move inside one scene follows the focus.
    if (was.id === focusId || was.scene !== sceneKey) return;
    const box = boxes[layout.order.indexOf(focusId)];
    if (box === undefined) return;
    update((cam, s, b) => ensureRectVisible(cam, box, s, b));
  }, [focusId, sceneKey, layout, boxes]);

  // Drag to pan, two fingers to pinch.
  const pointers = useRef(new Map<number, Pt>());
  const drag = useRef({ moved: false, pinch: 0, last: { x: 0, y: 0 } });
  const justDragged = useRef(false);
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    drag.current.last = { x: event.clientX, y: event.clientY };
    drag.current.moved = false;
    justDragged.current = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [Pt, Pt];
      drag.current.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const held = pointers.current.get(event.pointerId);
    if (held === undefined) return;
    const next = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, next);
    const rect = event.currentTarget.getBoundingClientRect();
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()] as [Pt, Pt];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const prev = drag.current.pinch;
      drag.current.pinch = dist;
      drag.current.moved = true;
      justDragged.current = true;
      if (prev > 0 && dist > 0) {
        const cx = (a.x + b.x) / 2 - rect.left;
        const cy = (a.y + b.y) / 2 - rect.top;
        update((cam, s, bnd) => zoomAbout(cam, dist / prev, cx, cy, s, bnd));
      }
      return;
    }
    const dx = next.x - drag.current.last.x;
    const dy = next.y - drag.current.last.y;
    if (!drag.current.moved) {
      if (Math.hypot(next.x - held.x, next.y - held.y) < DRAG_PX) return;
      drag.current.moved = true;
      justDragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    drag.current.last = next;
    update((cam, s, b) => panBy(cam, dx, dy, s, b));
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    drag.current.pinch = 0;
    if (pointers.current.size === 1) {
      const [rest] = [...pointers.current.values()] as [Pt];
      drag.current.last = rest;
    }
  };

  const zoomBy = (factor: number) =>
    update((cam, s, b) => zoomAbout(cam, factor, s.w / 2, s.h / 2, s, b));
  const fit = () => update((_cam, s, b) => fitCamera(s, b));
  const home = () =>
    update((_cam, s, b) => openCamera(s, b, across, boxesRef.current, bodiesRef.current));

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    const id = target.closest("[data-node-id]")?.getAttribute("data-node-id") ?? null;
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomBy(TREE_ZOOM_STEP);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      zoomBy(1 / TREE_ZOOM_STEP);
    } else if (event.key === "0") {
      event.preventDefault();
      fit();
    } else if (event.key === "Home") {
      event.preventDefault();
      home();
    } else if (ARROWS[event.key] !== undefined) {
      const [dx, dy] = ARROWS[event.key] as readonly [number, number];
      event.preventDefault();
      if (event.shiftKey || id === null) {
        update((cam, s, b) => panBy(cam, -dx * KEY_PAN_PX, -dy * KEY_PAN_PX, s, b));
        return;
      }
      const next = neighbourInDirection(view, id, dx, dy);
      if (next === null) return;
      boxRef.current?.querySelector<SVGGElement>(`[data-node-id="${next}"]`)?.focus();
      onSelect(next);
    } else if (id !== null && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (event.key === "Enter" && id === focusId && canAllocate) onAllocate(id);
      else onSelect(id);
    }
  };

  const byId: Record<string, TreeNodeView> = useMemo(() => {
    const out: Record<string, TreeNodeView> = {};
    for (const node of view.nodes) out[node.id] = node;
    return out;
  }, [view.nodes]);
  const rankAt = useMemo(() => {
    const out: Record<string, Rect> = {};
    for (const l of layout.labels) if (l.role === "rank") out[l.id] = l.rect;
    return out;
  }, [layout.labels]);
  const names: readonly LayoutLabel[] = layout.labels.filter(
    (l) => l.role === "name" && (camera === null || rectInView(l.rect, camera, size)),
  );
  const linkState = (a: TreeNodeView, b: TreeNodeView): "owned" | "frontier" | "locked" =>
    a.state === "allocated" && b.state === "allocated"
      ? "owned"
      : a.state === "allocated" || b.state === "allocated"
        ? "frontier"
        : "locked";
  const scale = camera?.scale ?? 1;

  return (
    <div className="tc-frame">
      <div
        ref={boxRef}
        className="tc-view"
        data-testid="tree-viewport"
        data-orientation={layout.orientation}
        data-zoom={scale < RANK_MIN_SCALE ? "far" : "near"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={(event) => {
          if (justDragged.current) {
            justDragged.current = false;
            event.stopPropagation();
          }
        }}
        onKeyDown={onKeyDown}
      >
        <svg
          className="tc-svg"
          role="group"
          aria-label={labels.graphLabel}
          data-testid="tree-graph"
        >
          <g
            data-testid="tree-camera"
            data-scale={scale.toFixed(3)}
            data-x={(camera?.x ?? 0).toFixed(1)}
            data-y={(camera?.y ?? 0).toFixed(1)}
            transform={
              camera === null
                ? undefined
                : `translate(${camera.x} ${camera.y}) scale(${camera.scale})`
            }
          >
            {layout.links.map((link, index) => {
              const a = byId[link.a] as TreeNodeView;
              const b = byId[link.b] as TreeNodeView;
              const lane = a.lane >= 0 ? a.lane : b.lane;
              return (
                <polyline
                  key={`${link.a}|${link.b}|${index}`}
                  className="tl"
                  data-link={linkState(a, b)}
                  data-kind={link.kind}
                  data-lane={lane}
                  points={link.pts.map((p) => `${p.x},${p.y}`).join(" ")}
                />
              );
            })}
            {layout.lanes.map((lane) => {
              const info = view.lanes[lane.index];
              const h = lane.header;
              // A header that is only partly in the canvas would show clipped ("URY"), so it waits until it is whole.
              const whole = camera === null || rectInView(h, camera, size);
              return (
                <g
                  key={lane.index}
                  className="tc-lane"
                  visibility={whole ? "visible" : "hidden"}
                  data-lane={lane.index}
                  data-testid={`tree-lane-${lane.index}`}
                >
                  <rect x={h.x} y={h.y} width={h.w} height={h.h} />
                  <text className="tc-lane-name" x={h.x + h.w / 2} y={h.y + 17} textAnchor="middle">
                    {info?.name}
                  </text>
                  <text
                    className="tc-lane-count"
                    x={h.x + h.w / 2}
                    y={h.y + 35}
                    textAnchor="middle"
                  >
                    {info === undefined ? "" : `${info.points} / ${info.maxPoints}`}
                  </text>
                </g>
              );
            })}
            {view.nodes.map((node) => {
              const r = node.r;
              const cell = CELL[node.tier] as number;
              const rank = rankAt[node.id];
              const showBadge = node.icon.badge !== null && node.tier === "skill";
              return (
                <g
                  key={node.id}
                  className="tn"
                  transform={`translate(${node.x} ${node.y})`}
                  role="button"
                  tabIndex={node.id === focusId ? 0 : -1}
                  aria-label={`${node.name} — ${labels.stateText[node.state]} — ${labels.rank} ${node.rank}/${node.maxRank}`}
                  aria-pressed={node.selected}
                  data-node-id={node.id}
                  data-testid={`tree-node-${node.id}`}
                  data-kind={node.kind}
                  data-tier={node.tier}
                  data-state={node.state}
                  data-lane={node.lane}
                  data-selected={node.selected ? "true" : "false"}
                  data-icon={node.icon.primary}
                  onClick={() => onSelect(node.id)}
                >
                  <circle className="tn-halo" r={r + 12} />
                  {node.state === "locked" ? null : (
                    <circle className="tn-ring" r={r + 6} data-state={node.state} />
                  )}
                  {node.tier === "passive" ? <circle className="tn-body" r={r} /> : null}
                  {node.tier === "skill" ? (
                    <rect className="tn-body" x={-r} y={-r} width={2 * r} height={2 * r} rx={9} />
                  ) : null}
                  {node.tier === "core" ? (
                    <>
                      <polygon className="tn-body" points={octagon(r)} />
                      <polygon className="tn-inner" points={octagon(r - 7)} />
                    </>
                  ) : null}
                  <Glyph
                    icon={node.icon.primary}
                    cell={cell}
                    x={showBadge ? -r * 0.78 : undefined}
                    y={showBadge ? -r * 0.8 : undefined}
                  />
                  {showBadge && node.icon.badge !== null ? (
                    <g transform={`translate(${-r * 0.5} ${r * 0.5})`}>
                      <circle className="tn-badge" r={11} />
                      <Pixels icon={node.icon.badge} cell={1.5} className="tn-icon-badge" />
                    </g>
                  ) : null}
                  {node.state === "locked" ? (
                    <g transform={`translate(${r * 0.62} ${-r * 0.62})`}>
                      <circle className="tn-mark" r={9} />
                      <Pixels icon="lock" cell={1.2} className="tn-mark-icon" />
                    </g>
                  ) : node.maxed ? (
                    <g transform={`translate(${r * 0.62} ${-r * 0.62})`}>
                      <circle className="tn-mark" r={9} data-maxed="true" />
                      <Pixels icon="check" cell={1.3} className="tn-mark-icon" />
                    </g>
                  ) : null}
                  {rank === undefined ? null : (
                    <g
                      className="tn-rank"
                      data-testid={`tree-rank-${node.id}`}
                      transform={`translate(${rank.x + rank.w / 2 - node.x} ${rank.y + rank.h / 2 - node.y})`}
                    >
                      <rect x={-rank.w / 2} y={-rank.h / 2} width={rank.w} height={rank.h} rx={4} />
                      <text y={5} textAnchor="middle">
                        {node.rank}/{node.maxRank}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
            {names.map((label) => (
              <text
                key={label.id}
                className="tc-name"
                data-state={byId[label.id]?.state}
                x={label.rect.x + label.rect.w / 2}
                y={label.rect.y + label.rect.h / 2 + NAME_FONT * 0.36}
                textAnchor="middle"
              >
                {byId[label.id]?.name}
              </text>
            ))}
          </g>
        </svg>
      </div>
      <div className="tc-bar" data-testid="tree-bar">
        <p className="tc-hint" data-testid="tree-hint">
          <Hint text={labels.hint} />
        </p>
        <div
          className="tc-zoom"
          role="group"
          aria-label={hintPlain(labels.hint)}
          data-testid="tree-zoom"
        >
          <button
            type="button"
            className="hz-btn"
            data-variant="secondary"
            data-testid="tree-zoom-in"
            aria-label={labels.zoomIn}
            title={`${labels.zoomIn} (+)`}
            onClick={() => zoomBy(TREE_ZOOM_STEP)}
          >
            +
          </button>
          <button
            type="button"
            className="hz-btn"
            data-variant="secondary"
            data-testid="tree-zoom-out"
            aria-label={labels.zoomOut}
            title={`${labels.zoomOut} (−)`}
            onClick={() => zoomBy(1 / TREE_ZOOM_STEP)}
          >
            −
          </button>
          <button
            type="button"
            className="hz-btn"
            data-variant="secondary"
            data-testid="tree-zoom-fit"
            aria-label={labels.zoomFit}
            title={`${labels.zoomFit} (0)`}
            onClick={fit}
          >
            ⤢
          </button>
          <button
            type="button"
            className="hz-btn"
            data-variant="secondary"
            data-testid="tree-zoom-home"
            aria-label={labels.zoomReset}
            title={`${labels.zoomReset} (Home)`}
            onClick={home}
          >
            ⌂
          </button>
          <span className="tc-zoom-level hz-tree-num" data-testid="tree-zoom-level">
            {Math.round(scale * 100)}%
          </span>
        </div>
      </div>
    </div>
  );
}

/** One icon drawn on its own, `size` css px square (the detail panel and the contact sheet). */
export function PixelIcon({
  icon,
  size,
  badge,
}: {
  readonly icon: string;
  readonly size: number;
  readonly badge?: string | null;
}) {
  if (icon.startsWith(ABILITY_ICON_PREFIX)) {
    return (
      <span className="tc-pixel tc-game" data-icon={icon}>
        <GameIcon iconId={icon.slice(ABILITY_ICON_PREFIX.length)} name="" size={size} />
      </span>
    );
  }
  const bitmap = iconBitmap(icon);
  if (bitmap === undefined) return null;
  return (
    <svg
      className="tc-pixel"
      width={size}
      height={size}
      viewBox={`0 0 ${bitmap.w} ${bitmap.h}`}
      aria-hidden="true"
      data-icon={icon}
      shapeRendering="crispEdges"
    >
      <path d={iconPath(icon)} />
      {badge === undefined || badge === null ? null : (
        <svg
          x={bitmap.w * 0.55}
          y={bitmap.h * 0.55}
          width={bitmap.w * 0.5}
          height={bitmap.h * 0.5}
          viewBox="0 0 12 12"
        >
          <path d={iconPath(badge)} />
        </svg>
      )}
    </svg>
  );
}
