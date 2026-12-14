/**
 * Node decodes no images: three's `GLTFLoader` asks for `self` and `createImageBitmap` to load a
 * textured model (`R-27.5`'s exception), and a headless test reads only its geometry and clips.
 */
const host = globalThis as unknown as Record<string, unknown>;
host.self ??= globalThis;
host.createImageBitmap ??= () => Promise.resolve({ width: 1, height: 1, close: () => undefined });
