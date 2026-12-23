import { Archive as ArchiveIcon, ChevronDown, Heart, LoaderCircle, Search, Send as SendIcon, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PhoneClip, PhoneJob } from '../shared/types';
import { clock, isActive, shortUrl } from '../src/lib/format';
import { justify, type Shape } from '../src/lib/justify';
import { useGlide } from '../src/lib/motion';
import { ActionButton, Button, HoldButton, IconButton, usePhase } from '../src/ui/controls';
import { Mark } from '../src/ui/Mark';
import * as server from './api';
import { NotPaired } from './api';
import { Feed } from './Feed';
import { inShell, tell } from './shell';
import { firstLanguage, STRINGS, type Strings } from './strings';

type State = { name: 'checking' } | { name: 'code'; problem?: string } | { name: 'off' } | { name: 'ready'; me: server.Me };

const phoneName = (): string => {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  // "Android 16; Pixel 9 Pro Build/…": the model, where the browser still tells it.
  const model = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(ua)?.[1]?.trim();
  return model && model !== 'K' ? model : /Android/.test(ua) ? 'Android' : 'Phone';
};

export function App() {
  const [state, setState] = useState<State>({ name: 'checking' });
  const lang = state.name === 'ready' ? state.me.language : firstLanguage();
  const t = STRINGS[lang];

  const enter = useCallback(async () => {
    try {
      setState({ name: 'ready', me: await server.me() });
    } catch (err) {
      setState(err instanceof NotPaired ? { name: 'code' } : { name: 'off' });
    }
  }, []);

  const pair = useCallback(
    async (code: string): Promise<boolean> => {
      const words = STRINGS[firstLanguage()];
      try {
        const res = await server.pair(code, phoneName());
        if (!res.ok) {
          setState({ name: 'code', problem: res.reason === 'expired' ? words.expired : res.reason === 'slow_down' ? words.slowDown : words.wrongCode });
          return false;
        }
        await enter();
        return true;
      } catch {
        setState({ name: 'off' });
        return false;
      }
    },
    [enter]
  );

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const hash = window.location.hash.slice(1);
    // A code or a token in the address is used once and does not stay in the history.
    if (hash) window.history.replaceState(null, '', window.location.pathname);
    if (/^[A-Za-z0-9]{8}$/.test(hash)) void pair(hash);
    else if (/^t=[0-9a-f]{64}$/.test(hash)) void server.resume(hash.slice(2)).then(enter, (err) => setState(err instanceof NotPaired ? { name: 'code' } : { name: 'off' }));
    else void enter();
  }, [enter, pair]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // The phone apps have their own screens for both.
  useEffect(() => {
    if (state.name === 'off') tell({ type: 'off' });
    if (state.name === 'code') tell({ type: 'left' });
  }, [state.name]);

  if (state.name === 'ready') return <Home t={t} me={state.me} onOff={() => setState({ name: 'off' })} onLeft={() => setState({ name: 'code' })} />;
  if (state.name === 'code' && !inShell()) return <Connect t={t} problem={state.problem} onPair={pair} />;
  if (state.name !== 'checking' && inShell()) return null;
  if (state.name === 'off') {
    return (
      <main className="gate" data-testid="off">
        <Mark size={64} />
        <h1>{t.offTitle}</h1>
        <p>{t.offText}</p>
        <Button kind="primary" className="big" onClick={() => void enter()} data-testid="retry">
          {t.retry}
        </Button>
      </main>
    );
  }
  return (
    <main className="gate" aria-busy="true">
      <Mark size={64} drop />
    </main>
  );
}

