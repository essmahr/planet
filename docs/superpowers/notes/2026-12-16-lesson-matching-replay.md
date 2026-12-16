# Replay: matching lessons across epics

Run 2026-12-16 for Task 1 of `docs/superpowers/plans/2026-12-16-planet-retro-lesson-scope.md`. Three fresh subagents on the session's model each grouped all 489 applied lessons. The answer key was 12 cross-epic pairs from past approved reviews.

## Result: failed

The bar, set before the runs, was 10 of 12 pairs in every run.

| Run | Groups | Pairs found | Pairs where a side was in no group | Marked general |
|---|---|---|---|---|
| 1 | 70 | 7 | 2 | 69 |
| 2 | 70 | 8 | 1 | 69 |
| 3 | 80 | 8 | 0 | 78 |

All groups span at least two epics. Run 1's groups were read in full: a few are loose, such as "Ask the user instead of settling a judgment call", but well under one in five mix unrelated lessons. Runs 2 and 3 were scored but not read in full.

## Why pairs were missed

Every run missed the same three pairs by splitting them: moved comments, the `implemented` tip, and library behavior. Both sides landed in separate groups, and each of those groups also spans two epics. The past reviews had merged related lessons that ask for different things, such as "record `implemented` once" and "record the new tip after a rebase".

The compatibility pair was missed in every run too. One side was in no group in runs 1 and 2. Run 1 also left out both sides of the measuring-phase pair.

## Two problems the test was not looking for

**The two-epic rule lets a lot through.** 70 to 80 groups qualify over the whole history. Counting only groups with a lesson newer than the review before it:

| Review window | Qualifying groups | Edits that review made |
|---|---|---|
| After 2026-11-20, to today | 33 to 40 | 12, over two reviews |
| After 2026-12-02, to today | 17 to 22 | 4 |
| After 2026-12-07, to today | 7 to 12 | not run yet |

Many are probably covered by earlier edits. This was not checked.

**The generality test barely filters in bulk.** It marked 97 to 99% of groups general. "Use server logs to confirm what a client did" was marked general in run 1, and all three of its epics are MCP work.

## The 12 past edits under the new rule

A rough reading, from the groups each edit's lessons landed in:

- **Pass, two epics:** ask before a Decision removes something, `planet proposal approve` alone, a move greps non-TS loaders, run unverified claims, plan code follows the repo's rules, search PRs.
- **Pass, Planet's mechanics in two phases:** compare rebased patches, send the patch file from a path the app opens.
- **Partly:** implement owns PR screenshots. Attaching them spans two epics; retaking them does not.
- **Wait for a second epic:** narrow width with wrapping text, review the branch before the PR.
- **Unclear:** run Verification suites before offering push. Two runs grouped it with formatting lessons, one left it out.

## Follow-up: choosing what is general

Tested on real lessons and the real list of epics, three sonnet runs each.

| Rule | MCP-only "server logs" group held back |
|---|---|
| Name a past phase outside the area that the lesson would have changed | 0 of 3 |
| Two epics from different areas | 3 of 3 |

With the first rule the model picked a phase from its title alone, such as a bug repro, and called that proof. With the second, all three MCP-only groups were held back in every run, and "search PRs before changing code" passed in every run.

"List a generated file only when git tracks it" was expected to pass and was held back in every run, because both of its epics work on the design system. That reading is fair, so the rule stays as it is.
