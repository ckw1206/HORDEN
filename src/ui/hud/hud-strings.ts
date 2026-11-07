/** HUD copy (`08` §6.2 H1–H3, §12.1: every bar carries its numeric value as text). */
export const HUD_STRINGS = {
  health: "Health",
  shield: "Shield",
  level: "Level",
  /** H6 ability bar: the list's label, an empty socket's label and the slot's level prefix. */
  abilities: "Abilities",
  emptySlot: "Empty ability slot",
  levelShort: "Lv",
  xp: "XP",
  /** H2 at the level cap: "full + MAX" (`08` §6.2). */
  xpMax: "MAX",
  time: "Time",
  /** H8: the run-currency label, the Essence banked this run (`08` §6.2). */
  essence: "Essence",
  /** The round indicator label; the index follows it (`R-19.1`). */
  round: "Round",
  /** H9/H10: the boss bar label and phase readout (`08` §6.6). */
  boss: "Boss",
  phase: "Phase",
  /** H11: the wave strip label and the tag on its last, elite segment (`R-1.7`). */
  wave: "Wave",
  elite: "Elite",
  /** H12: the portal prompt (`R-1.9`). */
  portalPrompt: "Hold position to activate",
  /** H14: the dash pips label. */
  dash: "Dash",
} as const;
