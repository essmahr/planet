---
name: planet-feedback-review
description: Only invoked by the Planet router, never on its own, for the request "review feedback" in the plugin repo. Do not use outside a Planet review session.
user-invocable: false
allowed-tools: Bash(planet *), Bash(git *), Bash(npm test), Bash(npm run typecheck)
compatibility: Claude Code with the planet plugin loaded, run from the plugin repo itself.
metadata:
  version: 0.6.0
---

# Planet: feedback-review

Input from the router: `since: <date or none>`. Precondition: the current directory is the plugin repo and `planet session review` has run. Output: a findings document proposed for approval and recorded in the store, edits committed on a branch, and the return line.

## Critical rules

- Read `planet feedback report --json` and the retros it lists. Not raw proposals or prompts; the report carries the rejections verbatim.
- An edit needs the same lesson, or the same `skill` rejection, in two epics from different areas. An area is what the epic works on: a product surface, a library, a host, or a kind of tooling. Judge it from the epic's title and phases, not from how general the lesson sounds. Epics that share any of these are in one area and count as one, however many there are.
- Two exceptions. A lesson the user named in the request needs no recurrence and skips step 2's drops. A defect in Planet's own mechanics (commands, store, hooks, sweep prompts, hand-offs between skills), not advice on planning or building, needs only two phases.
- Every edit is exact replacement text for a named skill file and section, with every library, product, host, and component name from the source epics removed. An edit that changes behavior is micro-tested per `references/micro-test.md` before its commit, and dropped when the control arm does not show the failure. Run `npm test` before each commit; a budget failure is fixed by trimming in that skill and said in the commit body. A `planet-cli` group is a code change instead: the command, the behavior change, and a spec in `test/` that fails before it, which stands in for the micro-test.
- Never commit to `main`. Edit only `skills/`, and `cli/` with `test/` for a `planet-cli` group; pushback about superpowers, CLAUDE.md, or other repos goes under "not Planet's to fix".
- The findings document is written by `planet-proposal` and recorded by `planet proposal approve review latest --to review`. Nothing else is written to the store.

## Steps

1. **Report.** `planet feedback report --json`. Take `lessons` with `review: true`, `skill_rejections`, and `reviews`. Each lesson row carries `path`; read that retro's Lessons section for the evidence line. Older retros tag CLI lessons `not-planet` with a `(planet CLI)` prefix; count those as `planet-cli`.
2. **Group.** Cluster by what they ask for, not by wording. Match against every `review: true` lesson and skill rejection, whatever its date: a second epic can come months later. Drop a group with nothing since the last review (a lesson's `written`, a rejection's `date`), and one the current skill text already covers (list it under Already covered). Write down each remaining group's epics with their areas, then apply the rule. Attach every quote with its source. Drop a group whose heading matches one in a past review's `groups`; keep headings stable so this works.
3. **Draft** from `references/findings-template.md`: one section per recurring group with quotes, count, the skill file and section, the edit as a diff block of whole sentences with one unchanged sentence for context, and the word count effect against the harness budget (state words added). Then the appendix, with the groups still waiting for a second area. No recurring group: skip to step 6 with the second return line.
4. **Propose.** Invoke `planet:planet-proposal` with `epic: review`, `to: review`, and no `changes:`, since this is the document's first proposal. On rejection, amend in place and propose again with `changes:` for the amendment. On `aborted: <message>`, run `planet proposal reject review latest --feedback "<message>"` and return `feedback-review aborted: <message>`.
5. **Apply.** `git checkout main && git pull --ff-only`, then `git checkout -b feedback-review/<date>`. For each skill file in the approved document, apply its replacements; for each edit that changes behavior, run the micro-test and add its `Tested:` line to the findings document's appendix, reverting an edit whose control did not fail; run `npm test`; commit `<skill>: <group heading, lowercased>`. For a `planet-cli` group, write its spec and watch it fail, make the change, run `npm run typecheck` and `npm test`, and commit `cli: <group heading, lowercased>`. Leave the branch checked out.
6. **Return** `feedback review done, feedback-review/<date>`, or `feedback review done, nothing recurs`.

## Example

Report: three lessons to review, two `skill` rejections, one past review dated 2026-09-01 with the group "Name the spec file in phase plans". Two lessons and one rejection, from a form migration and a build tooling epic, so two areas, all ask phase-plan to state the test file and its describe block before implementation; that group recurs and is new. One rejection asks implement to stop adding docblocks: seen once, appendix. Draft: one recurring group pointing at `skills/planet-phase-plan/SKILL.md` step 5 with the replacement sentence and "659 to 671 of 1,500". Propose, approve, record. Branch `feedback-review/2026-09-10`, one commit `planet-phase-plan: name the test file and describe block in commits`, `npm test` green. Return `feedback review done, feedback-review/2026-09-10`.

## Troubleshooting

- `planet feedback report` lists no lessons and no skill rejections: return `feedback review done, nothing recurs` without proposing.
- `planet-proposal` reports the hooks did not run: `planet session review` was not run; return that message to the router.
- `npm test` fails on a budget after an edit: trim the same skill's Example or Troubleshooting until it passes; say so in the commit body.
- `main` is behind the remote: `git pull --ff-only` before branching; if that fails, stop and report.
