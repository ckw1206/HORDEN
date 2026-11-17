# UI/UX v3 — the polish pass

`spec-v3.md` is the binding text: open-source icons in place of monograms (§4), the compact Dock
HUD (§5.4), and the shipped screens brought up to date (§5). It amends `../ui-v2/spec-v2.md` only
where it says so, and defers to `../08-ui-ux.md` for every rule and data channel. It uses no external
design system: every colour, size and font is the game's own (`ui-tokens.ts`, `palette.ts`, v2 §3).

The visual reference is the "HORDEN UI v3" design canvas, with eight artboards: in-run HUD, HUD
feedback states, icons, Level-up, Pause, Results, Start and Camp. Its numbers and effect text are
placeholders.

Built on `feat/ui-v3`: §4 and §5.4 in full, plus the icons on Level-up, Pause, Results and the
Laboratory. Everything tagged _Proposed_ or _Needs owner_ in the spec is not built.

Decision record: `../DECISIONS.md` D-523.
