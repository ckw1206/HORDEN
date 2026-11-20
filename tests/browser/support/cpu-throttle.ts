/**
 * `tests/browser/support/cpu-throttle` — an opt-in slow host. With `PW_CPU_THROTTLE=<rate>` in
 * the environment the page's CPU runs `rate` times slower (Chrome DevTools Protocol
 * `Emulation.setCPUThrottlingRate`), which reproduces on a fast machine the frame rates of a
 * slow runner. Unset, or a rate of 1 or less, changes nothing.
 */

import type { Page } from "@playwright/test";

export async function throttleCpu(page: Page): Promise<void> {
  const rate = Number(process.env["PW_CPU_THROTTLE"] ?? "1");
  if (!(rate > 1)) return;
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", { rate });
}
