/**
 * Types for `tools/fonts/collect-chars.mjs`. The runtime is plain JavaScript; the checker reads
 * this declaration and the vitest loader reads the implementation.
 */

export declare const FIXED_RANGES: readonly (readonly [number, number])[];
export declare const CHARSET_PATH: string;
export declare function collectSourceCodePoints(root?: string): number[];
export declare function isCjk(code: number): boolean;
export declare function buildCharSet(root?: string): number[];
export declare function formatCharSet(codes: readonly number[]): string;
export declare function parseCharSet(text: string): number[];
