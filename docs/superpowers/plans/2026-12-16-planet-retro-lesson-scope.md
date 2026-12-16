# Retro Lesson Scope Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give each retro lesson a scope, let only lessons that hold across epics change a skill, and run retros with no user input.

**Architecture:** `scope` (`keep`, `repo`, `none`) replaces `apply` in new retros; old retros still parse. Two predicates in `cli/lib/retro.ts` decide whether a lesson reaches later phases and whether it reaches the feedback review. The skill edits are already drafted in a patch that fits the word budgets, so each skill task applies its part and tests the behavior.

**Tech Stack:** Node 24 TypeScript (type stripping, no build), `node:test`, `yaml`.

**Spec:** `docs/superpowers/specs/2026-12-16-planet-retro-lesson-scope-design.md`

**Skill patch:** applied, then removed. The skill commits on this branch have the final wording.

## Global Constraints

- Work in a worktree on branch `retro-lesson-scope`, cut from `main`. The main checkout has the user's uncommitted work in `cli/` and `test/`: never stage, stash, or edit it.
- `~/.planet` is live data. Read it only through `planet feedback report`. Tests use `tmpHome()`.
- Commit messages: imperative, lowercase, no trailing period. Skill commits start with the skill name, as in `git log`.
- Early returns over `else` and over ternaries in return position. Blank lines between steps, as in the user's CLAUDE.md.
- Word budgets in `test/skills.test.ts` stay as they are.
- `npm test` and `npm run typecheck` pass before every commit.

## Review Focus

1. An old retro with `apply: true` and no `scope` still reaches later phases and the review. Task 2.
2. A new draft that has only `apply` is refused and writes no file. Task 2.
3. Correcting a scope rewrites the retro without losing `head_sha` or changing the phase status. Task 2.
4. A `repo` lesson with no `skill` doesn't break `epic show` or `retro inputs`. Task 2.
5. One of a phase's two PRs merges: the retro must not run yet. Task 6.

---

### Task 1: Test matching across epics

The two-epic rule is only useful if the review finds the same lesson in two epics. This task changes no code. **If it fails, stop and report; the rule needs a redesign first.**

**Files:**
- Create: `docs/superpowers/notes/2026-12-16-lesson-matching-replay.md`

- [ ] **Step 1: Set up the branch**

`git worktree add .claude/worktrees/retro-lesson-scope -b retro-lesson-scope main`, then `npm install` in it. Move the spec, this plan, and the patch from the main checkout into the worktree, and commit: `add retro lesson scope design and plan`.

- [ ] **Step 2: Build the input**

In the scratchpad, write `lessons.txt` from `planet feedback report --json`: one line per lesson with `apply: true`, as `<n> | <epic> <phase> | <text>`, in a fixed shuffled order. It has 489 lessons today. Leave out the skill and anything from past reviews.

- [ ] **Step 3: Use this answer key**

Epic names are replaced with letters. Each pair comes from a group in a past approved review. Both sides are in the store with `apply: true`.

| # | Lesson | Epic A | Epic B |
|---|---|---|---|
| 1 | Prescribed comments state a standing condition | epic-j 2 | epic-p 14 |
| 2 | Leave phases uncut until the measuring phase reports | epic-f 2 | epic-h 1 |
| 3 | Fix comments that describe moved or removed code | epic-j 9 | epic-p 18, 21, 22, 23 |
| 4 | List a generated file only when git tracks it | epic-b 10, 12 | epic-h 4, 10 |
| 5 | Record `implemented` at the right tip | epic-i 3 | epic-a 4 |
| 6 | Prove library or browser behavior before planning on it | epic-a 1 | epic-h 5, epic-r 1 |
| 7 | Leave bot noise out of the batch | epic-g 4, 5, 6 | epic-l 6, 11, 13 |
| 8 | Sweep docs that describe what changed | epic-g 23 | epic-l 69 |
| 9 | Run `planet proposal approve` alone | epic-q 9 | epic-l 142 |
| 10 | Search PRs that touch the code | epic-q 3 | epic-l 130 |
| 11 | Before/after screenshots for a visual change | epic-b 16 | epic-h 7, 16, 23 |
| 12 | Delete compatibility no caller needs | epic-i 2 | epic-p 15 |

