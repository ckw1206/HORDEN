// `src/ui/start` module barrel. Re-exports only, by name, never `export *` (`10` §4.1).
export { StartScreen } from "./start-screen";
export type { StartScreenProps } from "./start-screen";
export { BootGate, BootScreenView } from "./boot-screen";
export type { BootGateProps, BootScreenViewProps, BootStatus } from "./boot-screen";
export { BOOT_STRINGS, START_STRINGS } from "./start-strings";
export { START_CSS } from "./start-css";
