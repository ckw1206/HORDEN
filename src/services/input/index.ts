// `services/input` module barrel (10-modules.md §4.1). The input service's public
// surface: the per-frame `InputFrame` producer. Re-exports by name only (§4.1) and
// carries no logic.
export { CAM_SENSITIVITY_DEFAULT, CAM_SENSITIVITY_MAX, CAM_SENSITIVITY_MIN } from "./constants";
export { createInputService } from "./input-service";
export type { CreateInputService, InputService, InputServiceDeps } from "./types";
export {
  ACTION_BINDINGS,
  ACTION_IDS,
  GAMEPLAY_ACTION_BIT,
  cardKeyboardCode,
  isActionId,
} from "./action-bindings";
export type { ActionBinding, ActionId } from "./action-bindings";
export { createInputDevices } from "./input-devices";
export type { DevicesDocument, InputDevices, InputDevicesDeps, PadEvent } from "./input-devices";
export type { InputMethod } from "./input-method";
export { keyLabel } from "./key-labels";
export { createBrowserPadSource } from "./pad/pad-source";
export type { PadSource } from "./pad/pad-source";
export { classifyPad } from "./pad/pad-profile";
export type { PadGlyphFamily, PadProfile, PadVendor } from "./pad/pad-profile";
export { PAD_BUTTON, createPadState } from "./pad/pad-state";
export type { GamepadLike, PadState } from "./pad/pad-state";
export {
  INPUT_DEADZONE,
  PAD_ASSIST_TRIGGER_GAP_PP,
  PAD_CURVE_CHOICES,
  PAD_CURVE_DEFAULT,
  PAD_DEADZONE_DEFAULT,
  PAD_DEADZONE_RANGE,
  PAD_GLYPH_FAMILIES,
  PAD_GLYPH_STYLE_DEFAULT,
  PAD_LOOK_RATE_RAD_S,
  PAD_LOOK_SENS_DEFAULT,
  PAD_LOOK_SENS_RANGE,
  PAD_PITCH_RATE_RATIO,
  PAD_SLOTS,
  PAD_STICK_OUTER,
  PAD_SWITCH_LOCKOUT_FRAMES,
  PAD_SWITCH_MOUSE_PX,
  PAD_SWITCH_STICK,
  PAD_SWITCH_WINDOW_FRAMES,
  PAD_TRIGGER_PRESS,
  PAD_TRIGGER_RELEASE,
  PAD_VENDOR_MICROSOFT,
  PAD_VENDOR_NINTENDO,
  PAD_VENDOR_SONY,
} from "./constants";
