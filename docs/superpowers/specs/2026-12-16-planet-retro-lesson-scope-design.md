# Retro lesson scope

Changes the lesson part of `2026-09-10-planet-feedback-loop-design.md`. The rest of the retro stays as it is.

## Why

Retro lessons are getting more domain specific, and some of that detail has reached the skills.

- Lessons per retro went from 2.8 in September to 3.8 in December.
- 10 of the last 12 skill edits came from a single epic, 9 of them from epic-l.
- `planet-phase-plan` now names MCP views and a `breakWord` prop.

`apply: true` sends a lesson to two places: later phases of the epic, and the feedback review that edits skills. A lesson that only helps the epic can't be kept without also being offered to every epic.

## Goals

- Skill edits come from lessons that hold for unrelated epics.
- Epic-specific lessons still reach later phases of that epic.
- Existing retros stay readable, with no migration.
- A retro runs from merge to finished with no user input.

## Non-goals

- Editing a repo's agent rules from a retro.
- Changing the refinement sweep or the other retro sections.
- Re-scoping the 637 lessons already recorded.

## Anti-goals

- Losing a useful lesson because it isn't general.
- A domain lesson reaching a skill because it is worded generally.

## Approaches

- **A. Raise the bar in the retro's wording.** Smallest change. Later phases lose the epic lessons they use.
- **B. Split lessons by scope.** Picked, then simplified. The first version had separate `planet` and `epic` scopes. The retro can't judge that split reliably: it sees one phase, and lessons already read as general. A general lesson marked `epic` would never have reached the review. The two are now one scope, `keep`, and recurrence across areas decides what is general.
- **C. Stop writing lessons in retros; the review finds patterns from evidence.** Cleanest signal, biggest change, and later phases get no lessons.

## Design

### Lesson fields

`scope` replaces `apply`.

| Scope | Test | Later phases | Feedback review |
|---|---|---|---|
| `keep` | Changes how a later phase is planned, built, or reviewed, in this epic or another. Includes fixes to Planet itself | Yes | Yes |
| `repo` | A convention of the codebase any contributor should follow, with or without Planet | Yes | No; suggested to the user for the repo's agent rules |
| `none` | Taste, a one-off, or nothing a later phase would do differently | No | No |

When a lesson fits both `keep` and `repo`: what the code should look like is `repo`, what to do while planning, building, or reviewing is `keep`.

- `skill` is required for `keep` and omitted otherwise. The allowed values gain `planet-retro`, `planet-proposal`, and `planet-go`; lessons about those are tagged `not-planet` today. New retros no longer use `not-planet`.
- `repeat_of` is unchanged.
- `planet retro write` requires `scope` and rejects a draft that has only `apply`.
- Old retros parse as before. Their lessons have `scope: null` and keep `apply`.

### Retro

Gives each candidate a scope, writes the retro, sets the phase `reviewed`, and then shows a short summary with each lesson and its scope. There is no question and no cap. The user can correct a scope afterwards, which rewrites the retro. `repo` lessons are shown together as suggested agent rules; nothing is edited.

A manual phase asks nothing either. Its outcome comes from the phase's recorded events and prompts. When they show nothing different, it says "no differences recorded" and does not claim the user confirmed it.

One stop remains: a cut that was wrong still returns `re-cut: <why>`, because it changes the plan.

### Starting the retro

When the watcher reports a merge, `planet-pr-feedback` cleans up and goes straight to the retro, without the "Retro now or later" question. It does so only when the phase is `shipped`, meaning every PR in it has merged. Otherwise it says which PRs are still open.

This needs the session open and the watcher running. Without them, the retro runs at the next `/planet:go <epic>`, as today.

### Phase-plan

Reads the `lessons` list in `planet epic show --json`, which it already loads, instead of only the blockers' retros. It considers `keep`, `repo`, and old `apply: true` lessons, within three limits:

1. **It must match.** A lesson applies only when this phase does the thing the lesson is about. Others are skipped and not listed.
2. **It can't add work.** A lesson changes how a planned commit is written or checked. It can't add a commit, widen the scope, or override `plan.md` or the repo's rules. When it seems to need that, phase-plan asks.
3. **It ends with the epic.** Only a skill edit lasts longer.

The limits replace the user's filter on lessons, which declined 23% of them. Reading "Lessons applied" in a plan is not counted as a safeguard.

This fixes two gaps. Phases that don't block each other never saw each other's lessons. Lessons tagged `planet-implement` reached no later phase; now phase-plan writes them into the commits or Verification, which implement follows.

### Feedback review

The report has `scope` on each lesson. The review reads `keep` lessons and old `apply: true` ones. It starts from groups that have at least one lesson newer than the last review; older lessons still count as the second epic. It drops a group the current skill already covers. What remains leads to a skill edit only when the lesson appears in two epics from different areas. An area is what the epic works on: a product surface, a library, a host, or a kind of tooling. Epics that share any of these count as one. Skill-tagged rejections follow the same rule.

The first version asked whether the lesson still said something once its names were removed, then asked for a past phase it would have changed. Neither filtered anything in testing: the first passed 97% of groups, and for the second the model made up a plausible phase from its title. The review can check areas against facts.

Exceptions: a lesson the user names in the request needs no recurrence. A defect in Planet's own mechanics (commands, store, hooks, sweep prompts, hand-offs between skills), not advice on planning or building, needs only two phases.

Replacement text leaves out every library, product, host, and component name from the source epics. The appendix lists groups waiting for a second area. Other singletons become a count. The existing "Already covered" list stays, so a rule that exists but isn't followed is still visible.

### Cleanup

Remove the MCP view and `breakWord` examples from `planet-phase-plan` step 5. The general rules around them stay.

## Trade-offs

- General lessons land later. "Review the branch before the PR" would have waited for a second area.
- The review has more lessons to group.
- Some weak lessons will shape plans in their own epic. The findings document is the one place the user checks lessons, before they change a skill.
- A lesson wrongly marked `repo` still reaches later phases but not the review.

## Testing

- CLI: specs for parsing each scope, rejecting a new draft without one, reading old retros, and the report and epic view output.
- Model calls: see Test results.
- Unattended run: one real merge, from the watcher line to `reviewed`, with no input. Note any permission prompt.
- Review rule, before any code changes: run the grouping over the last two reviews' lessons and compare with the 12 edits they made.

## Test results

Run 2026-12-16: three fresh sonnet subagents per test, expected answers written first.

| Call | Cases | Correct |
|---|---|---|
| Retro: `keep`, `repo`, or `none` | 16 | 48 of 48 |
| Review: general or domain | 12 groups | 36 of 36 |

Two borderline lessons were checked for consistency only. The 360px width lesson got `keep` three times. "Keep a docs-only PR body near 100 words" got `keep` twice and `none` once.

Limits: Claude picked the cases and wrote the expected answers, and most cases were clear ones. Some group quotes were shortened or paraphrased. The test didn't cover writing lessons from a real phase, or finding matching lessons across epics.

The matching replay in `docs/superpowers/notes/2026-12-16-lesson-matching-replay.md` missed its bar. It showed the two-epic rule alone lets too many groups through, which is why the review needs a new lesson, a coverage check, and two areas.

## Left to the builder

Exact skill wording within the word budgets, report text format, and version bumps.
