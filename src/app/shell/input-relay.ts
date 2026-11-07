/**
 * `app/shell/input-relay` — the settings service's input port, over a run's input service
 * (`08` §10, §11; R-4.2). L6.
 *
 * The settings service is built once per page but each run builds its own input service. The
 * relay holds the sensitivity and the invert-Y setting the service last applied, forwards each
 * change to the attached input service, and applies the held values the moment a new input
 * service attaches, so a run starts with the settings the player has chosen.
 */

import {
  CAM_SENSITIVITY_DEFAULT,
  type CreateInputService,
  type InputService,
} from "@/services/input";
import type { SettingsInputPort } from "@/services/settings";

/** The relay: a settings input port that follows the live run's input service. */
export interface InputRelay extends SettingsInputPort {
  /** Apply the held settings to `input` and follow it; returns a function that stops following. */
  attach(input: InputService): () => void;
}

/** Create a relay holding the defaults until the settings service says otherwise. */
export function createInputRelay(): InputRelay {
  let sensitivity = CAM_SENSITIVITY_DEFAULT;
  let invertY = false;
  let current: InputService | null = null;
  return {
    setCamSensitivity(value) {
      sensitivity = value;
      current?.setCamSensitivity(value);
    },
    setInvertY(value) {
      invertY = value;
      current?.setInvertY(value);
    },
    attach(input) {
      current = input;
      input.setCamSensitivity(sensitivity);
      input.setInvertY(invertY);
      return () => {
        if (current === input) current = null;
      };
    },
  };
}

/** A factory that attaches every service it builds to `relay`, and detaches it on dispose. */
export function relayInputFactory(
  create: CreateInputService,
  relay: InputRelay,
): CreateInputService {
  return (deps) => {
    const input = create(deps);
    const detach = relay.attach(input);
    return {
      ...input,
      dispose() {
        detach();
        input.dispose();
      },
    };
  };
}
