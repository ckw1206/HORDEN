/**
 * `ui/root/kit/monogram` — the two-letter monogram that stands in for an icon until the art
 * lands (UI v2 §3.3, §11.1): the initials of a name's first two words, or the first two letters
 * of a one-word name, upper-cased. Words split on spaces, underscores and hyphens.
 */

export function monogram(name: string): string {
  const [first = "", second = ""] = name.trim().split(/[\s_-]+/);
  return (second === "" ? first.slice(0, 2) : first.charAt(0) + second.charAt(0)).toUpperCase();
}
