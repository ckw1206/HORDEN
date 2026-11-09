/**
 * `ui/hub/lab/laboratory` — `UpgradeLaboratory` (N5, `08` §4.3). One row per permanent
 * upgrade. A disabled Buy is a native disabled button with no click handler, so it is
 * neither focusable nor activatable; Tab and Enter reach only an affordable purchase. The
 * view is a hook-free tree; the container binds it to the store and the port.
 */

import { useState } from "react";
import { useStore } from "zustand";
import type { HubPort, ProfileReadModel } from "@/core/contracts";
import { LAB_STRINGS } from "./lab-strings";
import { createLabStore } from "./lab-store";
import { buildLabView, type LabView } from "./lab-view";

export interface UpgradeLaboratoryViewProps {
  readonly view: LabView;
  readonly notice: string | null;
  readonly noticeKind: "success" | "refusal" | null;
  readonly pending: boolean;
  readonly onBuy: (id: LabView["rows"][number]["id"]) => void;
  readonly onBack: () => void;
}

export function UpgradeLaboratoryView({
  view,
  notice,
  noticeKind,
  pending,
  onBuy,
  onBack,
}: UpgradeLaboratoryViewProps) {
  return (
    <main className="hz-screen hz-lab" data-testid="laboratory" aria-labelledby="hz-lab-title">
      <h1 id="hz-lab-title" className="hz-title" tabIndex={-1}>
        {LAB_STRINGS.heading}
      </h1>
      <p className="hz-chip" data-testid="lab-essence">
        {LAB_STRINGS.essence}: {view.essenceBalance}
      </p>
      <ul className="hz-lab-list">
        {view.rows.map((row, index) => {
          const enabled = row.state === "purchasable" && !pending;
          return (
            <li
              key={row.id}
              className="hz-panel hz-lab-row"
              data-testid={`lab-row-${row.id}`}
              data-state={row.state}
            >
              <span className="hz-chip-art" aria-hidden="true" data-icon={row.iconId}>
                {row.name.slice(0, 1)}
              </span>
              <div className="hz-lab-info">
                <strong data-testid={`lab-name-${row.id}`}>{row.name}</strong>
                <span data-testid={`lab-level-${row.id}`}>
                  {LAB_STRINGS.level} {row.level} / {row.levelMax}
                </span>
                <span data-testid={`lab-effect-${row.id}`}>
                  {row.description}{" "}
                  {row.effectDelta === null
                    ? LAB_STRINGS.noNextLevel
                    : `${LAB_STRINGS.next}: ${row.effectDelta}`}
                </span>
                {row.capped ? (
                  <span className="hz-banner" data-testid={`lab-capped-${row.id}`}>
                    {LAB_STRINGS.capped}
                  </span>
                ) : null}
              </div>
              <span data-testid={`lab-price-${row.id}`}>
                {row.price === null ? "—" : `${LAB_STRINGS.price}: ${row.price}`}
              </span>
              <button
                type="button"
                className="hz-btn"
                data-variant={enabled ? "primary" : "secondary"}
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
      <p
        className="hz-help"
        role="status"
        aria-live="polite"
        data-testid="lab-notice"
        data-kind={noticeKind ?? undefined}
      >
        {notice ?? ""}
      </p>
      <button
        type="button"
        className="hz-btn"
        data-variant="secondary"
        data-testid="lab-back"
        onClick={onBack}
      >
        {LAB_STRINGS.back}
      </button>
    </main>
  );
}

export interface UpgradeLaboratoryProps {
  readonly port: Pick<HubPort, "purchaseUpgrade" | "readProfile">;
  readonly profile: ProfileReadModel;
  readonly onBack: () => void;
}

/** The laboratory bound to a port; levels and balance are re-read after each purchase. */
export function UpgradeLaboratory({ port, profile, onBack }: UpgradeLaboratoryProps) {
  const [store] = useState(() => createLabStore(port, profile));
  const state = useStore(store);
  return (
    <UpgradeLaboratoryView
      view={buildLabView(state.profile)}
      notice={state.notice}
      noticeKind={state.noticeKind}
      pending={state.pending}
      onBuy={(id) => void state.buy(id)}
      onBack={onBack}
    />
  );
}
