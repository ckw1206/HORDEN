// `ui/debug/debug-view-model` — the `R-16.5` hash-diff view and the view-model
// shape (15-roadmap.md §3.2, §5 M1 T9; 14 §6's hash-mutation assertion).
//
// The M1 exit gate requires the hash-diff view to "localise a deliberately
// corrupted tick to the right field and system" (15 §3.2). 14 §6 adds the
// non-vacuity half: a diff that returns a constant "no divergence" satisfies no
// test, so the corruption case below must name a path — not merely be non-null.
import { describe, expect, it } from "vitest";
import { firstDivergence, hex64, type DebugHashedField } from "@/ui/debug/debug-view-model";

function trace(): DebugHashedField[] {
  return [
    { path: "tick", value: "12", system: "—" },
    { path: "store.Transform[3].pos.x", value: "1.5", system: "PlayerMovementSystem" },
    { path: "store.Transform[3].pos.y", value: "0", system: "PlayerMovementSystem" },
    { path: "store.Health[3].health", value: "100", system: "DamageSystem" },
    { path: "rng.STREAM_COMBAT", value: "0x00ff", system: "—" },
  ];
}

describe("firstDivergence — the hash-diff view (15 §3.2, 14 §6)", () => {
  it("returns null for two identical traces", () => {
    expect(firstDivergence(trace(), trace())).toBeNull();
  });

  it("names the first diverging field AND its system", () => {
    const corrupted = trace();
    // Corrupt only the health field; the diff must name that exact path.
    corrupted[3] = { path: "store.Health[3].health", value: "90", system: "DamageSystem" };

    const diff = firstDivergence(trace(), corrupted);
    expect(diff).not.toBeNull();
    expect(diff?.path).toBe("store.Health[3].health");
    expect(diff?.system).toBe("DamageSystem");
    expect(diff?.a).toBe("100");
    expect(diff?.b).toBe("90");
  });

  it("picks the EARLIEST divergence when several fields differ", () => {
    const corrupted = trace();
    corrupted[1] = {
      path: "store.Transform[3].pos.x",
      value: "2.5",
      system: "PlayerMovementSystem",
    };
    corrupted[3] = { path: "store.Health[3].health", value: "90", system: "DamageSystem" };

    // The first diverging field, not the last.
    expect(firstDivergence(trace(), corrupted)?.path).toBe("store.Transform[3].pos.x");
  });

  it("reports a path whose value is unchanged but whose path moved", () => {
    const reordered = trace();
    reordered[1] = {
      path: "store.Transform[3].pos.y",
      value: "1.5",
      system: "PlayerMovementSystem",
    };
    const diff = firstDivergence(trace(), reordered);
    expect(diff?.path).toBe("store.Transform[3].pos.x");
  });

  it("reports the extra path when one trace is longer", () => {
    const shorter = trace().slice(0, 4);
    const diff = firstDivergence(trace(), shorter);
    expect(diff?.path).toBe("rng.STREAM_COMBAT");
    expect(diff?.b).toBe("—");
  });
});

describe("hex64", () => {
  it("renders a 64-bit state as a zero-padded unsigned hex string", () => {
    expect(hex64(0n)).toBe("0x0000000000000000");
    expect(hex64(0xffn)).toBe("0x00000000000000ff");
  });
});
