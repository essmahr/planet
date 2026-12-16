# Findings document

~~~
# Feedback review <date>

Since: <last review date or the beginning>. Sources: <N> lessons to review,
<N> skill-tagged rejections, <N> retros (distinct epic and phase pairs in lessons), <N> epics.

## Recurring

### <what the group asks for, as a sentence>
Areas: <epic>: <its area>; <epic>: <its area> | Planet's mechanics
Seen <N> times in <epics and phases>:
- "<quote>" (<epic> phase <N> | proposal <id>)
- ...
Skill: `skills/<name>/SKILL.md` <section or step>.
```diff
  <unchanged sentence for context>
- <current sentence>
+ <new sentence>
```
Budget: <words before> to <words after> of <budget>.

A `planet-cli` group replaces the Skill, diff, and Budget lines with:
CLI: `planet <command>`: <the behavior change, one sentence>.
Spec: `test/<file>.test.ts` "<test name>", red before the change.

## Appendix

### Tested
- Tested: <skill> <section>: control <fails>/<runs>, variant <passes>/<runs> | control did not fail, dropped

### Waiting for a second area
- <group> (<epic> phases <N>, <N>: <area>)

### Already covered
- <group> (<epics>): <skill and step that says it>

### Singletons
<N> lessons seen once.

### Plan-local
- <text> (<source>): about that epic, not the skill.

### Not Planet's to fix
- <text> (<source>): points at <superpowers | CLAUDE.md | the repo>.
~~~

A lesson tagged `planet-go` is about `skills/go/`.

Under 1,000 words. One `###` per recurring group; the group heading is what
later reviews match against, so keep it stable when the same group recurs.