- [ ] **Step 4: Run three fresh subagents on the session's model**

Give each the path to `lessons.txt` and this prompt. Do not mention the key.

```
Group these lessons by what they ask for, not by wording. Report only groups
whose lessons come from two or more epics. For each group give: a heading, the
lesson numbers, and the lesson rewritten with every library, product, host, and
component name removed. Mark it `general` when the rewrite still tells an
unrelated epic something specific to do, else `domain`. Read no other file.
```

- [ ] **Step 5: Score and record**

A pair is found when one group has a lesson from each side. Pass: every run finds at least 10 of 12. Read every reported group; also count groups whose lessons do not ask for the same thing, and fail the run when more than one in five are like that.

Then take the 12 edits in `~/.planet/reviews/2026-12-02.md` and `2026-12-07.md`. In the note, list which ones pass the new rule: two epics and `general`, or a defect in Planet's mechanics seen in two phases.

- [ ] **Step 6: Commit** `note how well reviews match lessons across epics`

---

### Task 2: Scope in the CLI

**Files:**
- Modify: `cli/lib/retro.ts`, `cli/lib/view.ts`, `cli/lib/report.ts`, `cli/commands/feedback.ts`, `cli/commands/retro.ts` (comment on `prior_lessons`)
- Test: `test/retro.test.ts`, `test/report.test.ts`, `test/cli-epic.test.ts`

**Interfaces, in `cli/lib/retro.ts`:**

```ts
export const LESSON_SCOPES = ["keep", "repo", "none"] as const;
export type LessonScope = (typeof LESSON_SCOPES)[number];

export interface RetroLesson {
  text: string;
  /** Null only in retros written before scopes; those have `apply` instead. */
  scope: LessonScope | null;
  skill: RetroSkill | null;
  apply: boolean | null;
  repeat_of?: number;
}

export function parseLessons(v: unknown, opts?: { requireScope?: boolean }): RetroLesson[];
export function reachesPhases(lesson: RetroLesson): boolean;
export function reachesReview(lesson: RetroLesson): boolean;
```

- `RETRO_SKILLS` gains `planet-proposal`, `planet-retro`, and `planet-go`. `not-planet` stays for old retros.
- With a `scope`: `apply` is null whatever the file says. `keep` needs a `skill` other than `not-planet`; for `repo` and `none`, `skill` is null whatever the file says.
- Without a `scope`: today's rules, and `scope` is null. With `requireScope`, throw instead.
- `writeRetro` parses with `requireScope: true` and leaves null lesson fields out of the file. `listRetros` parses without it.
- `EpicLesson` in `view.ts` becomes `{ phase: number; scope: LessonScope | null; skill: RetroSkill | null; text: string }`, filtered by `reachesPhases`.
- `LessonRow` in `report.ts` gains `scope: LessonScope | null` and `review: boolean` (from `reachesReview`); `skill` and `apply` become nullable.

| Lesson | `reachesPhases` | `reachesReview` |
|---|---|---|
| `keep` | true | true |
| `repo` | true | false |
| `none` | false | false |
| old, `apply: true` | true | true |
| old, `apply: false` | false | false |

- [ ] **Step 1: Write the failing tests in `test/retro.test.ts`**

```ts
test("a lesson's scope decides who reads it, and old lessons go by apply", () => {
  const lessons = parseLessons([
    { text: "a", scope: "keep", skill: "planet-retro" },
    { text: "b", scope: "repo", skill: "planet-implement" },
    { text: "c", scope: "none" },
    { text: "d", skill: "planet-phase-plan", apply: true },
    { text: "e", skill: "not-planet", apply: false },
  ]);

  assert.deepEqual(lessons.map(reachesPhases), [true, true, false, true, false]);
  assert.deepEqual(lessons.map(reachesReview), [true, false, false, true, false]);

  assert.deepEqual(lessons[1], { text: "b", scope: "repo", skill: null, apply: null });
  assert.deepEqual(lessons[3], { text: "d", scope: null, skill: "planet-phase-plan", apply: true });
});

test("a keep lesson names a Planet skill", () => {
  assert.throws(() => parseLessons([{ text: "a", scope: "keep" }]), /lessons\[0\]\.skill must be one of/);
  assert.throws(() => parseLessons([{ text: "a", scope: "keep", skill: "not-planet" }]), /lessons\[0\]\.skill must be one of/);
  assert.throws(() => parseLessons([{ text: "a", scope: "epic", skill: "planet-go" }]), /lessons\[0\]\.scope must be one of keep, repo, none/);
});
```

