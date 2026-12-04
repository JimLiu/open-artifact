/**
 * Reaching a headless Chrome started with `--remote-debugging-port=0` and a `--user-data-dir` of its own, and ending it.
 * Node only. Used by every headless Chrome open-artifact starts: the `snapshot` camera (`./snapshot.ts`), a doc's PDF
 * export and Motion's stills.
 *
 * Chrome says where it serves DevTools twice: a `DevTools listening on ws://…` line on stderr, and a
 * `DevToolsActivePort` file in its profile. Both are read, because the process started is not always the browser. On
 * Windows, Chrome started by an elevated process (an app or a terminal run as administrator) starts itself again
 * without the elevation: the process started exits 0 at once and prints nothing, and the browser, a process nobody
 * here started, writes the file in the same profile. So a start that ends with 0 is waited past, and the browser is
 * ended over DevTools (`Browser.close`), the one way that reaches it whichever process it is.
 */
import type { ChildProcess } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

/** The file a Chrome started with `--remote-debugging-port` writes in its profile: the port, then the browser's path. */
export const DEVTOOLS_ACTIVE_PORT = 'DevToolsActivePort';

/**
 * How long a browser that started itself again has, after the process started exited with 0, to say where it serves
 * DevTools. Chrome's own relaunch takes well under a second; a cold start on a loaded computer can take many.
 */
export const RELAUNCH_MS = 15_000;

/** The browser's DevTools address from its profile's `DevToolsActivePort`, or `null` while there is none (or half of one). */
export function activePortEndpoint(profile: string): string | null {
  let text: string;
  try {
    text = readFileSync(join(profile, DEVTOOLS_ACTIVE_PORT), 'utf8');
  } catch {
    return null;
  }
  const [port, path] = text.split(/\r?\n/);
  if (!port || !/^\d+$/.test(port) || !path?.startsWith('/devtools/browser/')) return null;
  return `ws://127.0.0.1:${port}${path}`;
}

export interface DevToolsWait {
  /** The process started. */
  child: ChildProcess;
  /** Its `--user-data-dir`. */
  profile: string;
  /** What it has written to stderr so far ('' when its stderr is not kept). */
  stderr: () => string;
  /** Give up after this long, ms. */
  timeoutMs: number;
  /** After the child exits with 0, how long a browser it started again has to say where it is, ms. Default {@link RELAUNCH_MS}. */
  relaunchMs?: number;
  /** The browser's name in errors. Default `Chrome`. */
  name?: string;
}

/**
 * Resolves the DevTools address of the browser `child` started, as soon as its stderr or its profile names it. Rejects
 * when the child fails to start or exits with an error, when it exits with 0 and no browser serves its profile within
 * `relaunchMs`, or after `timeoutMs`; the error ends with the last of stderr.
 */
export function waitForDevTools(wait: DevToolsWait): Promise<string> {
  const { child, profile, stderr, timeoutMs, relaunchMs = RELAUNCH_MS, name = 'Chrome' } = wait;
  const started = Date.now();
  return new Promise<string>((resolve, reject) => {
    let exitedAt: number | null = null;
    let poll: ReturnType<typeof setInterval> | undefined;
    let settled = false;
    const settle = (then: () => void): void => {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      then();
    };
    child.once('error', (error) => settle(() => reject(error)));
    const check = (): void => {
      const said = stderr();
      // The address before the exit: a browser that started itself again exits the child before it is asked.
      const endpoint = /DevTools listening on (ws:\/\/\S+)/.exec(said)?.[1] ?? activePortEndpoint(profile);
      if (endpoint) return settle(() => resolve(endpoint));
      const last = said.trim().slice(-400);
      const failed = (message: string): void => settle(() => reject(new Error(last ? `${message}: ${last}` : `${message}.`)));
      if (child.signalCode !== null || (child.exitCode !== null && child.exitCode !== 0)) {
        return failed(`${name} exited (${child.exitCode ?? child.signalCode})`);
      }
      if (child.exitCode === 0) {
        exitedAt ??= Date.now();
        if (Date.now() - exitedAt > relaunchMs) return failed(`${name} exited (0), and no browser it started serves its profile`);
      }
      if (Date.now() - started > timeoutMs) failed(`${name} did not start in ${Math.round(timeoutMs / 1000)} s`);
    };
    poll = setInterval(check, 50);
  });
}

/**
 * Asks the browser serving DevTools at `endpoint` to end (`Browser.close`), and resolves once it has hung up, or after
 * `waitMs` (or at once when nothing listens there). Never rejects. Run this before stopping the child started: when the
 * browser started itself again, the child has exited already and stopping it reaches nothing.
 */
export function closeBrowserAt(endpoint: string, waitMs = 3000): Promise<void> {
  return new Promise<void>((resolve) => {
    let socket: WebSocket | undefined;
    const timer = setTimeout(() => done(), waitMs);
    const done = (): void => {
      clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        /* closed already */
      }
      resolve();
    };
    try {
      socket = new WebSocket(endpoint);
    } catch {
      return done();
    }
    socket.addEventListener('open', () => socket!.send(JSON.stringify({ id: 1, method: 'Browser.close' })), { once: true });
    socket.addEventListener('close', () => done(), { once: true });
    socket.addEventListener('error', () => done(), { once: true });
  });
}

/**
 * Removes a browser's temporary profile, tolerating the moment after it closed when its helpers still hold files there
 * (`EBUSY` and `EPERM` on Windows, `ENOTEMPTY` anywhere): retries, then tries once more a little later. Never throws:
 * a temporary folder left behind must not fail the work done.
 */
export function removeProfile(profile: string): void {
  const remove = (): boolean => {
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      return true;
    } catch {
      return false;
    }
  };
  if (!remove()) setTimeout(remove, 2000).unref();
}
