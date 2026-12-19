// Every yt-dlp process the app starts goes through here, so none outlives the app (VC-065).
// yt-dlp.exe is a PyInstaller one-file exe: the process we start unpacks itself and starts a second
// yt-dlp.exe that does the work. Ending only the first one (child.kill(), execFile's timeout) leaves
// the second running as an orphan that keeps reading (QA 1.2.2 F1: a channel link, 430 MB and growing,
// alive 8 minutes after the app quit). On Windows we therefore end the whole tree with taskkill /T
// while the first process is still alive (its children are found through it).
import { ChildProcess, execFile, execFileSync, spawn, SpawnOptions } from 'node:child_process';

export type KillTree = (pid: number) => void;
export type KillTreeSync = (pids: number[]) => void;

const taskkillArgs = (pids: number[]): string[] => ['/T', '/F', ...pids.flatMap((pid) => ['/PID', String(pid)])];

export const defaultKillTree: KillTree = (pid) => {
  if (process.platform === 'win32') {
    execFile('taskkill', taskkillArgs([pid]), { windowsHide: true }, () => {});
    return;
  }
  // Elsewhere the PyInstaller bootloader passes SIGTERM on to the program it started.
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // already gone
  }
};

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
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }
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
    const child = this.spawnFn(command, args, { windowsHide: true, ...options });
    this.live.add(child);
    const forget = () => this.live.delete(child);
    child.once('exit', forget);
    child.once('close', forget);
    child.once('error', forget);
    return child;
  }

  /** Ends a tracked process and everything it started (no-op when it has already exited). */
  kill(child: ChildProcess): void {
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
    this.killTree(child.pid);
  }

  /**
   * Runs to the end and collects stdout, like execFile, but a timeout ends the whole tree. Rejects
   * on a non-zero exit with stderr's tail as the message (the error classifier reads it).
   */
  run(
    command: string,
    args: string[],
    { timeoutMs, maxBuffer = 10 * 1024 * 1024, env }: { timeoutMs: number; maxBuffer?: number; env?: NodeJS.ProcessEnv }
  ): Promise<RunResult> {
    return new Promise((resolve, reject) => {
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
      const timer = setTimeout(() => {
        failure = new Error(`yt-dlp timed out after ${Math.round(timeoutMs / 1000)} s`);
        this.kill(child);
      }, timeoutMs);
      child.stdout?.on('data', (chunk: Buffer) => {
        outBytes += chunk.length;
        if (outBytes > maxBuffer) {
          if (!failure) failure = new Error('yt-dlp output too large');
          this.kill(child);
          return;
        }
        out.push(chunk);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        errTail = (errTail + chunk.toString('utf-8')).slice(-2000);
      });
      child.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.once('close', (code) => {
        clearTimeout(timer);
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
  }

  /**
   * At quit: refuses new processes from now on and ends every tracked tree, synchronously, so it is
   * done before Electron exits (a promise would not get the chance to run).
   */
  stopAll(): void {
    this.stopping = true;
    const pids: number[] = [];
    for (const child of this.live) {
      if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) pids.push(child.pid);
    }
    this.killTreeSync(pids);
  }
}
