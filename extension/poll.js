// How the Save button follows a queued job. Loaded before content.js (manifest "js" order) and
// shared through globalThis; a plain script so app/tests/extension-poll.test.mjs can load it in node.
(() => {
  const POLL_MS = 1500;
  // Slow downloads can run for minutes with no progress line from yt-dlp. The old 60 s cap left the
  // button frozen at "10%" after the file was already saved, so polling now runs until the job ends.
  const POLL_MAX_MS = 10 * 60 * 1000;

  // job: the job from the app's /status (or undefined when it is not in the recent list).
  // Returns { done, state } with state one of saved, failed, cancelled, timeout, missing, progress, organizing, queued.
  function nextStep(job, elapsedMs) {
    if (elapsedMs > POLL_MAX_MS) return { done: true, state: 'timeout' };
    if (!job) return { done: false, state: 'missing' };
    if (job.status === 'completed' || job.status === 'duplicate') return { done: true, state: 'saved' };
    if (job.status === 'failed') return { done: true, state: 'failed' };
    if (job.status === 'cancelled') return { done: true, state: 'cancelled' };
    if (job.status === 'downloading') return { done: false, state: 'progress' };
    if (job.status === 'organizing') return { done: false, state: 'organizing' };
    return { done: false, state: 'queued' };
  }

  globalThis.VaultClipPoll = { POLL_MS, POLL_MAX_MS, nextStep };
})();
