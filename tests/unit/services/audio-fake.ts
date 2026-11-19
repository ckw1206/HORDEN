/** A fake `AudioContext` slice for the mixer tests: records nodes, routing, params and time. */
import type { AudioContextLike, BufferLike } from "@/services/audio";

export class FakeParam {
  value = 1;
  targets: number[] = [];
  setTargetAtTime(target: number): void {
    this.targets.push(target);
  }
  get last(): number {
    return this.targets[this.targets.length - 1] ?? this.value;
  }
}

export class FakeNode {
  connections: unknown[] = [];
  disconnected = false;
  constructor(readonly kind: string) {}
  connect(destination: unknown): unknown {
    this.connections.push(destination);
    return destination;
  }
  disconnect(): void {
    this.connections = [];
    this.disconnected = true;
  }
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam();
  constructor() {
    super("gain");
  }
}

export class FakePanner extends FakeNode {
  readonly pan = new FakeParam();
  constructor() {
    super("panner");
  }
}

export class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
  constructor() {
    super("compressor");
  }
}

export class FakeSource extends FakeNode {
  buffer: BufferLike | null = null;
  readonly playbackRate = new FakeParam();
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stopped = false;
  constructor() {
    super("source");
  }
  start(when?: number): void {
    this.startedAt = when ?? 0;
  }
  stop(): void {
    this.stopped = true;
  }
}

export class FakeContext implements AudioContextLike {
  currentTime = 0;
  state: "suspended" | "running" | "closed" | "interrupted" = "suspended";
  readonly destination = { kind: "destination" };
  readonly gains: FakeGain[] = [];
  readonly sources: FakeSource[] = [];
  readonly panners: FakePanner[] = [];
  compressor: FakeCompressor | null = null;
  resumes = 0;
  suspends = 0;

  resume(): Promise<void> {
    this.resumes += 1;
    this.state = "running";
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspends += 1;
    this.state = "suspended";
    return Promise.resolve();
  }
  createGain(): FakeGain {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }
  createStereoPanner(): FakePanner {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }
  createDynamicsCompressor(): FakeCompressor {
    this.compressor = new FakeCompressor();
    return this.compressor;
  }
  createBufferSource(): FakeSource {
    const node = new FakeSource();
    this.sources.push(node);
    return node;
  }
  decodeAudioData(data: ArrayBuffer): Promise<BufferLike> {
    return Promise.resolve({ duration: data.byteLength / 1000 });
  }

  /** The master gain and the three buses, in build order (`master`, `sfx`, `ui`, `music`). */
  get master(): FakeGain {
    return this.gains[0]!;
  }
  get sfxBus(): FakeGain {
    return this.gains[1]!;
  }
  get uiBus(): FakeGain {
    return this.gains[2]!;
  }
  get musicBus(): FakeGain {
    return this.gains[3]!;
  }

  /** The node kinds a source's signal passes through, from the source to the destination. */
  routeOf(source: FakeSource): string[] {
    const names = new Map<unknown, string>([
      [this.master, "master"],
      [this.sfxBus, "sfx"],
      [this.uiBus, "ui"],
      [this.musicBus, "music"],
      [this.compressor, "limiter"],
      [this.destination, "destination"],
    ]);
    const route: string[] = ["source"];
    let node: unknown = source;
    for (let hops = 0; hops < 10 && node !== this.destination; hops += 1) {
      const next = (node as FakeNode).connections[0];
      if (next === undefined) break;
      route.push(names.get(next) ?? (next as FakeNode).kind);
      node = next;
    }
    return route;
  }
}
