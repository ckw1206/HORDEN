/**
 * `ui/root/kit/tooltip` — the tooltip (UI v2 C15). It opens {@link TOOLTIP_DELAY_MS} after the
 * anchor is hovered **or** focused, closes when both end, and sits on the side of the anchor
 * away from the nearer screen edge. A tooltip is never needed to understand an action: the
 * anchor carries its own label, and the tooltip only adds detail. The anchored control links
 * to it with `aria-describedby` set to the tooltip's `id`.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";

/** The open delay (UI v2 C15). */
export const TOOLTIP_DELAY_MS = 300;

export type TooltipSide = "top" | "bottom";
export type TooltipAlign = "start" | "end";

export interface TooltipPlacement {
  readonly side: TooltipSide;
  readonly align: TooltipAlign;
}

/**
 * Where the tooltip goes for an anchor at `rect` in a `width`×`height` viewport: above an anchor
 * in the lower half, below one in the upper half; aligned to the anchor's left edge in the left
 * half, its right edge in the right half, so it grows away from the nearer edge.
 */
export function tooltipPlacement(
  rect: {
    readonly top: number;
    readonly bottom: number;
    readonly left: number;
    readonly right: number;
  },
  width: number,
  height: number,
): TooltipPlacement {
  const midY = (rect.top + rect.bottom) / 2;
  const midX = (rect.left + rect.right) / 2;
  return { side: midY > height / 2 ? "top" : "bottom", align: midX > width / 2 ? "end" : "start" };
}

export interface TooltipViewProps extends TooltipPlacement {
  readonly id: string;
  readonly open: boolean;
  readonly content: ReactNode;
  readonly children: ReactNode;
}

/** The tooltip's markup, hook-free. The bubble stays in the tree, hidden, so a description link to it holds. */
export function TooltipView({ id, open, side, align, content, children }: TooltipViewProps) {
  return (
    <span className="hz-tooltip-anchor">
      {children}
      <span
        id={id}
        role="tooltip"
        className="hz-tooltip"
        data-side={side}
        data-align={align}
        hidden={!open}
      >
        {content}
      </span>
    </span>
  );
}

export interface TooltipProps {
  /** A page-unique id for the bubble. */
  readonly id: string;
  readonly content: ReactNode;
  readonly children: ReactNode;
}

/** A tooltip around `children`, opened by hover or focus inside them. */
export function Tooltip({ id, content, children }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<TooltipPlacement>({ side: "top", align: "start" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reasons = useRef({ hover: false, focus: false });

  const cancel = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancel, []);

  const start = (anchor: HTMLElement, reason: "hover" | "focus") => {
    reasons.current[reason] = true;
    if (timer.current !== null || open) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      const view = anchor.ownerDocument.defaultView;
      if (view !== null) {
        setPlacement(
          tooltipPlacement(anchor.getBoundingClientRect(), view.innerWidth, view.innerHeight),
        );
      }
      setOpen(true);
    }, TOOLTIP_DELAY_MS);
  };
  const end = (reason: "hover" | "focus") => {
    reasons.current[reason] = false;
    if (reasons.current.hover || reasons.current.focus) return;
    cancel();
    setOpen(false);
  };

  return (
    <span
      className="hz-tooltip-host"
      onMouseEnter={(event) => start(event.currentTarget, "hover")}
      onMouseLeave={() => end("hover")}
      onFocus={(event) => start(event.currentTarget, "focus")}
      onBlur={() => end("focus")}
    >
      <TooltipView
        id={id}
        open={open}
        side={placement.side}
        align={placement.align}
        content={content}
      >
        {children}
      </TooltipView>
    </span>
  );
}
