// Regenerates tools/i18n/unihan-hans.txt — the set of Simplified-only ideograph code points,
// UAX #38 §3.7.1 case 3: `kTraditionalVariant` non-empty and `kSimplifiedVariant` empty or
// absent (e.g. 学 → 學). These code points are Simplified in Unicode's own data, so they must
// never appear in zh-Hant-TW strings; the no-Hans gate (tools/i18n/no-hans.mjs) treats any
// occurrence as a hard failure.
//
//   node tools/i18n/fetch-unihan.mjs [--version 18.0.0]
//
// The committed data file keeps the gate test fully offline and deterministic — the test never
// touches the network. Re-run this tool (network + system `unzip` only, no npm dependency) to
// move the gate to a newer Unicode release; the version lands in the data file's header.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { get } from "node:https";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const OUT_PATH = join(REPO, "tools", "i18n", "unihan-hans.txt");
const DEFAULT_VERSION = "18.0.0";

function parseArgs(argv) {
  let version = DEFAULT_VERSION;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--version") version = String(argv[++i]);
    else throw new Error(`fetch-unihan: unknown argument ${a}`);
  }
  return { version };
}

function fetchBuffer(url, redirectsLeft = 3) {
  return new Promise((resolveP, rejectP) => {
    get(url, (res) => {
      const { statusCode = 0, headers } = res;
      if (statusCode >= 300 && statusCode < 400 && headers.location && redirectsLeft > 0) {
        res.resume();
        resolveP(fetchBuffer(headers.location, redirectsLeft - 1));
        return;
      }
      if (statusCode !== 200) {
        res.resume();
        rejectP(new Error(`fetch-unihan: HTTP ${statusCode} for ${url}`));
        return;
      }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolveP(Buffer.concat(chunks)));
      res.on("error", rejectP);
    }).on("error", rejectP);
  });
}

/**
 * Parse `Unihan_Variants.txt` text and return the sorted code points of TR38 case 3
 * (“simplified-only”): non-empty `kTraditionalVariant`, empty or absent `kSimplifiedVariant`.
 * A field counts only when its value has visible content; empty fields mean “not attested”.
 *
 * @param {string} text
 * @returns {number[]}
 */
function simplifiedOnlyCodepoints(text) {
  const hasTrad = new Set();
  const hasSimp = new Set();
  for (const line of text.split("\n")) {
    if (line.length === 0 || line.startsWith("#") || !line.includes("\t")) continue;
    const [cp, field, value = ""] = line.split("\t");
    if (!cp || !cp.startsWith("U+")) continue;
    const code = Number.parseInt(cp.slice(2), 16);
    if (!Number.isFinite(code)) continue;
    const nonEmpty = value.trim().length > 0;
    if (field === "kTraditionalVariant" && nonEmpty) hasTrad.add(code);
    else if (field === "kSimplifiedVariant" && nonEmpty) hasSimp.add(code);
  }
  return [...hasTrad].filter((code) => !hasSimp.has(code)).sort((x, y) => x - y);
}

async function main() {
  const { version } = parseArgs(process.argv.slice(2));
  const url = `https://www.unicode.org/Public/${version}/ucd/Unihan.zip`;
  const dir = mkdtempSync(join(tmpdir(), "unihan-"));
  const zipPath = join(dir, "Unihan.zip");
  try {
    writeFileSync(zipPath, await fetchBuffer(url));
    const unzipped = spawnSync("unzip", ["-p", zipPath, "Unihan_Variants.txt"], {
      maxBuffer: 64 * 1024 * 1024,
      encoding: "buffer",
    });
    if (unzipped.status !== 0) {
      throw new Error(`fetch-unihan: unzip failed (${unzipped.status}): ${String(unzipped.stderr)}`);
    }
    const codes = simplifiedOnlyCodepoints(unzipped.stdout.toString("utf8"));
    if (codes.length < 5000) {
      throw new Error(`fetch-unihan: only ${codes.length} case-3 code points — refusing to write`);
    }
    const header = [
      `# Simplified-only ideograph code points — Unicode ${version}`,
      "# UAX #38 §3.7.1 case 3: kTraditionalVariant non-empty, kSimplifiedVariant empty or absent.",
      "# Any of these characters in a zh-Hant-TW string is a defect (localization-zh-hant.md §4).",
      "# Regenerate: node tools/i18n/fetch-unihan.mjs [--version <v>]",
      `# Source: https://www.unicode.org/Public/${version}/ucd/Unihan.zip (Unihan_Variants.txt)`,
    ];
    const body = codes.map((code) => `U+${code.toString(16).toUpperCase().padStart(4, "0")}`);
    writeFileSync(OUT_PATH, `${header.concat(body).join("\n")}\n`);
    console.log(`wrote ${codes.length} code points (Unicode ${version}) to ${OUT_PATH}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(String(err && err.message ? err.message : err));
  process.exit(1);
});
