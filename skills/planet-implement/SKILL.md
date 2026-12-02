---
name: planet-implement
description: Only invoked by the Planet router, never on its own, for a phase whose status is planned or in-progress. Do not use outside a Planet session.
user-invocable: false
allowed-tools: Bash(planet *), Bash(git *), Bash(gh pr create *), Bash(gh pr view *), Bash(gh pr edit *), Bash(gh api user *)
compatibility: Claude Code with the planet plugin loaded. gh authenticated. Linear MCP connected when the phase closes a ticket.
metadata:
  version: 0.10.0
---

# Planet: implement

Input from the router: `epic: <slug>`, `dir: <path>`, `phase: <N>`, and `base: <M>` when the branch stacks on phase M's. Precondition: the phase is `planned`, or `in-progress` when resuming. Output: a PR on its own branch, linked to the phase by the hook, and the return line. Three rules below are borrowed; `references/borrowed.md` says from where.

## Critical rules

- The phase document is the plan. Work Commits in order; never reorder, merge, or add one. A deviation that keeps a commit's intent (a name, a signature) is fine; note it for the PR body. A commit whose intent cannot be met stops the work (Blockers).
- A commit with `Test first` starts with that test: write or adjust it, run it, see it fail, then implement. Moves, renames, and refactors have none.
- Run each commit's Check after making it, and every Verification step before the PR; read the output. Nothing is done until the output says so.
- Store writes only through `planet`. Never edit `plan.md` or the phase file; re-planning goes through the router.
- Never commit to the default branch.
- When a commit removes or moves code, grep the files it touches for comments that describe that code and fix or remove them in the same commit.
- Prose a commit adds to docs or rules follows the repo's writing rules the first time: short sentences, no hedging, no narration of the work.
- Pushes, body edits, and rebases follow `references/pr-lifecycle.md`; on a draft nobody else has reviewed, none of them asks first.

## Steps

1. **Start.** Run `planet session start <slug> --phase <N> --step implement`. `planet epic show <slug> --json` gives the phase's path, status, and kind. Read the phase file and `plan.md`'s Constraints. Nothing else from the store.
2. **Review.** Compare each commit's Files and Change with the code. A mismatch, or two commits that conflict, stops here per Blockers before anything changes.
3. **Branch.** Name it `<login>/<ticket>-<phase slug>` with the ticket lowercased when Closes names one, else `<login>/<phase slug>`, login from `gh api user -q .login`; never ask. From the up-to-date default branch, or from phase `base`'s branch when the router passed one: `git checkout -b <name>`, then run the repo's setup (install, codegen) before any Check. Resuming: when the branch exists, check it out; its commits (`git log --format=%s <default>..HEAD`) must be a prefix of the Commits subjects, else stop per Blockers; skip to the first subject missing.
4. **Implement.** For each commit: Test first when present, then the Change, then the Check, then `git add` the Files and `git commit -m "<subject>"` (the heading without its number). One commit per section. Keep a list of deviations.
5. **Verify.** Run every Verification step, set up per `references/verification.md`; a step you cannot perform blocks. A failure whose fix belongs to a commit already made gets a fix-up commit naming that commit; anything else stops per Blockers.
6. **PR.** Review `<default>..HEAD` against the repo's agent rules and grep added lines for invisible Unicode; fix findings in fix-up commits. Read `references/pr-lifecycle.md`. `git push -u origin <branch>`, then `gh pr create --draft --title "<phase title>" --body-file <a file in the scratch directory>`, the body written as the reference says. The hook links the PR to the phase.
7. **Record, watch, return.** `planet phase event <slug> <N> implemented --sha $(git rev-parse HEAD)` once per PR. Then start `planet watch <slug> <N>` as a background Bash task (`run_in_background: true`) and say in one line that a 👍 or 👀 on a PR comment will bring it into this chat. Return `phase <N> implemented, <PR url>`.

## Blockers

Stop and say which commit, what the code shows instead, and what would unblock it. Leave the branch and its commits in place. Run `planet phase event <slug> <N> blocked "<why>"` (single quotes if the why contains a double quote). Return `phase <N> blocked at commit <k>: <why>`.

## Troubleshooting

- The phase is `draft`: it has no plan; return `phase <N> not planned`.
- The phase is `manual`: ask whether to run its Steps. On yes, work them in order, reading each observation, and write the findings the last Step names. Then return `phase <N> manual`.
- `planet session start` reports no epic or no session id: return its message.
- `planet epic show` lists no PR on the phase after it opened: the hook missed it; run `planet link <slug> <N> <url>`.
- `gh pr create` fails: report the error and the pushed branch, then `planet link` once the PR exists.
- A Check is an observation, not a command: perform it and say what you saw.
