/**
 * `app/run/audio-sink` — the run's event queue for the mixer (`09` §9.3, `R-31.13`). L6.
 *
 * The sim's events fan out here beside the hit-flash sink. A kind with a binding is held (by
 * reference, in a preallocated array) until the frame ends; the drain then has the drawn
 * snapshot to place each sound by, and hands the event to its binding. A frame with more
 * events than `AUDIO_QUEUE_CAPACITY` drops the surplus, like the flash queue: sound is
 * presentation and never feeds back into the sim. The player's dash, jump, landing and steps
 * are read off the snapshot's player (`R-31.11`), since the sim emits no event for them, and so are
 * the stun cue (`R-30.8`: the tick `player.stunned` turns true) and a Star Fall star's impact
 * (`R-19.7`: its telegraph row is gone as it lands, placed where it lands).
 *
 * The mixer arrives late (its module is a separate chunk, loaded after the page): until
 * `port.engine()` returns it, events are dropped and nothing is held.
 */

import type { EventKind, GameEvent } from "@/core/events";
import type { RenderSnapshot } from "@/core/contracts";
import type { EventSink } from "@/core/contracts";
import type { BindContext, EventBinding, GroundPoint, Locomotion, Mixer } from "@/services/audio";
import { createStarFallWatch } from "@/render/world";

/** The audio services as the run uses them; built by the shell once the audio chunk has loaded. */
export interface AudioEngine {
  readonly mixer: Mixer;
  readonly bindings: Readonly<Partial<Record<EventKind, EventBinding>>>;
  /** The event queue's capacity (`R-31.13`). */
  readonly queueCapacity: number;
  createLocomotion(): Locomotion;
}

/** Where a run finds the audio engine: `null` until it has loaded, or when audio is not wired. */
export interface AudioPort {
  engine(): AudioEngine | null;
}

/** One run's audio: the event sink plus the per-frame drain. */
export interface RunAudio extends EventSink {
  /** After the draw: place and play the frame's events, then the player's locomotion cues. */
  frame(snapshot: RenderSnapshot, dtSeconds: number, aimYaw: number, paused: boolean): void;
  /** Release the run's hold on the mixer (the pause duck). */
  dispose(): void;
}

/** Build the audio sink for one run whose player has handle `playerHandle`. */
export function createRunAudio(port: AudioPort, playerHandle: number): RunAudio {
  let queue: (GameEvent | null)[] = [];
  let count = 0;
  let locomotion: Locomotion | null = null;
  let wasStunned = false;
  const stars = createStarFallWatch();
  let context: BindContext | null = null;
  let current: RenderSnapshot | null = null;
  let boundTo: AudioEngine | null = null;
  let play: (id: string) => void = () => undefined;

  const positionOf = (handle: number, out: GroundPoint): boolean => {
    const snap = current;
    if (snap === null) return false;
    if (handle === playerHandle) {
      out.x = snap.player.x;
      out.z = snap.player.z;
      return true;
    }
    const handles = snap.entityHandles;
    for (let i = 0; i < handles.length; i += 1) {
      if (handles[i] === handle) {
        out.x = snap.entities[i * 7 + 1]!;
        out.z = snap.entities[i * 7 + 3]!;
        return true;
      }
    }
    return false;
  };

  const bind = (engine: AudioEngine): void => {
    boundTo = engine;
    queue = new Array<GameEvent | null>(engine.queueCapacity).fill(null);
    count = 0;
    locomotion = engine.createLocomotion();
    wasStunned = false;
    context = { mixer: engine.mixer, playerHandle, positionOf };
    play = (id) => {
      engine.mixer.play(id);
    };
  };

  return {
    emit(event): void {
      const engine = port.engine();
      if (engine === null) return;
      if (engine !== boundTo) bind(engine);
      if (engine.bindings[event.kind] === undefined || count >= queue.length) return;
      queue[count] = event as GameEvent;
      count += 1;
    },
    frame(snapshot, dtSeconds, aimYaw, paused): void {
      const engine = port.engine();
      if (engine === null) return;
      if (engine !== boundTo) bind(engine);
      const mixer = engine.mixer;
      mixer.setPaused(paused);
      mixer.setListener(snapshot.player.x, snapshot.player.z, Math.sin(aimYaw), Math.cos(aimYaw));
      current = snapshot;
      for (let i = 0; i < count; i += 1) {
        const event = queue[i]!;
        queue[i] = null;
        engine.bindings[event.kind]?.play(event, context!);
      }
      count = 0;
      const stunned = snapshot.player.stunned === true;
      if (!paused && stunned && !wasStunned) play("player_stun");
      wasStunned = stunned;
      stars.step(snapshot);
      for (let i = 0; i < stars.landedCount && !paused; i += 1) {
        const star = stars.landed[i]!;
        if (mixer.admits("star_impact")) mixer.play("star_impact", { x: star.x, z: star.z });
      }
      if (!paused) {
        const p = snapshot.player;
        locomotion!.update(p.x, p.y, p.z, p.grounded, dtSeconds, play);
      }
      current = null;
    },
    dispose(): void {
      boundTo?.mixer.setPaused(false);
      count = 0;
      boundTo = null;
    },
  };
}
