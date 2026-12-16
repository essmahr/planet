import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { NOW, SESSION, ctx, fakeGh, run, tmpHome } from "./helpers.ts";
import { createEpic } from "../cli/lib/epic.ts";
import { appendEvent, listEvents } from "../cli/lib/events.ts";
import { linkPrs } from "../cli/lib/link.ts";
import { newPhases, readPhase, writePhase } from "../cli/lib/phase.ts";
import { listRetros, parseLessons, reachesPhases, reachesReview, retroFileName, writeRetro } from "../cli/lib/retro.ts";
import { paths } from "../cli/lib/store.ts";
import type { PrFeedback } from "../cli/lib/gh.ts";
import type { RetroInputs } from "../cli/commands/retro.ts";

const PR = "https://github.com/o/r/pull/7";
const FEEDBACK: PrFeedback = { url: PR, state: "open", merged_at: null, author: "me", viewer: "me", head_ref: "me/x", head_sha: "head777", reviews: [], comments: [], conversation: [], failed_checks: [] };
const LATER = "2026-09-03T16:00:00.000Z";

function setup(): string {
  const home = tmpHome();
  createEpic(home, { slug: "e", title: "E", repos: ["o/r"] }, NOW);
  newPhases(home, "e", [{ slug: "a", title: "A" }]);
  linkPrs(home, "e", 1, [PR], NOW, null);
  return home;
}

test("retro inputs bundles events, prs, files, and prompts after the implemented event", async () => {
  const home = setup();
  appendEvent(home, "e", { phase: 1, kind: "blocked", text: "commit 2", session: SESSION }, NOW);
  appendEvent(home, "e", { phase: 1, kind: "implemented", sha: "impl123", session: SESSION }, LATER);
  mkdirSync(paths.feedback(home, "e"), { recursive: true });
  appendFileSync(paths.prompts(home, "e"), `${JSON.stringify({ ts: NOW, session: SESSION, kind: "implementation", phase: 1, proposal: null, text: "before" })}\n`);
  appendFileSync(paths.prompts(home, "e"), `${JSON.stringify({ ts: "2026-09-03T17:00:00.000Z", session: SESSION, kind: "implementation", phase: 1, proposal: null, text: "rename useFoo to useBar" })}\n`);
  appendFileSync(paths.prompts(home, "e"), `${JSON.stringify({ ts: "2026-09-03T17:00:00.000Z", session: SESSION, kind: "planning", phase: null, proposal: null, text: "other" })}\n`);
  const gh = fakeGh({}, { [PR]: [{ path: "src/a.ts", additions: 3, deletions: 1 }] }, false, undefined, { [PR]: FEEDBACK });
  const r = await run(["retro", "inputs", "e", "1", "--json"], ctx(home, { gh }));
  assert.equal(r.code, 0);
  const j = r.json as Record<string, unknown>;
  assert.equal((j.phase as { id: number }).id, 1);
  assert.equal(j.implemented_sha, "impl123");
  assert.equal(j.implemented_at, LATER);
  assert.equal((j.events as unknown[]).length, 2);
  assert.deepEqual(j.prompts, [{ ts: "2026-09-03T17:00:00.000Z", kind: "implementation", text: "rename useFoo to useBar" }]);
  assert.deepEqual((j.prs as PrFeedback[])[0].head_sha, "head777");
  assert.equal(((j.files as { files: unknown[] }).files).length, 1);
  assert.equal(j.gh_unavailable, false);
});

test("retro inputs stops the prompt window at shipped_at", async () => {
  const home = setup();
  appendEvent(home, "e", { phase: 1, kind: "implemented", sha: "impl123", session: SESSION }, NOW);
  const phase = readPhase(home, "e", 1);
  phase.meta.status = "shipped";
  phase.meta.shipped_at = "2026-09-03T18:00:00.000Z";
  writePhase(phase);
  mkdirSync(paths.feedback(home, "e"), { recursive: true });
  for (const [ts, text] of [["2026-09-03T17:00:00.000Z", "in window"], ["2026-09-03T18:00:00.000Z", "at merge"], ["2026-09-03T19:00:00.000Z", "retro session"]]) {
    appendFileSync(paths.prompts(home, "e"), `${JSON.stringify({ ts, session: SESSION, kind: "implementation", phase: 1, proposal: null, text })}\n`);
  }
  const gh = fakeGh({}, {}, false, undefined, { [PR]: FEEDBACK });
  const r = await run(["retro", "inputs", "e", "1", "--json"], ctx(home, { gh }));
  assert.deepEqual((r.json as { prompts: { text: string }[] }).prompts.map((p) => p.text), ["in window", "at merge"]);
});

