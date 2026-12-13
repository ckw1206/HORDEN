// Writes dist/runtime-config.js from the container's environment (VITE_SUPABASE_URL,
// VITE_SUPABASE_ANON_KEY). Both are public by design. Unset or empty values leave the build-time
// values (if any) in charge. Run by the `preview` image before `vite preview`.
import { writeFileSync, existsSync } from "node:fs";

const file = process.argv[2] ?? "dist/runtime-config.js";
if (!existsSync("dist")) process.exit(0);
const env = {};
for (const key of ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"]) {
  const value = (process.env[key] ?? "").trim();
  if (value !== "") env[key] = value;
}
writeFileSync(file, `window.__HORDEN_ENV__ = ${JSON.stringify(env).replace(/</g, "\\u003c")};\n`);
