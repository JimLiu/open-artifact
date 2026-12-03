/**
 * New sessions of an app that has no adapter to ask: the daemon runs the app's own command line, as its profile's
 * `start` says ({@link HarnessStart}), because the person picked the app for an artifact no session owns
 * (`artifacts.start` with a `profile:<harness>` id).
 *
 * Like a nudge, the command is read only from a profile file on disk that ships with the daemon or is the person's
 * own (`startOf` in `harness-profiles.ts`), never from what an adapter reports, and runs without a shell. The message
 * is one argument by itself; the model is one of the ids the profile lists. The shipped one:
 *
 * - `antigravity`: `agentapi new-conversation [--model=<tier>] [--title=<title>] -- <text>`, the Antigravity app's own
 *   command line, pointed at the running app by its hub file. It prints the new conversation's id, whose hooks
 *   register it with the daemon as any other conversation's do.
 */

import { execFile } from 'node:child_process';
import { PROFILE_STARTER_PREFIX, PROFILE_START_TIMEOUT_MS, type HarnessStart, type SessionModelsResult, type SessionStarterInfo } from '@open-artifact/protocol';
import { harnessProfile, profiledHarnesses, startOf } from './harness-profiles.ts';
import { appHome, commandEnv, nudgeProgram } from './nudge.ts';

/** Runs a command; resolves with what it printed, or its error. */
export type StartRun = (command: string, args: string[], env: NodeJS.ProcessEnv) => Promise<{ stdout: string } | { error: Error }>;

/** Options of the functions here. */
export interface StarterOptions {
  /** The home folder `~/` stands for (default: `appHome`). */
  home?: string;
  /** Whether a process is alive (default: `process.kill(pid, 0)`). */
  alive?: (pid: number) => boolean;
  run?: StartRun;
  log?: (line: string) => void;
  /** The start of a harness (default: its profile's, {@link startOf}). */
  startOf?: (harness: string) => HarnessStart | null;
  /** The harnesses to look at (default: those with a profile file, {@link profiledHarnesses}). */
  harnesses?: () => string[];
  /** A harness's display name (default: its profile's title). */
  titleOf?: (harness: string) => string;
}

const defaultRun: StartRun = (command, args, env) =>
  new Promise((done) => {
    execFile(command, args, { env, timeout: PROFILE_START_TIMEOUT_MS, windowsHide: true, shell: false, maxBuffer: 1024 * 1024 }, (error, stdout) =>
      done(error ? { error } : { stdout: String(stdout) }),
    );
  });

/** The harness a `profile:<harness>` id names, or `null` for any other id. */
export function profileStarterHarness(id: string): string | null {
  return id.startsWith(PROFILE_STARTER_PREFIX) && id.length > PROFILE_STARTER_PREFIX.length ? id.slice(PROFILE_STARTER_PREFIX.length) : null;
}

/** What a start needs to run now: its program and environment, or why it cannot (`missing`). */
function ready(start: HarnessStart, options: StarterOptions): { command: string; args: string[]; env: NodeJS.ProcessEnv } | { missing: string } {
  const home = options.home ?? appHome();
  const made = commandEnv(start, home, options.alive);
  if ('missing' in made) return made;
  const program = nudgeProgram(start.command, home, { log: options.log });
  return program ? { ...program, env: made.env } : { missing: 'no command' };
}

/**
 * The apps the daemon can start a session of now: a harness whose profile has a `start`, whose program is found and
 * (with an `envFile`) whose app runs. `skip`: harnesses not to list (one with an adapter that starts sessions itself).
 */
export function profileStarters(skip: ReadonlySet<string> = new Set(), options: StarterOptions = {}): SessionStarterInfo[] {
  const starters: SessionStarterInfo[] = [];
  for (const harness of (options.harnesses ?? profiledHarnesses)()) {
    if (skip.has(harness)) continue;
    const start = (options.startOf ?? startOf)(harness);
    if (!start || 'missing' in ready(start, options)) continue;
    const title = options.titleOf?.(harness) ?? harnessProfile(harness).title ?? harness;
    starters.push({ id: `${PROFILE_STARTER_PREFIX}${harness}`, harness, title, models: !!start.models?.length });
  }
  return starters;
}

