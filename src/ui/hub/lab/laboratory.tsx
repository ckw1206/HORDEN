/**
 * `ui/hub/lab/laboratory` — `UpgradeLaboratory` (N5, `08` §4.3), the Laboratory tab of UI v2
 * §5.3. One row per permanent upgrade: slot, name with the next delta, level pips `L / max`,
 * price and the Purchase control. A disabled Purchase is a native disabled button with no
 * click handler, so it is neither focusable nor activatable, and its refusal is its label. A
 * purchase shows a C13 toast; a refusal shows a C13 notice. The view is a hook-free tree; the
 * container binds it to the store, the port and the toast timer.
 */

import { useEffect, useState } from "react";
import { useStore } from "zustand";
import type { HubPort, ProfileReadModel } from "@/core/contracts";
import {
  DEFAULT_LOCALE,
  Notice,
  scheduleDismiss,
  ToastView,
  WINDOW_CSS,
  type Locale,
} from "../../root/kit";
import { LAB_CSS } from "./lab-css";
import { labStrings } from "./lab-strings";
import { createLabStore } from "./lab-store";
import {
  buildLabView,
  labRefusalText,
  labToastText,
  type LabRowView,
  type LabView,
} from "./lab-view";

export interface UpgradeLaboratoryViewProps {
  readonly view: LabView;
  readonly locale?: Locale;
  /** The C13 toast after a purchase, or `null`. */
  readonly toast: string | null;
  /** The C13 notice for a refused purchase, or `null`. */
  readonly refusal: string | null;
  readonly pending: boolean;
  readonly onBuy: (id: LabRowView["id"]) => void;
  /** The tab has no history (UI v2 §5.3); a Back control renders only when a host asks. */
  readonly onBack?: () => void;
}

function Pips({ row }: { readonly row: LabRowView }) {
  const pips = [];
  for (let i = 0; i < row.levelMax; i++) {
    pips.push(<span key={i} className="hz-pip" data-on={i < row.level ? "true" : "false"} />);
  }
  return (
    <span className="hz-pips" aria-hidden="true">
      {pips}
    </span>
  );
}

export function UpgradeLaboratoryView({
  view,
  locale = DEFAULT_LOCALE,
  toast,
  refusal,
  pending,
  onBuy,
  onBack,
}: UpgradeLaboratoryViewProps) {
  const strings = labStrings(locale);
  return (
    <main
      className="hz-screen hz-v2 hz-lab"
      lang={locale}
      data-testid="laboratory"
      aria-labelledby="hz-lab-title"
    >
      <style>{WINDOW_CSS + LAB_CSS}</style>
      <section className="hz-window hz-lab-window">
        <header className="hz-window-bar">
          <h1 id="hz-lab-title" className="hz-window-title" tabIndex={-1}>
            {strings.heading}
          </h1>
          <span className="hz-lab-caption">{strings.caption}</span>
        </header>
        <ul className="hz-window-body hz-lab-list">
          {view.rows.map((row, index) => {
            const enabled = row.state === "purchasable" && !pending;
            return (
              <li
                key={row.id}
                className="hz-lab-row"
                data-testid={`lab-row-${row.id}`}
                data-state={row.state}
              >
                <span className="hz-slot" aria-hidden="true" data-icon={row.iconId}>
                  {row.monogram}
                </span>
                <div className="hz-lab-info">
                  <strong className="hz-lab-name" data-testid={`lab-name-${row.id}`}>
                    {row.name}
                    {row.capped ? (
                      <span
                        className="hz-tag"
                        data-kind="status"
                        data-testid={`lab-capped-${row.id}`}
                      >
                        {strings.capped}
                      </span>
                    ) : null}
                  </strong>
                  <span className="hz-lab-effect" data-testid={`lab-effect-${row.id}`}>
                    {row.effectDelta === null
                      ? strings.noNextLevel
                      : `${strings.next}: ${row.effectDelta}`}
                  </span>
                  <span className="hz-lab-desc">{row.description}</span>
                </div>
                <span className="hz-lab-level" data-testid={`lab-level-${row.id}`}>
                  <Pips row={row} />
                  <span className="hz-lab-num">
                    <span className="hz-visually-hidden">{strings.level} </span>
                    {row.level} / {row.levelMax}
                  </span>
                </span>
                <span className="hz-lab-num hz-lab-price" data-testid={`lab-price-${row.id}`}>
                  <span className="hz-visually-hidden">{strings.price} </span>
                  {row.price === null ? row.priceText : `◆ ${row.priceText}`}
                </span>
                <button
                  type="button"
                  className="hz-btn"
                  data-variant={row.primary ? "primary" : "secondary"}
                  data-testid={`lab-buy-${row.id}`}
                  data-autofocus={index === 0 ? "true" : undefined}
                  disabled={!enabled}
                  onClick={enabled ? () => onBuy(row.id) : undefined}
                >
                  {row.buyLabel}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <div className="hz-lab-notice" aria-live="polite" data-testid="lab-notice">
        {toast === null ? null : <ToastView text={`✓ ${toast}`} testId="lab-toast" />}
        {refusal === null ? null : <Notice text={refusal} tone="warning" testId="lab-refusal" />}
      </div>
      {onBack === undefined ? null : (
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="lab-back"
          onClick={onBack}
        >
          {strings.back}
        </button>
      )}
    </main>
  );
}

export interface UpgradeLaboratoryProps {
  readonly port: Pick<HubPort, "purchaseUpgrade" | "readProfile">;
  readonly profile: ProfileReadModel;
  readonly locale?: Locale;
  /** The re-read durable profile after each purchase, for the host's Essence chip. */
  readonly onProfileChange?: (profile: ProfileReadModel) => void;
  readonly onBack?: () => void;
}

/** The laboratory bound to a port; levels and balance are re-read after each purchase. */
export function UpgradeLaboratory({
  port,
  profile,
  locale = DEFAULT_LOCALE,
  onProfileChange,
  onBack,
}: UpgradeLaboratoryProps) {
  const [store] = useState(() => createLabStore(port, profile));
  const state = useStore(store);
  const { purchased, refusal, dismiss } = state;
  useEffect(
    () => (purchased === null ? undefined : scheduleDismiss(dismiss)),
    [purchased, dismiss],
  );
  const buy = async (id: LabRowView["id"]) => {
    await state.buy(id);
    const after = store.getState();
    if (after.purchased !== null) onProfileChange?.(after.profile);
  };
  return (
    <UpgradeLaboratoryView
      view={buildLabView(state.profile, locale)}
      locale={locale}
      toast={purchased === null ? null : labToastText(purchased, state.profile, locale)}
      refusal={refusal === null ? null : labRefusalText(refusal, locale)}
      pending={state.pending}
      onBuy={(id) => void buy(id)}
      {...(onBack === undefined ? {} : { onBack })}
    />
  );
}
