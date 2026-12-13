import { missingKeys } from "@/ui/root/kit";
import { COOP_CATALOG } from "@/ui/settings";
export { COOP_CATALOG, COOP_IDLE_STATE, CoopBody, codeText } from "@/ui/settings";
export const missingKeysOf = (c: typeof COOP_CATALOG) => missingKeys(c, "zh-Hant-TW");
