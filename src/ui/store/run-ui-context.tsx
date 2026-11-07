/**
 * `ui/store/run-ui-context` — hands the store and the command bridge to components
 * (`08` §3.4). Components read the store through {@link useRunUiSelector} and send
 * commands through {@link useRunUiBridge}; they hold nothing else of the run.
 */

import { createContext, useContext, type ReactNode } from "react";
import { useStore } from "zustand";
import type { RunUiBridge } from "@/core/contracts";
import type { RunUiState, RunUiStore } from "./run-ui-store";

interface RunUiContextValue {
  readonly store: RunUiStore;
  readonly bridge: RunUiBridge;
}

const RunUiContext = createContext<RunUiContextValue | null>(null);

/** Provide the store and bridge to every component below. */
export function RunUiProvider(props: {
  readonly store: RunUiStore;
  readonly bridge: RunUiBridge;
  readonly children: ReactNode;
}) {
  return (
    <RunUiContext.Provider value={{ store: props.store, bridge: props.bridge }}>
      {props.children}
    </RunUiContext.Provider>
  );
}

function useRunUiContext(): RunUiContextValue {
  const value = useContext(RunUiContext);
  if (value === null) throw new Error("ui/store: component rendered outside a RunUiProvider");
  return value;
}

/** Subscribe to a slice of the store; re-renders when the selected value changes. */
export function useRunUiSelector<T>(selector: (state: RunUiState) => T): T {
  return useStore(useRunUiContext().store, selector);
}

/** The command surface the UI sends down to the run. */
export function useRunUiBridge(): RunUiBridge {
  return useRunUiContext().bridge;
}
