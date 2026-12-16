import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Command, CommandResult, Ctx } from "../lib/context.ts";
import { need, needInt, optList, optString, parse } from "../lib/args.ts";
import type { PrFeedback } from "../lib/gh.ts";
import { readPhase } from "../lib/phase.ts";
import { openKeys } from "../lib/signals.ts";
import { savePrStates } from "../lib/sync.ts";
import type { PrRef } from "../schema/types.ts";
import { phaseCheckout, prSignalsFor } from "./pr.ts";
import { paths } from "../lib/store.ts";
import { readPidLine, type PidLine } from "../lib/watch-pid.ts";

const MAX_BACKOFF_SECONDS = 900;

type Event = "feedback" | "merged" | "closed" | "stopped";

function intOption(value: string | undefined, name: string, fallback: number, min: number): number {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new Error(`--${name} must be an integer of at least ${min}`);
  return n;
}

function finish(epic: string, id: number, event: Event, lines: string[]) {
  const text = [...lines, `invoke planet:planet-pr-feedback epic: ${epic} phase: ${id} event: ${event}`].join("\n");
  return { json: { epic, phase: id, event, lines }, text };
}

function errorMessage(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).split("\n")[0];
}

function storeStop(epic: string, id: number, err: unknown) {
  return finish(epic, id, "stopped", [`phase ${id}: store error (${errorMessage(err)})`]);
}

function runningWatcher(file: string, ctx: Ctx): PidLine | null {
  const line = readPidLine(file);
  if (!line || line.pid === ctx.pid) return null;
  return ctx.isAlive(line.pid) ? line : null;
}

function release(file: string, ctx: Ctx): void {
  if (readPidLine(file)?.pid === ctx.pid) rmSync(file);
}

/** An exit that wakes the session without naming the skill, so it does nothing there. */
function quiet(epic: string, id: number, text: string, extra: Record<string, unknown> = {}): CommandResult {
  return { json: { epic, phase: id, event: null, ...extra }, text };
}

function ownedRefs(prs: PrRef[], session: string | null): PrRef[] {
  return session ? prs.filter((pr) => pr.session === session) : prs;
}

export const watchCommand: Command = async (args, ctx) => {
  const { positionals, values } = parse(args, { interval: { type: "string" }, "max-polls": { type: "string" }, skip: { type: "string", multiple: true } });
  const epic = need(positionals, 0, "epic slug");
  const id = needInt(positionals, 1, "phase id");
  const interval = intOption(optString(values, "interval"), "interval", 60, 1);
  const maxPolls = intOption(optString(values, "max-polls"), "max-polls", 0, 0);
  const skip = new Set(optList(values, "skip"));
  const session = ctx.env.CLAUDE_CODE_SESSION_ID ?? null;
  let refs: PrRef[];
  let checkout: string | null;
  try {
    const { meta } = readPhase(ctx.home, epic, id);
    if (!meta.prs.length) return finish(epic, id, "stopped", [`phase ${id}: no linked pr`]);
    refs = ownedRefs(meta.prs, session);
    checkout = phaseCheckout(ctx, epic, meta);
  } catch (err) {
    return storeStop(epic, id, err);
  }
  if (!refs.length) return quiet(epic, id, `phase ${id}: no PR owned by this session`);
  const pidFile = paths.watchPid(ctx.home, epic, id, session);
  const running = runningWatcher(pidFile, ctx);
  if (running !== null && (!session || running.session === session)) return quiet(epic, id, `phase ${id}: watcher already running (pid ${running.pid})`, { running: running.pid });
  mkdirSync(dirname(pidFile), { recursive: true });
  writeFileSync(pidFile, session ? `${ctx.pid} ${session}\n` : `${ctx.pid}\n`);
  try {
    return await poll(epic, id, session, skip, checkout, interval, maxPolls, ctx);
  } finally {
    release(pidFile, ctx);
  }
};

/** Every watched PR's feedback, or null when gh fails. */
async function fetchAll(refs: PrRef[], ctx: Ctx): Promise<[PrRef, PrFeedback][] | null> {
  try {
    const fetched: [PrRef, PrFeedback][] = [];
    for (const ref of refs) fetched.push([ref, await ctx.gh.prFeedback(ref.url)]);
    return fetched;
  } catch {
    return null;
  }
}

async function poll(epic: string, id: number, session: string | null, skip: Set<string>, checkout: string | null, interval: number, maxPolls: number, ctx: Ctx): Promise<CommandResult> {
  let failures = 0;
  let previous: string | null = null;

  /** The result that ends the watch for one successful fetch, or null to keep polling. */
  const decide = (fetched: [PrRef, PrFeedback][]): CommandResult | null => {
    const open = fetched.filter(([, f]) => f.state === "open");
    if (!open.length) {
      // The prompt hook restarts the watcher for any PR the store still has as open.
      try {
        savePrStates(ctx.home, epic, id, fetched.map(([ref, f]) => ({ url: ref.url, state: f.state, merged_at: f.merged_at })), ctx.now());
      } catch (err) {
        return storeStop(epic, id, err);
      }

      const event = fetched.some(([, f]) => f.state === "merged") ? "merged" : "closed";
      return finish(epic, id, event, [`phase ${id}: ${event}`]);
    }
    let perPr: { url: string; keys: string[] }[];
    try {
      perPr = open.map(([ref, f]) => ({ url: ref.url, keys: openKeys(prSignalsFor(ctx, epic, id, checkout, ref, f)).filter((key) => !skip.has(key)) }));
    } catch (err) {
      return finish(epic, id, "stopped", [`phase ${id}: signal error (${errorMessage(err)})`]);
    }
    const current = perPr.flatMap((p) => p.keys).sort().join("\n");
    if (current && current === previous) {
      const lines = perPr.filter((p) => p.keys.length).map((p) => `phase ${id}: ${p.keys.length} open signals on ${p.url}`);
      return finish(epic, id, "feedback", lines);
    }
    previous = current;
    return null;
  };

  for (let poll = 1; ; poll++) {
    let refs: PrRef[];
    try {
      refs = ownedRefs(readPhase(ctx.home, epic, id).meta.prs, session);
    } catch (err) {
      return storeStop(epic, id, err);
    }
    if (!refs.length) return quiet(epic, id, `phase ${id}: no PR owned by this session`);
    const fetched = await fetchAll(refs, ctx);
    failures = fetched ? 0 : failures + 1;
    if (!fetched) previous = null;
    const result = fetched && decide(fetched);
    if (result) return result;
    if (maxPolls && poll >= maxPolls) return finish(epic, id, "stopped", [`phase ${id}: max polls reached`]);
    await ctx.sleep((failures ? Math.min(interval * 2 ** (failures - 1), MAX_BACKOFF_SECONDS) : interval) * 1000);
  }
}