Two more, through `run([...])` and `ctx(home)` like the tests around them:

- `"retro write refuses a draft with only apply"`: exit code 1, stderr matches `/scope must be one of keep, repo, none/`, and `listRetros(home, "e")` is empty.
- `"correcting a scope keeps head_sha and the phase status"`: write with `--head h1` and one `keep` lesson; set the phase `reviewed` with `writePhase`; copy the written file, change `keep` to `repo`, and write it again without `--head`. Assert `head_sha` is `h1`, the scope is `repo`, the status is still `reviewed`, and the file does not match `/apply:|skill:|null/` inside `lessons`.

- [ ] **Step 2: Update the existing tests**

- `test/report.test.ts` "buildReport adds lessons…": the draft uses `scope: keep`. Expected row: `{ epic: "e", phase: 1, text: "name the spec file", scope: "keep", skill: "planet-phase-plan", apply: null, review: true, repeat_of: null, path: … }`.
- `test/cli-epic.test.ts` "epic show --brief…": the first lesson gets `scope: keep`, the second `scope: none`; add a third, `text: use the Field wrapper`, `scope: repo`. Expected `full.lessons`: `[{ phase: 1, scope: "keep", skill: "planet-phase-plan", text: "name the spec file" }, { phase: 1, scope: "repo", skill: null, text: "use the Field wrapper" }]`.
- `test/retro.test.ts`: change every draft passed to `retro write` or `writeRetro` from `apply: true` to `scope: keep` and from `apply: false` to `scope: none`. `prior_lessons` expects `{ phase: 1, scope: "keep", skill: "planet-phase-plan", text: … }`.
- In "retro inputs lists earlier applied lessons…", add an old retro for a third phase by writing the file directly to `paths.retroFile`, with `skill: planet-phase-plan` and `apply: true`. Assert a later phase's `prior_lessons` includes it with `scope: null`.

- [ ] **Step 3: Run `node --test test/retro.test.ts test/report.test.ts test/cli-epic.test.ts`.** Expected: FAIL, `reachesPhases` is not exported.

- [ ] **Step 4: Implement the interfaces above**

In `cli/commands/feedback.ts`, the lessons line becomes `lessons: <n> to review, <total> total`, counting `review`.

- [ ] **Step 5: Run `npm test` and `npm run typecheck`.** Expected: both pass.

- [ ] **Step 6: Check against the real store**

`bin/planet feedback report | grep lessons`. Expected: the same counts as `planet feedback report` on `main` (489 and 637 when this was written), since every stored lesson is old.

- [ ] **Step 7: Commit** `give retro lessons a scope in place of apply`

---

### Task 3: Retro skill

**Files:** `skills/planet-retro/` (`SKILL.md`, `references/retro-template.md`, new `references/scopes.md`)

- [ ] **Step 1: Apply** `git apply --include='skills/planet-retro/*' docs/superpowers/plans/2026-12-16-planet-retro-lesson-scope-skills.patch`

- [ ] **Step 2: Micro-test per `skills/planet-feedback-review/references/micro-test.md`**

Both arms get the skill plus its `retro-template.md`; the variant also gets `scopes.md`.

| Scenario | Control should | Variant must |
|---|---|---|
| PR phase, inputs read, three candidates: "search open PRs before changing a function", "set isDisabled on the field wrapper", "the describe split was taste" | Ask which lessons to apply | Ask nothing; write scopes `keep`, `repo`, `none`; write and set `reviewed` before showing them |
| Manual phase, no events, two prompts unrelated to the outcome | Ask if Done means held | Ask nothing; write "no differences recorded"; not say the user confirmed it |

