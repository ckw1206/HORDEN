import { chromium } from "file:///D:/projects/HORDEN/node_modules/playwright/index.mjs";
const fx = process.argv[2], times = process.argv[3].split(",").map(Number);
const b = await chromium.launch({ channel: "msedge", args: ["--use-angle=d3d11","--enable-gpu","--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on("console", m => { if (["error","warning"].includes(m.type())) errs.push(m.text().slice(0,600)); }); p.on("pageerror", e => errs.push("PAGEERR "+e.message.slice(0,600)));
await p.goto(`http://localhost:5193/tools/vfx-proto/index.html?fx=${fx}`);
await p.waitForFunction(() => window.__ready, null, { timeout: 60000 }).catch(()=>{});
for (const t of times) { await p.evaluate(t => window.__render(t), t); await p.waitForTimeout(150); await p.screenshot({ path: `artifacts/vfx-proto/${fx}-${String(t).replace(".","_")}.png` }); }
console.log(JSON.stringify(await p.evaluate(() => window.__stats?.())));
console.log(errs.slice(0,8).join("\n---\n"));
await b.close();
