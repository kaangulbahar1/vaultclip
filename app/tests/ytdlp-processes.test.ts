// VC-065: every yt-dlp process is tracked; a timeout and the app's quit end the whole tree.
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { spawn } from 'node:child_process';
import { AppQuittingError, YtDlpProcesses } from '../electron/ytdlpProcesses';

type FakeChild = EventEmitter & {
  pid: number;
  exitCode: number | null;
  signalCode: string | null;
  stdout: EventEmitter;
  stderr: EventEmitter;
  finish: (code: number, out?: string, err?: string) => void;
};

function makeSpawn() {
  const children: FakeChild[] = [];
  let nextPid = 1000;
  const fn = vi.fn(() => {
    const child = new EventEmitter() as FakeChild;
    child.pid = nextPid++;
    child.exitCode = null;
    child.signalCode = null;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.finish = (code, out, err) => {
      if (out) child.stdout.emit('data', Buffer.from(out));
      if (err) child.stderr.emit('data', Buffer.from(err));
      child.exitCode = code;
      child.emit('exit', code);
      child.emit('close', code);
    };
    children.push(child);
    return child;
  });
  return { fn: fn as unknown as typeof spawn, children };
}

describe('YtDlpProcesses (VC-065)', () => {
  it('stopAll ends every running tree at once and refuses new processes', () => {
    const { fn, children } = makeSpawn();
    const killSync = vi.fn();
    const procs = new YtDlpProcesses(vi.fn(), killSync, fn);
    procs.spawn('yt-dlp.exe', ['-U'], {});
    procs.spawn('yt-dlp.exe', ['--dump-single-json'], {});
    procs.spawn('yt-dlp.exe', ['--version'], {});
    children[2].finish(0);
    expect(procs.count).toBe(2);

    procs.stopAll();
    expect(killSync).toHaveBeenCalledTimes(1);
    expect(killSync).toHaveBeenCalledWith([1000, 1001]);
    expect(procs.isStopping).toBe(true);
    expect(() => procs.spawn('yt-dlp.exe', [], {})).toThrow(AppQuittingError);
  });

  it('run collects stdout and rejects with stderr on a failure', async () => {
    const { fn, children } = makeSpawn();
    const procs = new YtDlpProcesses(vi.fn(), vi.fn(), fn);
    const ok = procs.run('yt-dlp.exe', ['--version'], { timeoutMs: 1000 });
    children[0].finish(0, '2026.12.12\n');
    await expect(ok).resolves.toEqual({ stdout: '2026.12.12\n' });

    const bad = procs.run('yt-dlp.exe', ['x'], { timeoutMs: 1000 });
    children[1].finish(1, '', 'ERROR: No video could be found');
    await expect(bad).rejects.toThrow('No video could be found');
    expect(procs.count).toBe(0);
  });

  it('a timeout ends the whole tree, not only the first process', async () => {
    vi.useFakeTimers();
    try {
      const { fn, children } = makeSpawn();
      const killTree = vi.fn((pid: number) => {
        const child = children.find((c) => c.pid === pid);
        child?.finish(1);
      });
      const procs = new YtDlpProcesses(killTree, vi.fn(), fn);
      const running = procs.run('yt-dlp.exe', ['--dump-single-json'], { timeoutMs: 30000 });
      const settled = expect(running).rejects.toThrow(/timed out/);
      await vi.advanceTimersByTimeAsync(30000);
      await settled;
      expect(killTree).toHaveBeenCalledWith(1000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a run ended by the quit rejects as AppQuittingError (callers must not retry)', async () => {
    const { fn, children } = makeSpawn();
    const procs = new YtDlpProcesses(vi.fn(), vi.fn(), fn);
    const running = procs.run('yt-dlp.exe', ['--dump-single-json'], { timeoutMs: 30000 });
    procs.stopAll();
    children[0].finish(1);
    await expect(running).rejects.toBeInstanceOf(AppQuittingError);
  });

  it('kill does nothing for a process that already exited', () => {
    const { fn, children } = makeSpawn();
    const killTree = vi.fn();
    const procs = new YtDlpProcesses(killTree, vi.fn(), fn);
    const child = procs.spawn('yt-dlp.exe', [], {});
    children[0].finish(0);
    procs.kill(child);
    expect(killTree).not.toHaveBeenCalled();
  });
});
