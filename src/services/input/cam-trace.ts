/**
 * `?camdebug` — a debug trace of every writer of the camera aim (mouse, pad stick). Off unless the
 * page URL carries `camdebug`; then it logs one summary line per 250 ms of activity, with the
 * source, the summed yaw/pitch change in degrees and the pad stick rates. Nothing is recorded
 * otherwise, and the trace never feeds back into the aim.
 */
export interface CamTrace {
  mouse(dxPx: number, dyPx: number, yawDelta: number): void;
  dropped(dxPx: number, dyPx: number, locked: boolean, msSinceLockChange: number): void;
  pad(yawRate: number, pitchRate: number, yawDelta: number): void;
  flush(
    frameDeltaS: number,
    aimYaw: number,
    aimPitch: number,
    locked: boolean,
    live: boolean,
  ): void;
}

const DEG = 180 / Math.PI;

export function createCamTrace(win: Window | null | undefined): CamTrace | null {
  const search = win?.location?.search ?? "";
  if (!/[?&]camdebug(?:=|&|$)/.test(search)) return null;
  console.info("[camdebug] armed (mouse and pad writes to the camera aim are traced)");
  let mouseEvents = 0;
  let mouseDx = 0;
  let mouseYaw = 0;
  let padYaw = 0;
  let padMaxRate = 0;
  let lastFlush = 0;
  let elapsedMs = 0; // summed frame deltas: this service reads no clock (R-33.2)
  return {
    mouse(dxPx, _dyPx, yawDelta) {
      mouseEvents += 1;
      mouseDx += dxPx;
      mouseYaw += yawDelta;
    },
    dropped(dxPx, dyPx, locked, msSinceLockChange) {
      console.info(
        `[camdebug] dropped a glitch mouse event dx=${dxPx} dy=${dyPx} locked=${locked} ` +
          `msSinceLockChange=${msSinceLockChange.toFixed(0)}`,
      );
    },
    pad(yawRate, _pitchRate, yawDelta) {
      padYaw += yawDelta;
      padMaxRate = Math.max(padMaxRate, Math.abs(yawRate));
    },
    flush(frameDeltaS, aimYaw, aimPitch, locked, live) {
      elapsedMs += frameDeltaS > 0 ? frameDeltaS * 1000 : 0;
      if (elapsedMs - lastFlush < 250) return;
      lastFlush = elapsedMs;
      if (mouseEvents === 0 && padYaw === 0) return;
      console.info(
        `[camdebug] t=${elapsedMs.toFixed(0)} yaw=${(aimYaw * DEG).toFixed(1)}° pitch=${(aimPitch * DEG).toFixed(1)}° ` +
          `mouse: ${mouseEvents} ev, dx=${mouseDx.toFixed(0)}px, Δyaw=${(mouseYaw * DEG).toFixed(1)}° | ` +
          `pad: Δyaw=${(padYaw * DEG).toFixed(1)}°, maxRate=${padMaxRate.toFixed(3)} | locked=${locked} live=${live}`,
      );
      mouseEvents = 0;
      mouseDx = 0;
      mouseYaw = 0;
      padYaw = 0;
      padMaxRate = 0;
    },
  };
}
