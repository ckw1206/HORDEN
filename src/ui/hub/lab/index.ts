// `ui/hub/lab` module barrel (`10` §4.1). Re-exports only, by name.
export { UpgradeLaboratory, UpgradeLaboratoryView } from "./laboratory";
export type { UpgradeLaboratoryProps, UpgradeLaboratoryViewProps } from "./laboratory";
export { buildLabView, labRefusalText, labToastText } from "./lab-view";
export type { LabRowState, LabRowView, LabView } from "./lab-view";
export { createLabStore } from "./lab-store";
export type { LabRefusal, LabState, LabStore } from "./lab-store";
export { LAB_CATALOG, labStrings, REFUSAL_KEY } from "./lab-strings";
export type { LabStrings } from "./lab-strings";
export { LAB_CSS } from "./lab-css";
