// Every headless test file starts with the engine loaded and the engine mover installed behind the
// enemy-move seam (DECISIONS.md D-529: the seam is permanent and a run always resolves through the
// engine). A test that wants the stock slide installs `null` with `setEnemyMoveBackend` and restores.
import { initPhysics } from "@/sim/physics";

await initPhysics();
