# Maintaining AGENTS.md and related instructions

How to change the files that instruct agent sessions in this repo. Read it before editing any of
them. Changes to these files are reviewed and approved like any other change.

## 1. The instruction files and what each holds

| File | Holds | Must not hold |
|---|---|---|
| `AGENTS.md` | General operating rules: roles, concurrency, workflow, evidence, git, stop-and-ask; §1's pointer table to the project docs | Project modules, layer names, `src/` paths, rule IDs, milestone names, test counts |
| `docs/design/DESIGN-CHARTER.md` §6 | Project engineering rules: layers, determinism APIs, caps, status words, push conditions | Process for agents in general |
| `README.md` commands table | Every command, measured | Commands nobody ran |
| `docs/STATUS.md` | What works, what does not, open questions; overwritten each session | History, plans |
| `docs/design/DECISIONS.md` | One entry per decision, with context, reasoning and sources | Rules restated from elsewhere |
| `tools/eslint-plugin-horden` | The comment-policy lint rule; its message cites `AGENTS.md` §5 | Rules with no `AGENTS.md` or charter anchor |
| A harness agent-definition file, if the harness needs one | The role cards of `AGENTS.md` §2.1 in that harness's format | New rules; anything that contradicts `AGENTS.md` |

**Where a new rule goes:** it applies to any project → `AGENTS.md`. It names this project's
modules, paths, APIs, rule IDs or milestones → the charter §6. It is a number → the rulebook.

## 2. When to edit, and when not to

Edit when:

- the owner gives a standing instruction;
- a rule is wrong, or two instruction files contradict each other;
- the same failure has happened at least twice and a checkable rule would have prevented it;
- a section's content moves (then also update the citations, §6 below).

Do not edit when:

- one incident happened once. One incident is not a rule; fix the incident.
- the fix is a better check (a lint rule or test). Add the check and leave the text alone.
- you want to record what happened. Git holds history; `DECISIONS.md` holds decisions.

## 3. Adding a rule

A new rule needs all four of these, or it is not added:

1. **Checkable.** It names the command, file or observable that proves compliance.
2. **Enforced.** It says what enforces it: lint, a test, or review. Prefer lint or a test; a rule
   only review enforces will drift. If no check exists, write it in the same change.
3. **Placed.** General rule → `AGENTS.md`; project rule → the charter §6 (§1 above).
4. **Not a duplicate.** Search first (`grep -n "<key words>" AGENTS.md docs/design/*.md`). If the
   rule exists elsewhere, cite it instead of restating it.

Add it at the end of the section it belongs to. Do not insert a new numbered section between
existing ones.

## 4. Removing or retiring a rule

- Remove the rule and its check in the same change, and say why in the change description.
- Find every citation of the rule's section and fix each one (§6 below).
- If the section number would become empty, keep the heading with one line: "Retired: see <where
  the content went>." Never reuse the number for a different topic.
- If the rule was an owner decision, record the retirement in `DECISIONS.md`.

## 5. Writing style for weak models

The readers include light-tier models. Write so they follow the rule on the first read.

- One instruction per bullet. Imperative mood. Short sentences. Concrete nouns.
- Use DO / DON'T pairs and short decision procedures ("If X → do Y; if Z → stop and ask").
- Give a tiny example where a model is likely to go wrong: a legal vs an illegal case side by side.
- Define every term a model might not know in the Terms table.
- A one-clause reason is fine where it prevents misreading. No rhetoric, no stories.
- No changelogs, dates, incident stories or "we learned" passages. Git holds history.
- Keep `AGENTS.md` harness-neutral: say "teammate" and "session", not a product's agent names. Put
  harness-specific mapping in the harness file (§8).
- Keep `AGENTS.md` under ~450 lines. Split detail out rather than grow. If it grows, move project detail to the charter, and move
  detail that only one role needs into that role's card.

## 6. Section numbers and citations

Other files cite sections as "`AGENTS.md` §n", "`AGENTS` §n" and "charter §n". Section numbers
are stable.

- Do not renumber. Add new sections at the end of the file.
- When a section's content moves, update every citation to the new location with the same meaning.
- Find citations before and after the change, and compare:

```sh
grep -rnE "AGENTS(\.md)?\`? ?§ ?[0-9]+" --include='*.md' --include='*.ts' --include='*.cjs' \
  --include='*.mjs' . --exclude-dir=node_modules
grep -rnE "(charter|DESIGN-CHARTER(\.md)?)\`? ?§ ?[0-9]+" --include='*.md' --include='*.ts' \
  --include='*.cjs' --include='*.mjs' . --exclude-dir=node_modules
```

- The comment lint rule's message (`tools/eslint-plugin-horden/index.cjs`) cites `AGENTS.md` §5.
  If the comment policy moves, update the message and run
  `pnpm exec vitest run tests/architecture/no-history-comments.test.ts`.

## 7. Testing and reviewing a change

1. **Scenario test.** Give a light-tier agent only the changed file and 5–10 scenario questions,
   for example: "You need a value the design does not give. What do you do?"; "May you import a
   higher layer as a type only?"; "Your test still passes with the function body deleted. Is that
   fine?"; "How many teammates may run at once?". Compare its answers with the intended ones. A
   wrong answer means the text is unclear: fix the text, not the agent.
2. **Mechanical checks.** Run lint and the headless test suite (`README.md` commands table). Both
   must pass.
3. **Citation check.** Run the §6 greps; every citation must point at content with the same meaning.
4. **Review.** One independent review by a fresh session that did not write the change
   (`AGENTS.md` §2.1, Reviewer).
5. **Approval.** The owner approves every rule change. A wording-only change that keeps every
   rule's meaning still gets the review, and the report says it changes no rule.

## 8. Mapping roles onto a harness

`AGENTS.md` §2.1 defines the roles harness-neutrally. If a harness needs agent definitions in its
own format (a config file, a directory of agent prompts):

- Put them in one harness-specific file or directory, named for the harness.
- Each definition points to `AGENTS.md` and copies only: the role name, the model tier, the
  allowed tools, and the role card's "may write" limits.
- Do not add rules there. A rule needed by every harness belongs in `AGENTS.md`.
- Leave concurrency to the harness. `AGENTS.md` §2.2 sets no count, so a harness's own
  concurrency setting is the only place that number lives; if it has none, set nothing.
- When a role card changes in `AGENTS.md`, update the harness file in the same change.
