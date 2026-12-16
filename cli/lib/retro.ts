import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listEvents } from "./events.ts";
import { parseFrontmatter, serializeFrontmatter } from "./frontmatter.ts";
import { readPhase } from "./phase.ts";
import { paths } from "./store.ts";

export const RETRO_SKILLS = ["planet-intake", "planet-scoping", "planet-phasing", "planet-phase-plan", "planet-implement", "planet-pr-feedback", "planet-proposal", "planet-retro", "planet-go", "planet-cli", "not-planet"] as const;
export type RetroSkill = (typeof RETRO_SKILLS)[number];

/** The skills a new lesson can name; `not-planet` is only in retros written before scopes. */
const KEEP_SKILLS = RETRO_SKILLS.filter((s) => s !== "not-planet");

export const LESSON_SCOPES = ["keep", "repo", "none"] as const;
export type LessonScope = (typeof LESSON_SCOPES)[number];

export interface RetroLesson {
  text: string;
  /** Null only in retros written before scopes; those have `apply` instead. */
  scope: LessonScope | null;
  skill: RetroSkill | null;
  apply: boolean | null;
  /** The other phase of this epic whose lesson this one repeats; a repeat is evidence the skill text did not bind. */
  repeat_of?: number;
}

export interface RetroMeta {
  phase: number;
  prs: string[];
  implemented_sha: string | null;
  head_sha: string | null;
  lessons: RetroLesson[];
  written: string;
}

export interface Retro {
  meta: RetroMeta;
  body: string;
  path: string;
}

export function retroFileName(id: number, slug: string): string {
  return `${String(id).padStart(2, "0")}-${slug}.md`;
}

function asRecord(v: unknown, what: string): Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error(`${what} must be a mapping`);
  return v as Record<string, unknown>;
}

function parseSkill(v: unknown, allowed: readonly RetroSkill[], at: string): RetroSkill {
  const skill = allowed.find((s) => s === v);
  if (!skill) throw new Error(`${at}.skill must be one of ${allowed.join(", ")}`);

  return skill;
}

function parseRepeatOf(v: unknown, at: string): Pick<RetroLesson, "repeat_of"> {
  if (v === undefined || v === null) return {};
  if (!Number.isInteger(v) || Number(v) < 1) throw new Error(`${at}.repeat_of must be a phase id`);

  return { repeat_of: Number(v) };
}

/** Parses a retro's lessons. Retros written before scopes have `apply` instead, which only a read accepts. */
export function parseLessons(v: unknown, opts: { requireScope?: boolean } = {}): RetroLesson[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new Error("lessons must be a list");

  return v.map((item, i) => {
    const at = `lessons[${i}]`;
    const o = asRecord(item, at);
    const text = o.text;
    if (typeof text !== "string" || text.trim() === "") throw new Error(`${at}.text must be a non-empty string`);

    const repeat = parseRepeatOf(o.repeat_of, at);
    const hasScope = o.scope !== undefined && o.scope !== null;

    if (!hasScope && !opts.requireScope) {
      const skill = parseSkill(o.skill, RETRO_SKILLS, at);
      if (typeof o.apply !== "boolean") throw new Error(`${at}.apply must be true or false`);

      return { text, scope: null, skill, apply: o.apply, ...repeat };
    }

    const scope = LESSON_SCOPES.find((s) => s === o.scope);
    if (!scope) throw new Error(`${at}.scope must be one of ${LESSON_SCOPES.join(", ")}`);
    if (scope !== "keep") return { text, scope, skill: null, apply: null, ...repeat };

    return { text, scope, skill: parseSkill(o.skill, KEEP_SKILLS, at), apply: null, ...repeat };
  });
}

/** Whether later phases of the same epic should see this lesson. */
export function reachesPhases(lesson: RetroLesson): boolean {
  return lesson.scope === "repo" || reachesReview(lesson);
}

/** Whether the feedback review should see this lesson. */
export function reachesReview(lesson: RetroLesson): boolean {
  if (lesson.scope === null) return lesson.apply === true;

  return lesson.scope === "keep";
}

function withoutNulls(lesson: RetroLesson): Record<string, unknown> {
  return Object.fromEntries(Object.entries(lesson).filter(([, value]) => value !== null));
}

/** Whether a rewrite gives the feedback review a lesson it hasn't seen. If not, the retro keeps its date, so old lessons don't look new. */
function reviewGainsLesson(stored: RetroLesson[], drafted: RetroLesson[]): boolean {
  const seen = new Set(stored.filter(reachesReview).map((l) => l.text));

  return drafted.some((l) => reachesReview(l) && !seen.has(l.text));
}

/** Writes a retro from a drafted file: the draft's frontmatter must carry `phase` matching `id` and valid `lessons`; everything else is filled from the store. */
export function writeRetro(home: string, epic: string, id: number, draft: string, now: string, headSha: string | null): Retro {
  const phase = readPhase(home, epic, id);
  const { data, body } = parseFrontmatter(draft);
  const o = asRecord(data, "retro frontmatter");
  if (Number(o.phase) !== id) throw new Error(`retro frontmatter phase must be ${id}`);
  const lessons = parseLessons(o.lessons, { requireScope: true });
  const stored = listRetros(home, epic).find((r) => r.meta.phase === id);
  const draftHead = typeof o.head_sha === "string" ? o.head_sha : null;
  const implemented = listEvents(home, epic, id).filter((e) => e.kind === "implemented" && e.sha);
  const meta: RetroMeta = {
    phase: id,
    prs: phase.meta.prs.map((p) => p.url),
    implemented_sha: implemented.length ? implemented[implemented.length - 1].sha : null,
    head_sha: headSha ?? draftHead ?? stored?.meta.head_sha ?? null,
    lessons,
    written: stored && !reviewGainsLesson(stored.meta.lessons, lessons) ? stored.meta.written : now,
  };
  mkdirSync(paths.retros(home, epic), { recursive: true });
  const path = paths.retroFile(home, epic, id, phase.meta.slug);
  const normalizedBody = body.endsWith("\n") ? body : `${body}\n`;
  writeFileSync(path, serializeFrontmatter({ ...meta, lessons: lessons.map(withoutNulls) }, normalizedBody));
  return { meta, body: normalizedBody, path };
}

export function listRetros(home: string, epic: string): Retro[] {
  const dir = paths.retros(home, epic);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^\d{2,}-[a-z0-9-]+\.md$/.test(f))
    .map((f) => {
      const path = join(dir, f);
      const { data, body } = parseFrontmatter(readFileSync(path, "utf8"));
      const o = asRecord(data, path);
      const meta: RetroMeta = {
        phase: Number(o.phase),
        prs: Array.isArray(o.prs) ? o.prs.map(String) : [],
        implemented_sha: typeof o.implemented_sha === "string" ? o.implemented_sha : null,
        head_sha: typeof o.head_sha === "string" ? o.head_sha : null,
        lessons: parseLessons(o.lessons),
        written: String(o.written ?? ""),
      };
      return { meta, body, path };
    })
    .sort((a, b) => a.meta.phase - b.meta.phase);
}
