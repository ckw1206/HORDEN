#!/usr/bin/env node
/**
 * Draw the controller prompt glyphs (R-33.9, D-555): one SVG sprite of `<symbol>` elements,
 * all original strokes and dots on a 32 x 32 grid in `currentColor`, so the high-contrast
 * setting and the UI scale apply for free.
 *
 * Three face-button families only: `letters` (A B X Y by position), `swapped` (B A Y X by
 * position) and `plain` (a diamond of four dots with the pressed position filled). There is
 * no shapes family. Shared glyphs: bumpers, triggers, the d-pad, sticks and presses, start
 * and back.
 *
 *   node tools/glyphs/build-glyphs.mjs [out.svg]
 *
 * Default output: public/assets/input/glyphs.svg. Deterministic: two runs give the same bytes.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const strokeOf = (width) =>
  `fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`;
const STROKE = strokeOf(2);

/** Letter strokes in a 32 x 32 box (the letter itself spans about x 11..21, y 9..23). */
const LETTER = {
  A: "M11 23L16 9L21 23M13 18H19",
  B: "M12 9V23M12 9H17Q21 9 21 12.5Q21 16 17 16H12M17 16Q22 16 22 19.5Q22 23 17 23H12",
  X: "M11 9L21 23M21 9L11 23",
  Y: "M11 9L16 16L21 9M16 16V23",
  L: "M12 9V23H21",
  R: "M12 23V9H17Q21 9 21 12.5Q21 16 17 16H12M17 16L21 23",
  T: "M11 9H21M16 9V23",
};

/** A letter shrunk to 0.6 and centred on (cx, 16), for the two-letter labels. */
function small(letter, cx) {
  return `<path transform="translate(${cx} 16) scale(0.6) translate(-16 -16)" d="${LETTER[letter]}" ${STROKE}/>`;
}

const POSITIONS = ["bottom", "right", "left", "top"];
const FACE_LETTERS = {
  letters: { bottom: "A", right: "B", left: "X", top: "Y" },
  swapped: { bottom: "B", right: "A", left: "Y", top: "X" },
};
const DOTS = { top: [16, 6], right: [26, 16], bottom: [16, 26], left: [6, 16] };

const symbols = [];
function symbol(id, body) {
  symbols.push(`<symbol id="${id}" viewBox="0 0 32 32">${body}</symbol>`);
}

for (const family of ["letters", "swapped"]) {
  for (const position of POSITIONS) {
    symbol(
      `${family}-${position}`,
      `<circle cx="16" cy="16" r="13" ${STROKE}/><path d="${LETTER[FACE_LETTERS[family][position]]}" ${STROKE}/>`,
    );
  }
}
for (const active of POSITIONS) {
  const dots = POSITIONS.map((p) => {
    const [x, y] = DOTS[p];
    return p === active
      ? `<circle cx="${x}" cy="${y}" r="3.5" fill="currentColor"/>`
      : `<circle cx="${x}" cy="${y}" r="3.5" ${strokeOf(1.5)}/>`;
  }).join("");
  symbol(`plain-${active}`, dots);
}

const bumper = (a, b) =>
  `<rect x="3" y="10" width="26" height="12" rx="4" ${STROKE}/>${small(a, 11.5)}${small(b, 20.5)}`;
const trigger = (a, b) =>
  `<path d="M5 25V15Q5 7 16 7Q27 7 27 15V25Z" ${STROKE}/>${small(a, 11.5)}${small(b, 20.5)}`;
symbol("lb", bumper("L", "B"));
symbol("rb", bumper("R", "B"));
symbol("lt", trigger("L", "T"));
symbol("rt", trigger("R", "T"));

symbol("back", `<rect x="4" y="9" width="24" height="14" rx="3" ${STROKE}/><path d="M10 14H22M10 18H22" ${STROKE}/>`);
symbol("start", `<rect x="4" y="9" width="24" height="14" rx="3" ${STROKE}/><path d="M13 12.5L20 16L13 19.5Z" fill="currentColor"/>`);

const stick = (letter) => `<circle cx="16" cy="16" r="12" ${STROKE}/>${small(letter, 16)}`;
const press = `<circle cx="16" cy="16" r="12" ${STROKE}/><circle cx="16" cy="16" r="6" fill="currentColor"/>`;
symbol("ls", stick("L"));
symbol("rs", stick("R"));
symbol("ls-press", press);
symbol("rs-press", press);

const ARMS = {
  up: "M12 3H20V12H12Z",
  down: "M12 20H20V29H12Z",
  left: "M3 12H12V20H3Z",
  right: "M20 12H29V20H20Z",
};
const CROSS = "M12 3H20V12H29V20H20V29H12V20H3V12H12Z";
symbol("dpad", `<path d="${CROSS}" ${STROKE}/>`);
for (const arm of Object.keys(ARMS)) {
  symbol(`dpad-${arm}`, `<path d="${CROSS}" ${STROKE}/><path d="${ARMS[arm]}" fill="currentColor"/>`);
}

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute">\n' +
  symbols.join("\n") +
  "\n</svg>\n";

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? resolve(here, "../../public/assets/input/glyphs.svg");
writeFileSync(out, svg);