test("retro inputs reports gh_unavailable with empty pr data when gh is offline", async () => {
  const home = setup();
  appendEvent(home, "e", { phase: 1, kind: "implemented", sha: "impl123", session: SESSION }, LATER);
  const r = await run(["retro", "inputs", "e", "1", "--json"], ctx(home, { gh: fakeGh({}, {}, true) }));
  assert.equal(r.code, 0);
  const j = r.json as Record<string, unknown>;
  assert.equal(j.gh_unavailable, true);
  assert.deepEqual(j.prs, []);
  assert.deepEqual(j.files, { source: "all", prs: [], files: [] });
  assert.equal(j.implemented_sha, "impl123");
});

test("retro write validates frontmatter, writes the file, appends the reviewed event", async () => {
  const home = setup();
  const draft = join(tmpdir(), `retro-${Date.now()}.md`);
  writeFileSync(draft, ["---", "phase: 1", "lessons:", "  - text: name the test file in the plan", "    skill: planet-phase-plan", "    scope: keep", "  - text: one-off rename", "    skill: not-planet", "    scope: none", "  - text: let a draft phase change kind", "    skill: planet-cli", "    scope: keep", "---", "# Retro: phase 1", "", "## Blocks", "none", ""].join("\n"));
  const bad = join(tmpdir(), `retro-bad-${Date.now()}.md`);
  writeFileSync(bad, "---\nphase: 1\nlessons:\n  - text: x\n    skill: planet-nope\n    scope: keep\n---\nbody\n");
  const rb = await run(["retro", "write", "e", "1", "--file", bad], ctx(home));
  assert.equal(rb.code, 1);
  assert.match(rb.stderr, /skill must be one of/);
  const statusBefore = readPhase(home, "e", 1).meta.status;
  const r = await run(["retro", "write", "e", "1", "--file", draft, "--json"], ctx(home));
  assert.equal(r.code, 0);
  const file = join(paths.retros(home, "e"), retroFileName(1, "a"));
  assert.ok(existsSync(file));
  const text = readFileSync(file, "utf8");
  assert.match(text, /^---\n/);
  assert.match(text, /written: "?2026-09-03T15:00:00.000Z"?/);
  assert.match(text, /prs:\n  - https:\/\/github.com\/o\/r\/pull\/7/);
  const retros = listRetros(home, "e");
  assert.equal(retros.length, 1);
  assert.equal(retros[0].meta.lessons.length, 3);
  assert.equal(retros[0].meta.lessons[2].skill, "planet-cli");
  assert.equal(retros[0].meta.lessons[0].scope, "keep");
  assert.deepEqual(listEvents(home, "e", 1).map((e) => e.kind), ["reviewed"]);
  assert.equal(readPhase(home, "e", 1).meta.status, statusBefore);
});

test("retro inputs lists earlier applied lessons, and a lesson can record which phase it repeats", async () => {
  const home = setup();
  newPhases(home, "e", [{ slug: "b", title: "B" }]);
  writeRetro(home, "e", 1, "---\nphase: 1\nlessons:\n  - text: grep comments when removing a call\n    skill: planet-phase-plan\n    scope: keep\n  - text: taste\n    skill: not-planet\n    scope: none\n---\nbody\n", NOW, null);
  const r = await run(["retro", "inputs", "e", "2", "--json"], ctx(home, { gh: fakeGh({}, {}, true) }));
  assert.equal(r.code, 0);
  assert.deepEqual((r.json as { prior_lessons: unknown }).prior_lessons, [{ phase: 1, scope: "keep", skill: "planet-phase-plan", text: "grep comments when removing a call" }]);
  const own = await run(["retro", "inputs", "e", "1", "--json"], ctx(home, { gh: fakeGh({}, {}, true) }));
  assert.deepEqual((own.json as { prior_lessons: unknown }).prior_lessons, [], "a phase's own lessons are not prior");
  const repeat = writeRetro(home, "e", 2, "---\nphase: 2\nlessons:\n  - text: grep comments when removing a call\n    skill: planet-phase-plan\n    scope: keep\n    repeat_of: 1\n---\nbody\n", NOW, null);
  assert.equal(repeat.meta.lessons[0].repeat_of, 1);
  assert.equal(listRetros(home, "e")[1].meta.lessons[0].repeat_of, 1, "repeat_of survives the round trip");
  assert.equal(listRetros(home, "e")[0].meta.lessons[0].repeat_of, undefined);
  assert.throws(() => writeRetro(home, "e", 2, "---\nphase: 2\nlessons:\n  - text: x\n    skill: planet-phase-plan\n    scope: keep\n    repeat_of: one\n---\nbody\n", NOW, null), /repeat_of must be a phase id/);
});

