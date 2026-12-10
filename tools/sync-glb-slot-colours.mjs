// Rewrites each .glb material named `slot_<token>` to the current palette token colour, so a
// palette edit and the baked models stay in step (`09` §10.8). Usage: node tools/sync-glb-slot-colours.mjs
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

const palette = readFileSync("src/render/models/palette.ts", "utf8");
const hex = {};
for (const m of palette.matchAll(/^\s+"?([\w.]+)"?: "(#[0-9a-f]{6})",/gm)) hex[m[1]] = m[2];
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linear = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".glb")) out.push(p);
  }
  return out;
}

let changed = 0;
for (const file of walk("public/assets/models")) {
  const buf = readFileSync(file);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  let dirty = false;
  for (const mat of json.materials ?? []) {
    const token = (mat.name ?? "").replace(/^slot_/, "").replace(/[.][0-9]+$/, "");
    if (!(mat.name ?? "").startsWith("slot_") || hex[token] === undefined) continue;
    const want = linear(hex[token]);
    const have = mat.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
    if (want.every((v, i) => Math.abs(v - have[i]) < 0.0005)) continue;
    mat.pbrMetallicRoughness = { ...(mat.pbrMetallicRoughness ?? {}), baseColorFactor: [...want, have[3] ?? 1] };
    dirty = true;
  }
  if (!dirty) continue;
  let text = JSON.stringify(json);
  while (Buffer.byteLength(text) % 4 !== 0) text += " ";
  const jb = Buffer.from(text, "utf8");
  const rest = buf.subarray(20 + jsonLen);
  const head = Buffer.alloc(20);
  buf.copy(head, 0, 0, 20);
  head.writeUInt32LE(jb.length, 12);
  const out = Buffer.concat([head, jb, rest]);
  out.writeUInt32LE(out.length, 8);
  writeFileSync(file, out);
  changed += 1;
}
console.log("updated", changed, "files");
