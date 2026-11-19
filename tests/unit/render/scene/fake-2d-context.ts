/**
 * A recording stand-in for a `CanvasRenderingContext2D`, for the headless renderer tests (no
 * DOM canvas). It carries the members the renderer's canvas textures use at mount: the
 * damage-number glyph atlas (`09` §15.1) and the fill-based textures.
 */
export interface Fake2dContext {
  font: string;
  textAlign: string;
  textBaseline: string;
  lineJoin: string;
  lineWidth: number;
  strokeStyle: string;
  fillStyle: string;
  /** Glyphs drawn with `fillText`, in call order. */
  readonly filled: string[];
  fillRect(): void;
  clearRect(): void;
  strokeText(): void;
  fillText(text: string): void;
}

export function fake2dContext(): Fake2dContext {
  const filled: string[] = [];
  return {
    font: "",
    textAlign: "",
    textBaseline: "",
    lineJoin: "",
    lineWidth: 0,
    strokeStyle: "",
    fillStyle: "",
    filled,
    fillRect: () => undefined,
    clearRect: () => undefined,
    strokeText: () => undefined,
    fillText: (text: string) => {
      filled.push(text);
    },
  };
}
