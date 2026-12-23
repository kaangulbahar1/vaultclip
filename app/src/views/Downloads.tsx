import { ArrowDownToLine, LogIn, RotateCcw, X } from 'lucide-react';
import { canRetryJob, errorText, isJobErrorCode } from '../../shared/errors';
import type { BrowseSite, DownloadJob, Platform } from '../../shared/types';
import { bytes, clock, isActive, PLATFORM_NAMES, shortUrl } from '../lib/format';
import { api, useVault } from '../state';
import { Button, IconButton } from '../ui/controls';

const SITE_OF: Partial<Record<Platform, BrowseSite>> = { twitter: 'x', instagram: 'instagram', tiktok: 'tiktok' };

export function DownloadsView() {
  const { t, jobs } = useVault();
  const running = jobs.filter(isActive);
  const finished = jobs.filter((j) => !isActive(j));

  return (
    <section className="page downloads" aria-label={t.downloads}>
      <div className="view-head">
        <h1>{t.downloads}</h1>
        {finished.length > 0 && (
          <div className="view-tools">
            <Button kind="quiet" data-testid="clear-finished" onClick={() => void api.clearFinishedJobs()}>
              {t.clearFinished}
            </Button>
          </div>
        )}
      </div>
      {jobs.length === 0 && (
        <div className="empty" data-testid="empty">
          <h2>{t.noJobsTitle}</h2>
          <p>{t.noJobsText}</p>
        </div>
      )}
      {running.length > 0 && (
        <>
          <h2 className="list-head">{t.now}</h2>
          <ul className="rows">{running.map((job) => <JobRow key={job.id} job={job} />)}</ul>
        </>
      )}
      {finished.length > 0 && (
        <>
          <h2 className="list-head">{t.finished}</h2>
          <ul className="rows">{finished.map((job) => <JobRow key={job.id} job={job} />)}</ul>
        </>
      )}
    </section>
  );
}

function JobRow({ job }: { job: DownloadJob }) {
  const { t, lang, library, thumb, go, openClip } = useVault();
  const active = isActive(job);
  const item = job.itemId ? library?.find((x) => x.id === job.itemId) : undefined;
  const src = item && thumb(item);
  const site = SITE_OF[job.platform];
  const failed = job.status === 'failed';
  const code = isJobErrorCode(job.errorCode) ? job.errorCode : null;
  const needsLogin = failed && site && (code === 'login_required' || code === 'private');

  const facts = [
    t.jobStatus[job.status],
    job.status === 'downloading' && job.speed ? t.perSecond(bytes(job.speed, lang)) : '',
    job.status === 'downloading' && job.eta ? t.left(clock(job.eta)) : ''
  ].filter(Boolean);

  return (
    <li className="row" data-testid="job" data-status={job.status} data-url={job.url}>
      <span className="row-image">{src ? <img src={src} alt="" /> : <ArrowDownToLine />}</span>
      <div className="row-text">
        <strong title={job.title}>{job.title || shortUrl(job.url)}</strong>
        <small>
          {[job.creatorHandle && job.creatorHandle !== 'unknown' ? job.creatorHandle : '', PLATFORM_NAMES[job.platform]].filter(Boolean).join(', ')}
        </small>
        {failed ? (
          <p className="row-problem">
            {code ? errorText(code, lang) : job.error}
            {code === 'unknown' && job.errorDetail && (
              <details>
                <summary>{t.technical}</summary>
                <code>{job.errorDetail}</code>
              </details>
            )}
          </p>
        ) : (
          <div className="row-state">
            {active && (
              <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(job.progress)} aria-label={job.title || shortUrl(job.url)}>
                <span data-waiting={job.status !== 'downloading'} style={{ transform: `scaleX(${Math.max(0.02, job.progress / 100)})` }} />
              </div>
            )}
            <span className="row-facts">{facts.join(', ')}</span>
          </div>
        )}
      </div>
      <div className="row-actions">
        {needsLogin && (
          <Button kind="primary" icon={<LogIn />} data-testid="job-sign-in" onClick={() => go({ name: 'browse', site })}>
            {t.signIn(PLATFORM_NAMES[job.platform])}
          </Button>
        )}
        {((failed && canRetryJob(code)) || job.status === 'cancelled') && (
          <Button icon={<RotateCcw />} data-testid="job-retry" onClick={() => void api.retryJob(job.id)}>
            {t.retry}
          </Button>
        )}
        {item && (
          <Button
            data-testid="job-open"
            onClick={() => {
              go({ name: 'archive' });
              openClip({ id: item.id });
            }}
          >
            {t.open}
          </Button>
        )}
        <IconButton disabled={job.status === 'organizing'} label={active ? t.cancel : t.dismiss} data-testid={active ? 'job-cancel' : 'job-remove'} onClick={() => void (active ? api.cancelJob(job.id) : api.removeJob(job.id))}>
          <X />
        </IconButton>
      </div>
    </li>
  );
}
