/** `brutal` — Brutal: harder enemy hits (R-1.20). */

import type { ChallengeDef } from "./types";

export const brutalChallenge: ChallengeDef = {
  id: "brutal",
  displayName: "Brutal",
  description: "Every enemy hit on you lands half again as hard.",
  nameZhHant: "殘暴",
  descriptionZhHant: "每次敵人命中你的傷害都提高一半。",
  modifiers: ["brutal"],
};
