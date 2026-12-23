// Every yt-dlp process the app starts goes through here, so none outlives the app (VC-065).
// yt-dlp.exe is a PyInstaller one-file exe: the process we start unpacks itself and starts a second
// yt-dlp.exe that does the work. Ending only the first one (child.kill(), execFile's timeout) leaves
// the second running as an orphan that keeps reading (QA 1.2.2 F1: a channel link, 430 MB and growing,
// alive 8 minutes after the app quit). On Windows we therefore end the whole tree with taskkill /T
// while the first process is still alive (its children are found through it).
import { ChildProcess, execFile, execFileSync, spawn, SpawnOptions } from 'node:child_process';

// Elsewhere every process is started as the head of a group of its own (see spawn), so one signal reaches
// yt-dlp's second process and the ffmpeg it runs as well.
function signalGroup(pid: number, signal: NodeJS.Signals): boolean {
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, signal);
      return true;
    } catch {
      // no such group: try the process itself
    }
  }
  return false;
}

// Ends a tree and calls back with false when that failed (taskkill missing, refused or hung).
export type KillTree = (pid: number, done: (ok: boolean) => void) => void;
export type KillTreeSync = (pids: number[]) => void;

const taskkillArgs = (pids: number[]): string[] => ['/T', '/F', ...pids.flatMap((pid) => ['/PID', String(pid)])];

export const defaultKillTree: KillTree = (pid, done) => {
  if (process.platform === 'win32') {
    execFile('taskkill', taskkillArgs([pid]), { windowsHide: true, timeout: 10000 }, (err) => done(!err));
    return;
  }
  done(signalGroup(pid, 'SIGTERM'));
};

// How long run() waits for the process to close after a timeout kill before it gives up waiting
// (the process stays tracked, so the quit still ends it).
const CLOSE_AFTER_KILL_MS = 15000;

export const defaultKillTreeSync: KillTreeSync = (pids) => {
  if (pids.length === 0) return;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', taskkillArgs(pids), { windowsHide: true, stdio: 'ignore', timeout: 10000 });
    } catch {
      // some were already gone (taskkill exits non-zero then); the others were still ended
    }
    return;
  }
  for (const pid of pids) signalGroup(pid, 'SIGKILL');
};

export class AppQuittingError extends Error {
  constructor() {
    super('VaultClip is quitting; yt-dlp was not started.');
    this.name = 'AppQuittingError';
  }
}

export interface RunResult {
  stdout: string;
}

export class YtDlpProcesses {
  private readonly live = new Set<ChildProcess>();
  private readonly killing = new WeakSet<ChildProcess>();
  private stopping = false;

  constructor(
    private readonly killTree: KillTree = defaultKillTree,
    private readonly killTreeSync: KillTreeSync = defaultKillTreeSync,
    private readonly spawnFn: typeof spawn = spawn
  ) {}

  get isStopping(): boolean {
    return this.stopping;
  }

  get count(): number {
    return this.live.size;
  }

  /** Starts a tracked process. Throws AppQuittingError once stopAll has run. */
  spawn(command: string, args: string[], options: SpawnOptions): ChildProcess {
    if (this.stopping) throw new AppQuittingError();
    const child = this.spawnFn(command, args, { windowsHide: true, detached: process.platform !== 'win32', ...options });
    this.live.add(child);
    const forget = () => this.live.delete(child);
    child.once('exit', forget);
    child.once('close', forget);
    // 'error' also comes when a kill signal could not be sent; only a process that never started
    // (no pid) is gone for sure.
    child.once('error', () => {
      if (child.pid === undefined) forget();
    });
    return child;
  }

  /**
   * Ends a tracked process and everything it started. Once per process (a flood of output past the
   * buffer limit must not start a taskkill per chunk); no-op when it has already exited. If the tree
   * kill fails, the first process is killed directly so at least the run ends.
   */
  kill(child: ChildProcess): void {
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
    if (this.killing.has(child)) return;
    this.killing.add(child);
    this.killTree(child.pid, (ok) => {
      if (ok || child.exitCode !== null || child.signalCode !== null) return;
      try {
        child.kill('SIGKILL');
      } catch {
        // already gone
      }
    });
  }

  /**
   * Runs to the end and collects stdout, like execFile, but a timeout ends the whole tree. Rejects
   * on a non-zero exit with stderr's tail as the message (the error classifier reads it).
   */
  run(
    command: string,
    args: string[],
    {
      timeoutMs,
      maxBuffer = 10 * 1024 * 1024,
      env,
      signal
    }: { timeoutMs: number; maxBuffer?: number; env?: NodeJS.ProcessEnv; signal?: AbortSignal }
  ): Promise<RunResult> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('Cancelled'));
        return;
      }
      let child: ChildProcess;
      try {
        child = this.spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (err) {
        reject(err);
        return;
      }
      const out: Buffer[] = [];
      let outBytes = 0;
      let errTail = '';
      let failure: Error | null = null;
      let settled = false;
      let giveUp: ReturnType<typeof setTimeout> | null = null;
      const settle = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (giveUp) clearTimeout(giveUp);
        signal?.removeEventListener('abort', onAbort);
        fn();
      };
      // Ends the run with `err`: kill the tree, and if it still has not closed after a while, reject anyway.
      const abort = (err: Error) => {
        if (failure || settled) return;
        failure = err;
        giveUp = setTimeout(() => settle(() => reject(err)), CLOSE_AFTER_KILL_MS);
        giveUp.unref?.();
        this.kill(child);
      };
      const onAbort = () => abort(new Error('Cancelled'));
      signal?.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => abort(new Error(`yt-dlp timed out after ${Math.round(timeoutMs / 1000)} s`)), timeoutMs);
      child.stdout?.on('data', (chunk: Buffer) => {
        if (failure) return;
        outBytes += chunk.length;
        if (outBytes > maxBuffer) {
          abort(new Error('yt-dlp output too large'));
          return;
        }
        out.push(chunk);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        errTail = (errTail + chunk.toString('utf-8')).slice(-2000);
      });
      child.once('error', (err) => settle(() => reject(err)));
      child.once('close', (code) => {
        settle(() => {
          if (failure) {
            reject(failure);
          } else if (this.stopping && code !== 0) {
            reject(new AppQuittingError());
          } else if (code !== 0) {
            reject(new Error(errTail.trim() || `yt-dlp exited with code ${code}`));
          } else {
            resolve({ stdout: Buffer.concat(out).toString('utf-8') });
          }
        });
      });
    });
  }

  /**
   * At quit: refuses new processes from now on and ends every tracked tree, synchronously, so it is
   * done before Electron exits (a promise would not get the chance to run).
   */
  stopAll(): void {
    this.stopping = true;
    const running = [...this.live].filter((c) => c.pid !== undefined && c.exitCode === null && c.signalCode === null);
    this.killTreeSync(running.map((c) => c.pid as number));
    // If the tree kill failed for one, at least its first process goes (its child may then survive,
    // but this is the last thing the app can do before it exits).
    for (const child of running) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      try {
        child.kill('SIGKILL');
      } catch {
        // already gone
      }
    }
  }
}
