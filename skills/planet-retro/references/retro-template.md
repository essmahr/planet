# Retro document

Frontmatter is validated by `planet retro write`: `phase` must match, every
lesson has `text` and `scope`, and a `keep` has `skill`. Everything else in the frontmatter is
filled by the CLI.

```
---
phase: <N>
lessons:
  - text: <one sentence, what a skill should do differently>
    scope: keep | repo | none
    skill: planet-phase-plan | planet-implement | planet-pr-feedback | planet-scoping | planet-phasing | planet-intake | planet-proposal | planet-retro | planet-go | planet-cli   (only for keep)
    repeat_of: <phase>   (only when it repeats a prior lesson)
---
# Retro: phase <N>, <title>

## Refinements
From `<implemented_sha>` to `<head_sha>`, <files> files, <insertions>+ <deletions>-.
Own refinements (the range minus loop commits):

| Category | Count | Example |
|---|---|---|
| naming | | |
| comments | | |
| tests | | |
| structure | | |
| scope | | |
| other | | |

Own prompts, each quoted once under the category it drove:
- <category>: "<prompt>"

"no implemented event; refinements not measurable" when the sha is missing.

## Review feedback
Review-driven (loop commits only):

| Category | Count | Example |
|---|---|---|
| naming | | |
| comments | | |
| tests | | |
| structure | | |
| scope | | |
| other | | |

Loop prompts under the category each drove. With no loop commits, replace
the table: review comments grouped by theme, one line each with the file, and
failed checks with the commit that fixed each, from `git log`.

## Plan versus shipped
One paragraph. A blocked event opens it: the commit, why, what the re-plan
changed. Then planned files not changed, changed files not planned, commits
added or dropped, each classed plan wrong, discovered, or scope changed.

## Lessons
One line per lesson, matching the frontmatter: text, scope, the
skill for a keep, the evidence, and "repeat of phase N, applied | not applied by the plan"
when it repeats. "none" when there are no lessons.
```

Under 600 words. A manual phase replaces Refinements, Review feedback, and Plan
versus shipped with `## Outcome`: what the events and prompts show against Done
means and the Steps, or "no differences recorded".