/** The models the person can pick for a new session of a harness started by its profile: the ones it lists. */
export function profileSessionModels(harness: string, options: StarterOptions = {}): SessionModelsResult {
  const start = (options.startOf ?? startOf)(harness);
  return { models: (start?.models ?? []).map((model) => ({ id: model.id, label: model.label })) };
}

/** Text a command line takes as a value: one line, no control characters, at most `max` characters. */
const plain = (text: string, max: number): string => text.replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, max);

/**
 * The arguments of a start, filled in: `${text}` as its own argument, the groups that name `${model}` or `${title}`
 * only when there is one. A group is also left out when a value would begin one of its arguments with `-`, where a
 * command could take it for an option.
 */
export function startArgs(start: HarnessStart, values: { text: string; model?: string; title?: string }): string[] {
  const filled: Record<string, string | undefined> = { text: values.text, model: values.model || undefined, title: values.title ? plain(values.title, 200) || undefined : undefined };
  const out: string[] = [];
  for (const arg of start.args) {
    const parts = Array.isArray(arg) ? arg : [arg];
    let missing = false;
    const made = parts.map((part) => {
      const value = part.replace(/\$\{([A-Za-z]+)\}/g, (_, name: string) => {
        if (filled[name] === undefined) missing = true;
        return filled[name] ?? '';
      });
      // A value at the start of an argument of a group must not read as an option.
      if (Array.isArray(arg) && part.startsWith('${') && value.startsWith('-')) missing = true;
      return value;
    });
    if (Array.isArray(arg) && missing) continue;
    out.push(...made);
  }
  return out;
}

/** The session id at `path` (field names joined by `.`) in the JSON a start printed, or `null`. */
export function startedSession(stdout: string, path: string | undefined): string | null {
  if (!path) return null;
  let at: unknown;
  try {
    at = JSON.parse(stdout);
  } catch {
    return null;
  }
  for (const field of path.split('.')) {
    if (!at || typeof at !== 'object' || Array.isArray(at) || !Object.hasOwn(at, field)) return null;
    at = (at as Record<string, unknown>)[field];
  }
  return typeof at === 'string' && /^[^\s\x00-\x1f\x7f-][^\x00-\x1f\x7f]{0,255}$/.test(at) ? at : null;
}

/** What {@link startProfileSession} resolves with. */
export type ProfileStartResult = { started: true; session: string | null } | { started: false; reason: 'unavailable' | 'invalid_model' | 'failed'; message: string };

/**
 * Starts a session of `harness` with `text` as its first message, on `model` when it is one the profile lists.
 * `unavailable`: the profile has no `start`, the program is not there, or the app is not running.
 */
export async function startProfileSession(harness: string, request: { text: string; model?: string; title?: string }, options: StarterOptions = {}): Promise<ProfileStartResult> {
  const log = options.log ?? (() => undefined);
  const start = (options.startOf ?? startOf)(harness);
  if (!start) return { started: false, reason: 'unavailable', message: 'its profile has no start command' };
  if (request.model && !start.models?.some((model) => model.id === request.model)) {
    return { started: false, reason: 'invalid_model', message: `${request.model} is not a model its profile lists` };
  }
  const program = ready(start, options);
  if ('missing' in program) {
    log(`start ${harness}: ${program.missing}`);
    return { started: false, reason: 'unavailable', message: program.missing };
  }
  const ran = await (options.run ?? defaultRun)(program.command, [...program.args, ...startArgs(start, request)], program.env);
  if ('error' in ran) {
    log(`start ${harness}: failed: ${ran.error.message}`);
    return { started: false, reason: 'failed', message: ran.error.message.split('\n')[0]!.slice(0, 300) };
  }
  const session = startedSession(ran.stdout, start.session);
  log(`start ${harness}: started${session ? ` ${session}` : ' (the command named no session)'}`);
  return { started: true, session };
}
