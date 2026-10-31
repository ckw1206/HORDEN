import { describe, expect, it } from "vitest";
import { ContentValidationError, SimInvariantError } from "@/core/errors";

describe("core/errors", () => {
  it("names the file, field and rule ID on a content validation failure (AGENTS.md §4)", () => {
    const error = new ContentValidationError({
      file: "enemies/basic.json",
      field: "tier",
      ruleId: "R-9.1",
    });
    expect(error.file).toBe("enemies/basic.json");
    expect(error.field).toBe("tier");
    expect(error.ruleId).toBe("R-9.1");
    expect(error.message).toContain("R-9.1");
  });

  it("keeps the rule ID out of the message only if the caller suppresses it", () => {
    const error = new ContentValidationError(
      { file: "enemies/basic.json", field: "tier", ruleId: "R-9.1" },
      "custom",
    );
    expect(error.message).toBe("custom");
    expect(error.ruleId).toBe("R-9.1");
  });

  it("marks a SimInvariantError with its own name", () => {
    expect(new SimInvariantError("illegal transition").name).toBe("SimInvariantError");
  });
});