test("retro write falls back to the draft's frontmatter head_sha when --head is omitted", async () => {
  const home = setup();
  const draft = join(tmpdir(), `retro-headsha-${Date.now()}.md`);
  writeFileSync(draft, "---\nphase: 1\nhead_sha: fromdraft\nlessons: []\n---\nbody\n");

  const r1 = await run(["retro", "write", "e", "1", "--file", draft, "--json"], ctx(home));
  assert.equal(r1.code, 0);
  assert.equal((r1.json as { meta: { head_sha: string } }).meta.head_sha, "fromdraft");

  const r2 = await run(["retro", "write", "e", "1", "--file", draft, "--head", "cli1", "--json"], ctx(home));
  assert.equal(r2.code, 0);
  assert.equal((r2.json as { meta: { head_sha: string } }).meta.head_sha, "cli1");
});

test("retro inputs ignore old triage events and separate loop commits from review prompts", async () => {
  const home = setup();
  appendEvent(home, "e", { phase: 1, kind: "feedback-commit", text: "C1 I2", sha: "f1", session: SESSION }, NOW);
  appendEvent(home, "e", { phase: 1, kind: "triage", text: JSON.stringify([
    { id: "C1", proposed: "do", final: "do", edited: false, merged_into: null, defer_to: null },
    { id: "R1", proposed: "weigh", final: "do", edited: false, merged_into: null, defer_to: null },
  ]), session: SESSION }, NOW);
  const gh = fakeGh({}, {}, false, undefined, { [PR]: FEEDBACK });
  const r = await run(["retro", "inputs", "e", "1", "--json"], ctx(home, { gh }));
  const j = r.json as RetroInputs;
  assert.deepEqual(j.loop_commits, [{ sha: "f1", items: ["C1", "I2"] }]);
  assert.equal("triage" in j, false);
  assert.equal("triage_errors" in j, false);
  const text = await run(["retro", "inputs", "e", "1"], ctx(home, { gh }));
  assert.match(text.stdout, /loop commits 1$/m);
});

test("prompt kind is passed through and defaults to implementation for old lines", async () => {
  const home = setup();
  appendEvent(home, "e", { phase: 1, kind: "implemented", sha: "impl123", session: SESSION }, NOW);
  mkdirSync(paths.feedback(home, "e"), { recursive: true });
  appendFileSync(paths.prompts(home, "e"), `${JSON.stringify({ ts: LATER, session: SESSION, kind: "review", phase: 1, proposal: null, text: "triage" })}\n`);
  appendFileSync(paths.prompts(home, "e"), `${JSON.stringify({ ts: LATER, session: SESSION, phase: 1, proposal: null, text: "old" })}\n`);
  const gh = fakeGh({}, {}, false, undefined, { [PR]: FEEDBACK });
  const j = (await run(["retro", "inputs", "e", "1", "--json"], ctx(home, { gh }))).json as RetroInputs;
  assert.deepEqual(j.prompts.map((p) => p.kind), ["review", "implementation"]);
});

test("lessons may target planet-pr-feedback", () => {
  assert.equal(parseLessons([{ text: "t", skill: "planet-pr-feedback", apply: true }])[0].skill, "planet-pr-feedback");
});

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

test("retro write refuses a draft with only apply", async () => {
  const home = setup();
  const draft = join(tmpdir(), `retro-old-${Date.now()}.md`);
  writeFileSync(draft, "---\nphase: 1\nlessons:\n  - text: x\n    skill: planet-phase-plan\n    apply: true\n---\nbody\n");

  const r = await run(["retro", "write", "e", "1", "--file", draft], ctx(home));

  assert.equal(r.code, 1);
  assert.match(r.stderr, /scope must be one of keep, repo, none/);

  assert.deepEqual(listRetros(home, "e"), []);
});

