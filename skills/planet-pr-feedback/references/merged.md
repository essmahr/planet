# After a merge

Read step 12's cleanup as done. Nobody is asked anything here.

Read the phase's `status` from `planet epic show <slug> --json --brief`, run
after the sync, and go by it:

- `shipped`, plan mode off: `planet session step retro --phase <N>`, then
  invoke `planet:planet-retro` with `epic`, `dir`, `phase`.
- `shipped`, plan mode on: say the retro is pending because plan mode is on.
- `reviewed`: the retro is already written. Say nothing about it.
- Anything else: the phase has not shipped. Name the PR that holds it back,
  from the `prs` step 12 read: one still open, or one closed without merging. Say the
  retro runs once the phase ships.

Then restore the marker and return `phase <N> merged`.

When the retro returns `re-cut: <why>`, first say in plain words that the phase
was cut wrong and why, which phases that affects, and that no retro was written.
Restore the marker and return that `re-cut: <why>` line instead.