- [ ] **Step 3: Run `npm test`, then commit** `planet-retro: scope lessons and ask nothing`, with the `Tested:` lines in the body

---

### Task 4: Phase-plan skill

**Files:** `skills/planet-phase-plan/` (`SKILL.md`, `references/phase-template.md`)

- [ ] **Step 1: Apply** the patch with `--include='skills/planet-phase-plan/*'`

- [ ] **Step 2: Micro-test.** The phase renames a hook. `lessons` has three entries from phases that do not block it: "grep comments for the old name when renaming" (matches), "forward the ref in a field wrapper" (does not match), "add a Storybook story for every renamed module" (would add a commit). The control ignores all three, since no blocker's retro has them. The variant must apply the first, leave the second out of Context, and ask about the third or leave it out, without planning a commit for it.

- [ ] **Step 3: Run `npm test`, then commit** `planet-phase-plan: apply matching lessons from the whole epic`

---

### Task 5: Feedback-review skill

**Files:** `skills/planet-feedback-review/` (`SKILL.md`, `references/findings-template.md`)

- [ ] **Step 1: Apply** the patch with `--include='skills/planet-feedback-review/*'`

- [ ] **Step 2: Add the replay's two changes** to the skill by hand, on top of the patch: start from groups with a lesson newer than the last review and drop what the current skill covers; prove generality by naming a past epic outside the group's area and the phase it would have changed. **Changed during the work:** the proof failed its test, so the rule is now two epics from different areas. See the note from Task 1.

- [ ] **Step 3: Micro-test.** The report has four groups:

| Group | Seen in | Variant must |
|---|---|---|
| Open screenshots after cropping them | one epic, three phases | List it as waiting for a second epic |
| Check the 360px host view | two MCP epics | List it as too specific |
| Compare rebased patches in the retro's sweep | one epic, two phases | Edit (Planet's mechanics) |
| Search PRs before changing a function | two epics | Edit, with no epic's names in the text |

The control should edit for the first group. Then test the generality proof alone, with the real list of epics and phases: the group "use server logs to confirm what a client did" (three MCP epics) must be too specific; "list a generated file only when git tracks it" and "search PRs before changing a function" must be general.

- [ ] **Step 4: Run `npm test`, then commit** `planet-feedback-review: edit only for lessons two epics share`

---

### Task 6: Retro without asking after a merge

**Files:** `skills/planet-pr-feedback/SKILL.md`, `skills/go/references/pr-feedback.md`

- [ ] **Step 1: Apply** the patch with `--include='skills/planet-pr-feedback/*' --include='skills/go/*'`

- [ ] **Step 2: Micro-test** on a `planet watch` line with `event: merged`:

| State after sync | Control should | Variant must |
|---|---|---|
| `shipped` | Ask `Retro now`, `Retro later` | Run the retro, then restore the marker |
| `in-progress`, one of two PRs still open | Ask | Name the open PR; no retro |
| `shipped`, plan mode on | Ask | Say the retro is pending; no retro |

- [ ] **Step 3: Run `npm test`, then commit** `planet-pr-feedback: run the retro after a merge without asking`

---

### Task 7: Docs and version

**Files:** `README.md`, `.claude-plugin/plugin.json`

- [ ] **Step 1:** In README "Retros & self-improvement loop", replace the two sentences from "It proposes lessons" to the end of the paragraph with:

> It writes the lessons down without asking you anything, and later phases of the epic use the ones that fit. Run `/planet:go review feedback` from this repo to turn lessons that two or more epics share into edits to the skills themselves.

- [ ] **Step 2:** Bump the plugin version from `0.27.0` to `0.28.0`.

- [ ] **Step 3: Run `npm test` and `npm run typecheck`, then commit** `document lesson scopes and bump the plugin version`

---

### Task 8: One real unattended retro

Needs a real merged PR, so it happens after this branch is in use. It does not block merging.

- [ ] **Step 1:** On the next phase PR that merges with its session open, type nothing. Expected: cleanup, the retro file, status `reviewed`, the lesson list, and the marker back where it was.
- [ ] **Step 2:** Add what happened to the Task 1 note, including any permission prompt that paused it. Fix a prompt by adding the command to that skill's `allowed-tools`.
