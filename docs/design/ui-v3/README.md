# UI/UX v3 — the polish pass

`spec-v3.md` is the binding text: open-source icons in place of monograms (§4), the compact Dock
HUD (§5.4), and the shipped screens brought up to date (§5). It amends `../ui-v2/spec-v2.md` only
where it says so, and defers to `../08-ui-ux.md` for every rule and data channel. It uses no external
design system: every colour, size and font is the game's own (`ui-tokens.ts`, `palette.ts`, v2 §3).

The visual reference is the "HORDEN UI v3" design canvas, with fifteen artboards: in-run HUD, HUD
feedback states, icons, Level-up, Pause, Results, Start and Camp, then the gap pass: Collection,
Laboratory, Armory, Skill Tree, Statistics, Settings and the flow States. Its numbers and effect text are
placeholders.

Built: §4 and §5.4 in full, plus the icons on Level-up, Pause and Results (the Laboratory
artboard is a record only: the Lab is retired, `DECISIONS.md` D-576). Everything tagged _Proposed_ or _Needs owner_ in the spec is not built.

The gap pass (D-524) builds the seven-tab top bar, Camp's Challenge chip group, the six hub-tab drawings (§5.3) and the flow states (§5.8); those artboards stay Proposed until the owner confirms the look.

Decision record: `../DECISIONS.md` D-523, D-524.
