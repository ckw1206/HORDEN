/**
 * `core/errors` — the typed errors (10-modules.md §3.2). No gameplay; these are
 * structural error carriers.
 */

/** The attribution a content load failure must name (`AGENTS.md` §4). */
export interface ContentValidationDetail {
  /** The content file the bad record came from. */
  file: string;
  /** The field that failed validation. */
  field: string;
  /** The rule ID (`R-*`) the record violates. */
  ruleId: string;
}

/**
 * A content record failed schema validation at load (`AGENTS.md` §4). Carries
 * the file, the field and the rule ID so a failure is diagnosable, not a bare
 * crash — "a crash without that is a diagnostics defect, not a content defect".
 */
export class ContentValidationError extends Error {
  readonly file: string;
  readonly field: string;
  readonly ruleId: string;

  constructor(detail: ContentValidationDetail, message?: string) {
    super(message ?? `${detail.file}: invalid "${detail.field}" (violates ${detail.ruleId})`);
    this.name = "ContentValidationError";
    this.file = detail.file;
    this.field = detail.field;
    this.ruleId = detail.ruleId;
  }
}

/**
 * A simulation invariant was violated (e.g. an illegal FSM transition,
 * `14` §342). The sim assumes valid input, so reaching this is a defect in the
 * caller or the rulebook, not bad content.
 */
export class SimInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SimInvariantError";
  }
}