test("correcting a scope keeps head_sha and the phase status", async () => {
  const home = setup();
  const draft = join(tmpdir(), `retro-fix-${Date.now()}.md`);
  writeFileSync(draft, "---\nphase: 1\nlessons:\n  - text: use the Field wrapper\n    scope: keep\n    skill: planet-phase-plan\n---\nbody\n");
  await run(["retro", "write", "e", "1", "--file", draft, "--head", "h1"], ctx(home));
  const phase = readPhase(home, "e", 1);
  phase.meta.status = "reviewed";
  writePhase(phase);

  const file = paths.retroFile(home, "e", 1, "a");
  writeFileSync(draft, readFileSync(file, "utf8").replace("scope: keep", "scope: repo"));
  const r = await run(["retro", "write", "e", "1", "--file", draft], ctx(home));

  assert.equal(r.code, 0);

  const [retro] = listRetros(home, "e");

  assert.equal(retro.meta.head_sha, "h1");
  assert.equal(retro.meta.lessons[0].scope, "repo");

  assert.equal(readPhase(home, "e", 1).meta.status, "reviewed");

  const lessons = readFileSync(file, "utf8").split("lessons:")[1].split("written:")[0];

  assert.doesNotMatch(lessons, /apply:|skill:|null/);
});

test("rewriting a retro from a draft without head_sha keeps the one already stored", async () => {
  const home = setup();
  const draft = join(tmpdir(), `retro-redraft-${Date.now()}.md`);
  writeFileSync(draft, "---\nphase: 1\nlessons: []\n---\nbody\n");

  await run(["retro", "write", "e", "1", "--file", draft, "--head", "h1"], ctx(home));
  await run(["retro", "write", "e", "1", "--file", draft], ctx(home));

  assert.equal(listRetros(home, "e")[0].meta.head_sha, "h1");

  await run(["retro", "write", "e", "1", "--file", draft, "--head", "h2"], ctx(home));

  assert.equal(listRetros(home, "e")[0].meta.head_sha, "h2");
});

test("retro inputs include applied lessons from retros written before scopes", async () => {
  const home = setup();
  newPhases(home, "e", [{ slug: "b", title: "B" }]);
  mkdirSync(paths.retros(home, "e"), { recursive: true });
  writeFileSync(paths.retroFile(home, "e", 1, "a"), "---\nphase: 1\nlessons:\n  - text: name the spec file\n    skill: planet-phase-plan\n    apply: true\n  - text: taste\n    skill: not-planet\n    apply: false\n---\nbody\n");

  const r = await run(["retro", "inputs", "e", "2", "--json"], ctx(home, { gh: fakeGh({}, {}, true) }));

  assert.deepEqual((r.json as RetroInputs).prior_lessons, [{ phase: 1, scope: null, skill: "planet-phase-plan", text: "name the spec file" }]);
});

test("retro inputs include lessons from later phases that were reviewed first", async () => {
  const home = setup();
  newPhases(home, "e", [{ slug: "b", title: "B" }, { slug: "c", title: "C" }]);
  const lesson = (phase: number, text: string) => `---\nphase: ${phase}\nlessons:\n  - text: ${text}\n    scope: repo\n---\nbody\n`;
  writeRetro(home, "e", 2, lesson(2, "own"), NOW, null);
  writeRetro(home, "e", 3, lesson(3, "from phase three"), NOW, null);

  const r = await run(["retro", "inputs", "e", "2", "--json"], ctx(home, { gh: fakeGh({}, {}, true) }));

  assert.deepEqual((r.json as RetroInputs).prior_lessons.map((l) => l.text), ["from phase three"]);
});

test("a rewrite keeps the written date unless the review gains a lesson", () => {
  const home = setup();
  const draft = (...lessons: string[]) => `---\nphase: 1\nlessons:\n${lessons.join("")}---\nbody\n`;
  const keep = (text: string) => `  - text: ${text}\n    scope: keep\n    skill: planet-phase-plan\n`;
  const none = (text: string) => `  - text: ${text}\n    scope: none\n`;
  const written = () => listRetros(home, "e")[0].meta.written;
  writeRetro(home, "e", 1, draft(keep("a"), keep("b"), none("c")), NOW, null);

  writeRetro(home, "e", 1, draft(keep("a"), none("b"), none("c")), LATER, null);

  assert.equal(written(), NOW);

  writeRetro(home, "e", 1, draft(keep("a"), none("b"), keep("c")), LATER, null);

  assert.equal(written(), LATER);
});