function Connect({ t, problem, onPair }: { t: Strings; problem?: string; onPair: (code: string) => Promise<boolean> }) {
  const [code, setCode] = useState('');
  const [phase, run] = usePhase();
  const ready = code.length === 8;
  const submit = () => {
    if (ready) void run(() => onPair(code));
  };
  return (
    <main className="gate" data-testid="connect">
      <Mark size={64} drop />
      <h1>{t.connectTitle}</h1>
      <p>{t.connectText}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor="code">{t.code}</label>
        <input
          id="code"
          className="code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
          autoCapitalize="characters"
          autoComplete="one-time-code"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-describedby={problem ? 'code-problem' : undefined}
          aria-invalid={Boolean(problem)}
        />
        {problem && (
          <p id="code-problem" className="problem" role="alert">
            {problem}
          </p>
        )}
        <ActionButton
          className="btn-primary big"
          phase={phase}
          disabled={!ready}
          labels={{ idle: t.connect, busy: t.connecting, done: t.connected, error: t.again }}
          onClick={submit}
          data-testid="connect-button"
        />
      </form>
    </main>
  );
}

const ALL = '';
const FAVORITES = '\u0000favorites';

function Home({ t, me, onOff, onLeft }: { t: Strings; me: server.Me; onOff: () => void; onLeft: () => void }) {
  const [tab, setTab] = useState<'archive' | 'send'>('archive');
  const [jobs, setJobs] = useState<PhoneJob[]>([]);
  const [version, setVersion] = useState(0);
  const [asked, setAsked] = useState<string | null>(null);
  const bar = useRef<HTMLElement>(null);
  const pill = useGlide(bar, tab);
  const active = jobs.filter((j) => isActive(j as never)).length;

  const lost = useCallback((err: unknown) => (err instanceof NotPaired ? onLeft() : onOff()), [onLeft, onOff]);

  const doneBefore = useRef(-1);
  const refresh = useCallback(async () => {
    const list = await server.jobs();
    setJobs(list);
    const done = list.filter((j) => j.status === 'completed').length;
    if (doneBefore.current >= 0 && done > doneBefore.current) setVersion((v) => v + 1);
    doneBefore.current = done;
  }, []);
  useEffect(() => {
    let timer = 0;
    let failures = 0;
    let stopped = false;
    const loop = async () => {
      if (!document.hidden) {
        try {
          await refresh();
          failures = 0;
        } catch (err) {
          failures += 1;
          // One lost answer is the Wi-Fi; three in a row is the computer.
          if (err instanceof NotPaired || failures >= 3) {
            if (!stopped) lost(err);
            return;
          }
        }
      }
      if (!stopped) timer = window.setTimeout(loop, active > 0 ? 1200 : 5000);
    };
    void loop();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [refresh, lost, active]);

  return (
    <>
      <div className="layer" data-on={tab === 'archive'} inert={tab !== 'archive'}>
        <Archive t={t} me={me} version={version} asked={asked} onAsked={() => setAsked(null)} onLost={lost} onSend={() => setTab('send')} />
      </div>
      {tab === 'send' && (
        <SendView
          t={t}
          me={me}
          jobs={jobs}
          onSent={() => void refresh().catch(() => {})}
          onWatch={(id) => {
            setAsked(id);
            setTab('archive');
          }}
          onLeave={() => {
            void server.leave().catch(() => {});
            onLeft();
          }}
        />
      )}
      <nav className="tabs" ref={bar}>
        <span className="glide" ref={pill} aria-hidden="true" />
        <button type="button" data-on={tab === 'archive'} aria-current={tab === 'archive' ? 'page' : undefined} onClick={() => setTab('archive')} data-testid="tab-archive">
          <ArchiveIcon />
          {t.archive}
        </button>
        <button type="button" data-on={tab === 'send'} aria-current={tab === 'send' ? 'page' : undefined} onClick={() => setTab('send')} data-testid="tab-send">
          <SendIcon />
          {t.send}
          {active > 0 && <span className="badge">{active}</span>}
        </button>
      </nav>
    </>
  );
}

const shapeOf = (clip: PhoneClip): Shape => (clip.format === 'mp3' ? { width: 1, height: 1 } : { width: clip.thumbWidth, height: clip.thumbHeight });

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

function Archive({ t, me, version, asked, onAsked, onLost, onSend }: { t: Strings; me: server.Me; version: number; asked: string | null; onAsked: () => void; onLost: (err: unknown) => void; onSend: () => void }) {
  const [scope, setScope] = useState(ALL);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [page, setPage] = useState<server.Page | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [box, width] = useWidth();
  const chips = useRef<HTMLDivElement>(null);
  const pill = useGlide(chips, `${scope}|${me.collections.join()}`);
  const field = useRef<HTMLInputElement>(null);
  const run = useRef(0);
  const loading = useRef(false);

  // While a clip is open the list under it stays as it is: a new clip at the top would push the reel.
  const watching = open !== null;
  const stale = useRef(false);
  /** The clip "Watch" asked for, until the list that should hold it is here. */
  const wanted = useRef<string | null>(null);
  const [again, setAgain] = useState(0);

  const filter = useMemo(() => ({ q: query.trim(), favorites: scope === FAVORITES, collection: scope && scope !== FAVORITES ? scope : undefined }), [query, scope]);

  // The back button of the phone closes the clip, not the page.
  const show = useCallback((index: number) => {
    window.history.pushState({ clip: true }, '');
    setOpen(index);
  }, []);
  const load = useCallback(
    async (onError?: (err: unknown) => void) => {
      const mine = ++run.current;
      try {
        const first = await server.library(filter);
        if (mine !== run.current) return;
        setPage(first);
        const index = first.items.findIndex((c) => c.id === wanted.current);
        wanted.current = null;
        if (index >= 0) show(index);
      } catch (err) {
        if (mine === run.current) onError?.(err);
      }
    },
    [filter, show]
  );
  useEffect(() => {
    if (watching) {
      stale.current = true;
      return;
    }
    stale.current = false;
    run.current += 1; // what is still on its way belongs to the list before
    const timer = window.setTimeout(() => void load(onLost), filter.q ? 220 : 0);
    return () => window.clearTimeout(timer);
    // `watching` is read, not listened to: closing the clip is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, version, again, onLost]);
  useEffect(() => {
    if (watching || !stale.current) return;
    stale.current = false;
    void load();
  }, [watching, load]);

  // Coming back to the page after a while shows what arrived meanwhile.
  useEffect(() => {
    const back = () => {
      if (!document.hidden && !watching) void load();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [load, watching]);

  const more = useCallback(() => {
    if (!page?.next || loading.current) return;
    loading.current = true;
    const mine = run.current;
    server
      .library({ ...filter, from: page.next })
      .then((next) => {
        if (mine !== run.current) return;
        setPage((old) => {
          if (!old) return next;
          const seen = new Set(old.items.map((i) => i.id));
          return { ...next, items: [...old.items, ...next.items.filter((i) => !seen.has(i.id))] };
        });
      })
      .catch(() => {})
      .finally(() => {
        loading.current = false;
      });
  }, [page, filter]);

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && more(), { rootMargin: '1200px' });
    watch.observe(end.current!);
    return () => watch.disconnect();
  }, [more]);

  const lastSeen = useRef<string | null>(null);
  useEffect(() => {
    const back = () => setOpen(null);
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

  // The keyboard and the screen reader come back to the clip that was watched last, also when the list
  // is read again and that clip moves to another row.
  useEffect(() => {
    if (watching || !lastSeen.current || document.activeElement !== document.body) return;
    document.querySelector<HTMLElement>(`.tile[data-id="${CSS.escape(lastSeen.current)}"]`)?.focus();
  }, [watching, page]);

  // "Watch" next to a sent link: the whole archive, newest first, holds it on its first page.
  useEffect(() => {
    if (!asked) return;
    wanted.current = asked;
    setScope(ALL);
    setQuery('');
    setSearching(false);
    setAgain((n) => n + 1);
    onAsked();
  }, [asked, onAsked]);

  const setFavorite = (clip: PhoneClip) => {
    const on = !clip.favorite;
    const mark = (value: boolean) => setPage((old) => old && { ...old, items: old.items.map((c) => (c.id === clip.id ? { ...c, favorite: value } : c)) });
    mark(on);
    server.favorite(clip.id, on).then((ok) => !ok && mark(!on), () => mark(!on));
  };

  const items = page?.items ?? [];
  const rows = useMemo(() => justify(page?.items ?? [], shapeOf, width, 210, 6), [page, width]);
  const position = useMemo(() => new Map((page?.items ?? []).map((c, i) => [c.id, i])), [page]);
  const collections = me.collections.filter((c) => c !== 'Inbox');

  return (
    <main className="screen">
      <header className="top" data-searching={searching}>
        <div className="top-title">
          <h1>{t.archive}</h1>
          {page && <span data-testid="count">{t.count(page.total)}</span>}
        </div>
        <div className="search">
          <IconButton
            label={searching ? t.closeSearch : t.openSearch}
            data-testid="search-open"
            // Leaving the field closes it; pressing the button must not count as leaving first.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              if (searching) setQuery('');
              else field.current?.focus();
              setSearching(!searching);
            }}
          >
            {searching ? <X /> : <Search />}
          </IconButton>
          <input
            ref={field}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.search}
            aria-label={t.search}
            tabIndex={searching ? 0 : -1}
            onFocus={() => setSearching(true)}
            onBlur={() => !query && setSearching(false)}
            enterKeyHint="search"
            data-testid="search"
          />
        </div>
      </header>
      <div className="chips" ref={chips} role="group" aria-label={t.collection}>
        <span className="glide" ref={pill} aria-hidden="true" />
        {[
          { value: ALL, label: t.all },
          { value: FAVORITES, label: t.favorites },
          ...collections.map((c) => ({ value: c, label: c })),
          { value: 'Inbox', label: t.inbox }
        ].map((c) => (
          <button key={c.value} type="button" data-on={scope === c.value} aria-pressed={scope === c.value} onClick={() => setScope(c.value)} data-testid="chip">
            {c.value === FAVORITES && <Heart />}
            {c.label}
          </button>
        ))}
      </div>
      <div className="wall" ref={box} data-testid="wall">
        {!page && (
          <div className="ghost" aria-hidden="true" data-testid="skeleton">
            {[0.62, 0.38, 0.3, 0.35, 0.35, 0.5, 0.5].map((w, i) => (
              <span key={i} style={{ flexBasis: `calc(${w * 100}% - 6px)` }} />
            ))}
          </div>
        )}
        {rows.map((row) => (
          <div className="wall-row" key={row.cells[0].item.id} style={{ height: row.height }}>
            {row.cells.map(({ item, width: w }) => (
              <Tile key={item.id} clip={item} width={w} onOpen={() => show(position.get(item.id) ?? 0)} />
            ))}
          </div>
        ))}
        {page && items.length === 0 && (
          <div className="empty" data-testid="empty">
            <h2>{filter.q || scope ? t.noneTitle : t.emptyTitle}</h2>
            <p>{filter.q ? t.noMatch(filter.q) : scope ? '' : t.emptyText}</p>
            {!filter.q && !scope && (
              <Button kind="primary" className="big" onClick={onSend}>
                {t.send}
              </Button>
            )}
          </div>
        )}
        <div ref={end} />
      </div>
      {open !== null &&
        items[open] &&
        createPortal(<Feed clips={items} start={open} t={t} lang={me.language} onNear={more} onFavorite={setFavorite} onSeen={(id) => (lastSeen.current = id)} onClose={() => window.history.back()} />, document.body)}
    </main>
  );
}

function Tile({ clip, width, onOpen }: { clip: PhoneClip; width: number; onOpen: () => void }) {
  const [shown, setShown] = useState(false);
  return (
    <button type="button" className="tile" style={{ width }} onClick={onOpen} data-testid="tile" data-id={clip.id} aria-label={`${clip.title}, ${clip.creatorHandle}`}>
      {clip.thumb && (
        <img src={server.thumbUrl(clip.id)} alt="" loading="lazy" decoding="async" data-shown={shown} onLoad={() => setShown(true)} />
      )}
      {!clip.thumb && <span className="tile-title">{clip.title}</span>}
      {clip.favorite && <Heart className="tile-heart" fill="currentColor" />}
      {clip.duration ? <span className="tile-time">{clock(clip.duration)}</span> : null}
    </button>
  );
}

function SendView({ t, me, jobs, onSent, onWatch, onLeave }: { t: Strings; me: server.Me; jobs: PhoneJob[]; onSent: () => void; onWatch: (id: string) => void; onLeave: () => void }) {
  const [url, setUrl] = useState('');
  const [collection, setCollection] = useState('');
  const [problem, setProblem] = useState('');
  const [phase, run] = usePhase();
  const submit = () => {
    if (!url.trim()) return;
    void run(async () => {
      setProblem('');
      try {
        const res = await server.send(url, collection || undefined);
        if (!res.ok) {
          setProblem(res.error ?? t.again);
          return false;
        }
        setUrl('');
        onSent();
        return true;
      } catch {
        setProblem(t.offTitle);
        return false;
      }
    });
  };
  const words = (job: PhoneJob): string => {
    if (job.status === 'downloading') return t.downloading(Math.round(job.progress));
    if (job.status === 'failed') return job.error ?? t.failed;
    return { queued: t.queued, fetching_info: t.fetching, organizing: t.organizing, completed: t.completed, duplicate: t.duplicate, cancelled: t.cancelled }[job.status];
  };
  return (
    <main className="screen send" data-testid="send">
      <h1>{t.sendTitle}</h1>
      <p className="lead">{t.sendText}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setProblem('');
          }}
          placeholder="https://"
          aria-label={t.link}
          aria-invalid={Boolean(problem)}
          aria-describedby={problem ? 'send-problem' : undefined}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          data-testid="send-link"
        />
        {problem && (
          <p className="problem" id="send-problem" role="alert" data-testid="send-problem">
            {problem}
          </p>
        )}
        {me.collections.length > 1 && (
          <label className="pick">
            <span>{t.collection}</span>
            <select value={collection} onChange={(e) => setCollection(e.target.value)} data-testid="send-collection">
              <option value="">{t.byRule}</option>
              {me.collections.map((c) => (
                <option key={c} value={c}>
                  {c === 'Inbox' ? t.inbox : c}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        )}
        <ActionButton
          className="btn-primary big"
          icon={<SendIcon />}
          phase={phase}
          disabled={!url.trim()}
          labels={{ idle: t.send, busy: t.sending, done: t.sent, error: t.again }}
          onClick={submit}
          data-testid="send-button"
        />
      </form>
      {jobs.length > 0 && (
        <section aria-label={t.recent}>
          <h2>{t.recent}</h2>
          <ul className="sent">
            {jobs.slice(0, 12).map((job) => (
              <li key={job.id} data-status={job.status} data-testid="sent">
                <div>
                  <strong>{job.title ?? shortUrl(job.url)}</strong>
                  <small>
                    {isActive(job as never) && <LoaderCircle className="spin" />}
                    {words(job)}
                  </small>
                  {job.status === 'downloading' && <span className="bar" style={{ transform: `scaleX(${job.progress / 100})` }} />}
                </div>
                {job.itemId && (
                  <Button onClick={() => onWatch(job.itemId!)} data-testid="sent-watch">
                    {t.watch}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <footer className="about">
        <p>{t.device(me.device)}</p>
        <HoldButton label={t.disconnect} onConfirm={onLeave} testId="leave" />
      </footer>
    </main>
  );
}
