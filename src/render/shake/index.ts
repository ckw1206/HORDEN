// `render/shake` barrel (10-modules.md §3.1, §4.1). The shake module's public surface: the
// trauma controller and its type. The budget it spends is the scene module's (`R-4.5`), and
// the impulses it is given come from whatever derives them from events (`02` §8.2).
export { createShakeController } from "./shake-controller";
export type { ShakeController } from "./shake-controller";
