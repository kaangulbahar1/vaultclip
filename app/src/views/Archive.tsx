import { ArrowDownToLine, Check, Compass, Copy, Ellipsis, FolderInput, FolderOpen, Heart, Link2, ListChecks, Music2, X } from 'lucide-react';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { errorText } from '../../shared/errors';
import type { LibraryItem, Platform } from '../../shared/types';
import { matches, spokenMatch } from '../../shared/search';
import { clock, monthKey, monthName, PLATFORM_NAMES } from '../lib/format';
import { startDrag } from '../lib/drag';
import { justify, type Row } from '../lib/justify';
import { api, isMac, useVault, type OpenClip } from '../state';
import { ActionButton, Button, HeartButton, HoldButton, IconButton, Segmented, Select } from '../ui/controls';
import { Mark } from '../ui/Mark';
import { Popover, type MenuItem } from '../ui/Popover';
import { useReading, useSaveLinks } from './Omnibox';

type Sort = 'newest' | 'oldest' | 'creator';
type Block = { key: string; y: number; height: number } & ({ head: string } | { row: Row<LibraryItem> });

const GAP = 10;
const CAPTION = 26;
/** Three lines under a search result: the sentence it was found in, or its title. */
const FOUND = 54;
const HEAD = 52;
const ROW = 246;
const OVERSCAN = 900;

export function ArchiveView({ view }: { view: { collection?: string; favorites?: boolean } }) {
  const { t, lang, library, query, setQuery, collectionName, openClip, moveItems, removeItems, settings } = useVault();
  const [chosen, setPlatform] = useState<Platform | 'all'>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [picking, setPicking] = useState(false);
  const lastPicked = useRef<string | null>(null);

  const scope = `${view.favorites ? '*' : (view.collection ?? '')}`;
  useEffect(() => {
    setPicked(new Set());
    setPicking(false);
    setPlatform('all');
  }, [scope]);

  const inScope = useMemo(
    () => (library ?? []).filter((item) => (view.favorites ? item.favorite : !view.collection || item.collection === view.collection)),
    [library, view.favorites, view.collection]
  );
  const platforms = useMemo(() => [...new Set(inScope.map((item) => item.platform))], [inScope]);
  // The last clip of a site can leave while only that site is shown.
  const platform = platforms.includes(chosen as Platform) ? chosen : 'all';
  const shown = useMemo(() => {
    const list = inScope.filter((item) => (platform === 'all' || item.platform === platform) && matches(item, query));
    const byDate = (a: LibraryItem, b: LibraryItem) => b.downloadedAt.localeCompare(a.downloadedAt);
    if (sort === 'newest') list.sort(byDate);
    else if (sort === 'oldest') list.sort((a, b) => byDate(b, a));
    else list.sort((a, b) => a.creatorHandle.localeCompare(b.creatorHandle, lang) || byDate(a, b));
    return list;
  }, [inScope, platform, query, sort, lang]);
  const order = useRef<LibraryItem[]>(shown);
  order.current = shown;

  // Clips that left the list (deleted, moved away) are no longer selected.
  const selected = useMemo(() => shown.filter((item) => picked.has(item.id)), [shown, picked]);
  const selectedIds = useMemo(() => new Set(selected.map((item) => item.id)), [selected]);
  const selecting = picking || selected.length > 0;
  const open = useCallback((clip: OpenClip) => openClip({ ...clip, order: order.current.map((item) => item.id) }), [openClip]);

  const pick = useCallback((id: string, range: boolean) => {
    setPicked((before) => {
      const next = new Set(before);
      const ids = order.current.map((item) => item.id);
      const from = lastPicked.current ? ids.indexOf(lastPicked.current) : -1;
      const to = ids.indexOf(id);
      if (range && from >= 0 && to >= 0) for (const x of ids.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(x);
      else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastPicked.current = id;
  }, []);
  const stopPicking = useCallback(() => {
    setPicked(new Set());
    setPicking(false);
    lastPicked.current = null;
  }, []);

  useEffect(() => {
    if (!selecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) stopPicking();
      if (e.key.toLowerCase() === 'a' && (e.metaKey || e.ctrlKey) && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        setPicked(new Set(order.current.map((item) => item.id)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selecting, stopPicking]);

  const title = query ? t.results(shown.length) : view.favorites ? t.favorites : view.collection ? collectionName(view.collection) : t.archive;
  if (library && library.length === 0) return <Welcome />;

  return (
    <section className="archive" aria-label={title}>
      <div className="view-head">
        <h1 data-testid="archive-title">{title}</h1>
        {!query && <span className="view-count" data-testid="archive-count">{library ? t.clips(shown.length) : ''}</span>}
        <div className="view-tools">
          {platforms.length > 1 && (
            <Segmented
              label={t.all}
              testId="platforms"
              value={platform}
              onChange={setPlatform}
              options={[{ value: 'all' as const, label: t.all }, ...platforms.map((p) => ({ value: p, label: PLATFORM_NAMES[p] }))]}
            />
          )}
          <Select
            label={t.sort}
            testId="sort"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'newest', label: t.newest },
              { value: 'oldest', label: t.oldest },
              { value: 'creator', label: t.byCreator }
            ]}
          />
          <IconButton label={picking ? t.done : t.select} aria-pressed={selecting} data-testid="select-mode" onClick={() => (selecting ? stopPicking() : setPicking(true))}>
            <ListChecks />
          </IconButton>
        </div>
      </div>
      {!library ? (
        <Wall items={null} sort={sort} />
      ) : shown.length === 0 ? (
        <div className="empty" data-testid="empty">
          <h2>{query ? t.noMatchTitle : view.favorites ? t.favorites : t.emptyCollectionTitle}</h2>
          <p>{query ? t.noMatchText(query.trim()) : view.favorites ? t.emptyFavorites : t.emptyCollectionText}</p>
          {query && <Button onClick={() => setQuery('')}>{t.clear}</Button>}
        </div>
      ) : (
        <Wall items={shown} sort={sort} picked={selectedIds} selecting={selecting} pick={pick} open={open} />
      )}
      {selected.length > 0 && (
        <div className="selection" role="toolbar" aria-label={t.selected(selected.length)} data-testid="selection">
          <strong>{t.selected(selected.length)}</strong>
          <Popover
            label={t.moveTo}
            trigger={(props) => (
              <button type="button" className="btn btn-quiet" data-testid="move-selected" {...props}>
                <FolderInput />
                <span>{t.moveTo}</span>
              </button>
            )}
            items={settings.collections.map((name) => ({
              label: collectionName(name),
              testId: 'move-to',
              onSelect: () => void moveItems(selected, name).then(stopPicking)
            }))}
          />
          <Button kind="quiet" icon={<Heart />} onClick={() => void api.updateItems(selected.map((x) => x.id), { favorite: !selected.every((x) => x.favorite) })}>
            {selected.every((x) => x.favorite) ? t.unfavorite : t.favorite}
          </Button>
          <HoldButton testId="delete-selected" label={t.holdDeleteMany(selected.length)} onConfirm={() => void removeItems(selected.map((x) => x.id), true).then(stopPicking)} />
          <IconButton label={t.done} onClick={stopPicking}>
            <X />
          </IconButton>
        </div>
      )}
    </section>
  );
}

const SKELETON = Array.from({ length: 14 }, (_, i) => ({ id: String(i), ratio: i % 5 === 3 ? 16 / 9 : 9 / 16 }));

/** The clips in rows. Only rows near the visible part exist in the page, so size does not matter. */
function Wall({ items, sort, picked, selecting, pick, open }: { items: LibraryItem[] | null; sort: Sort; picked?: ReadonlySet<string>; selecting?: boolean; pick?: (id: string, range: boolean) => void; open?: (clip: OpenClip) => void }) {
  const { lang, query } = useVault();
  const searching = Boolean(query.trim());
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [range, setRange] = useState({ top: 0, bottom: 2000 });

  useLayoutEffect(() => {
    const el = box.current!;
    const scroller = el.closest<HTMLElement>('.stage')!;
    let frame = 0;
    const measure = () => {
      frame = 0;
      setWidth(el.clientWidth);
      const top = scroller.scrollTop - el.offsetTop;
      setRange((r) => (Math.abs(r.top - top) > 200 || r.bottom - r.top !== scroller.clientHeight ? { top, bottom: top + scroller.clientHeight } : r));
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const watch = new ResizeObserver(soon);
    watch.observe(el);
    watch.observe(scroller);
    scroller.addEventListener('scroll', soon, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      scroller.removeEventListener('scroll', soon);
    };
  }, []);

  const { blocks, height } = useMemo(() => {
    const out: Block[] = [];
    let y = 0;
    if (!items || width === 0) return { blocks: out, height: 0 };
    const groups = new Map<string, LibraryItem[]>();
    for (const item of items) {
      const key = sort === 'creator' ? item.creatorHandle : monthKey(item.downloadedAt);
      const group = groups.get(key);
      if (group) group.push(item);
      else groups.set(key, [item]);
    }
    for (const [key, group] of groups) {
      out.push({ key: `h:${key}`, y, height: HEAD, head: sort === 'creator' ? key : monthName(key, lang) });
      y += HEAD;
      const caption = searching ? CAPTION + FOUND : CAPTION;
      for (const row of justify(group, (item) => ({ width: item.thumbWidth, height: item.thumbHeight }), width, ROW, GAP)) {
        out.push({ key: `r:${row.cells[0].item.id}`, y, height: row.height + caption, row });
        y += row.height + caption + GAP;
      }
      y += 14;
    }
    return { blocks: out, height: y };
  }, [items, width, sort, lang, searching]);

  if (!items) {
    const rows = justify(SKELETON, (x) => ({ width: x.ratio * 100, height: 100 }), width, ROW, GAP);
    return (
      <div className="wall" ref={box} aria-hidden="true" data-testid="skeleton">
        <div className="bone bone-head" />
        {rows.map((row, i) => (
          <div className="wall-row" key={i} style={{ position: 'static', height: row.height + CAPTION + GAP }}>
            {row.cells.map((cell) => (
              <div key={cell.item.id} className="bone" style={{ width: cell.width, height: row.height }} />
            ))}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="wall" ref={box} style={{ height }} data-testid="wall">
      {blocks
        .filter((b) => b.y + b.height > range.top - OVERSCAN && b.y < range.bottom + OVERSCAN)
        .map((b) =>
          'head' in b ? (
            <h2 key={b.key} className="wall-head" style={{ transform: `translateY(${b.y}px)` }}>
              {b.head}
            </h2>
          ) : (
            <div key={b.key} className="wall-row" style={{ transform: `translateY(${b.y}px)` }}>
              {b.row.cells.map(({ item, width: w }) => (
                <Clip key={item.id} item={item} width={w} height={b.row.height} picked={picked!.has(item.id)} selecting={selecting!} pick={pick!} open={open!} picks={picked!} />
              ))}
            </div>
          )
        )}
    </div>
  );
}

interface ClipProps {
  item: LibraryItem;
  width: number;
  height: number;
  picked: boolean;
  selecting: boolean;
  picks: ReadonlySet<string>;
  pick: (id: string, range: boolean) => void;
  open: (clip: OpenClip) => void;
}

const Clip = memo(function Clip({ item, width, height, picked, selecting, picks, pick, open }: ClipProps) {
  const { t, thumb, media, removeItems, moveItems, collectionName, settings, toast, query } = useVault();
  const [loaded, setLoaded] = useState(false);
  const [preview, setPreview] = useState(false);
  const timer = useRef(0);
  const frame = useRef<HTMLDivElement>(null);
  const src = thumb(item);
  const spoken = useMemo(() => (query.trim() ? spokenMatch(item, query) : null), [item, query]);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  const hover = (on: boolean) => {
    window.clearTimeout(timer.current);
    if (!on) setPreview(false);
    else if (item.format !== 'mp3') timer.current = window.setTimeout(() => setPreview(true), 380);
  };

  const menu: MenuItem[] = [
    { label: t.reveal(isMac), icon: <FolderOpen />, onSelect: () => void api.revealFile(item.filePath) },
    { label: t.copyFile, icon: <Copy />, onSelect: () => void api.copyFileToClipboard(item.filePath).then(() => toast(t.copied), () => toast(t.missingTitle, { problem: true })) },
    { label: t.copyLink, icon: <Link2 />, onSelect: () => void navigator.clipboard.writeText(item.url).then(() => toast(t.copied)) },
    ...settings.collections
      .filter((c) => c !== item.collection)
      .slice(0, 8)
      .map((c) => ({ label: `${t.moveTo}: ${collectionName(c)}`, icon: <FolderInput />, onSelect: () => void moveItems([item], c) })),
    { label: t.removeFromArchive, icon: <X />, onSelect: () => void removeItems([item.id], false) }
  ];

  return (
    <article
      className="clip"
      style={{ width }}
      data-testid="clip"
      data-id={item.id}
      data-picked={picked}
      data-selecting={selecting}
      draggable
      onDragStart={(e) => startDrag(e, picked ? [...picks] : [item.id])}
      onPointerEnter={(e) => e.pointerType === 'mouse' && hover(true)}
      onPointerLeave={() => hover(false)}
    >
      <div className="clip-frame" style={{ height }} ref={frame}>
        <button
          type="button"
          className="clip-open"
          aria-label={`${selecting ? t.select : t.open}: ${item.title}`}
          aria-pressed={selecting ? picked : undefined}
          onClick={(e) => {
            if (selecting || e.metaKey || e.ctrlKey || e.shiftKey) pick(item.id, e.shiftKey);
            else open({ id: item.id, from: frame.current!.getBoundingClientRect() });
          }}
        >
          {src && <img src={src} alt="" draggable={false} data-loaded={loaded} onLoad={() => setLoaded(true)} />}
          {!src && (
            <span className="clip-blank">
              {item.format === 'mp3' && <Music2 />}
              <span>{item.title}</span>
            </span>
          )}
          {preview && (item.format === 'gif' ? <img src={media(item.id)} alt="" data-loaded="true" /> : <video src={media(item.id)} muted loop autoPlay playsInline preload="metadata" />)}
          {src && <span className="clip-title">{item.title}</span>}
          {(item.duration || (src && item.format === 'mp3')) && (
            <span className="clip-time">
              {src && item.format === 'mp3' && <Music2 aria-label={t.sound} />}
              {item.duration ? clock(item.duration) : null}
            </span>
          )}
        </button>
        <button type="button" className="clip-check" role="checkbox" aria-checked={picked} aria-label={`${t.select}: ${item.title}`} data-testid="clip-check" onClick={(e) => pick(item.id, e.shiftKey)}>
          <Check />
        </button>
        <HeartButton on={Boolean(item.favorite)} testId="clip-heart" labels={{ on: t.unfavorite, off: t.favorite }} onChange={(favorite) => void api.updateItems([item.id], { favorite })} />
      </div>
      <div className="clip-caption">
        <span title={item.title}>{item.creatorHandle && item.creatorHandle !== 'unknown' ? item.creatorHandle : PLATFORM_NAMES[item.platform]}</span>
        <Popover
          label={t.options}
          trigger={(props) => (
            <button type="button" className="clip-more" aria-label={`${t.options}: ${item.title}`} data-testid="clip-more" {...props}>
              <Ellipsis />
            </button>
          )}
          items={menu}
          footer={(close) => (
            <div className="menu-hold">
              <HoldButton
                label={t.holdDelete}
                testId="clip-delete"
                onConfirm={() => {
                  close();
                  void removeItems([item.id], true);
                }}
              />
            </div>
          )}
        />
      </div>
      {query.trim() && (
        <p className="clip-found" data-testid="clip-found">
          {spoken ? (
            <>
              {spoken[0]}
              <mark>{spoken[1]}</mark>
              {spoken[2]}
            </>
          ) : (
            item.title
          )}
        </p>
      )}
    </article>
  );
});

/** First start: one field, one sentence. */
function Welcome() {
  const { t, lang, go, settings, jobs } = useVault();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState(false);
  const [engine, setEngine] = useState<'ready' | 'coming' | 'failed'>('ready');
  const reading = useReading(text);
  const { phase, saveAll } = useSaveLinks(() => {
    setText('');
    go({ name: 'downloads' });
  });
  useEffect(() => {
    let stop = false;
    const ask = async () => {
      const status = await api.getEngineStatus();
      if (stop) return;
      setEngine(status.ytDlpInstalled ? 'ready' : status.lastInstallError && !status.installing ? 'failed' : 'coming');
      if (!status.ytDlpInstalled) window.setTimeout(() => void ask(), 2500);
    };
    void ask();
    return () => {
      stop = true;
    };
  }, [jobs.length]);
  const install = useCallback(() => {
    setEngine('coming');
    void api.installEngine().then(
      () => setEngine('ready'),
      () => setEngine('failed')
    );
  }, []);
  useEffect(() => {
    if (engine !== 'failed') return;
    window.addEventListener('online', install);
    return () => window.removeEventListener('online', install);
  }, [engine, install]);

  const urls = reading.kind === 'links' ? reading.urls : [];
  return (
    <section className="welcome" data-testid="welcome">
      <Mark size={76} drop />
      <h1>{t.emptyTitle}</h1>
      <p>{t.emptyText}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (urls.length > 0 && phase !== 'busy') void saveAll(urls, settings.defaultFormat);
          else setAsked(true);
        }}
      >
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder={t.emptyField}
          aria-label={t.emptyField}
          data-testid="welcome-link"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setAsked(false);
          }}
        />
        <ActionButton
          type="submit"
          magnetic
          phase={phase}
          icon={<ArrowDownToLine />}
          data-testid="welcome-save"
          disabled={!text.trim() || (reading.kind === 'links' && urls.length === 0)}
          labels={{ idle: urls.length > 1 ? t.saveMany(urls.length) : t.save, busy: t.saving, done: t.added, error: t.failed }}
        />
      </form>
      {reading.kind === 'links' && reading.problem && <p className="form-problem" role="alert">{reading.problem}</p>}
      {reading.kind === 'search' && asked && <p className="form-problem" role="alert" data-testid="welcome-problem">{errorText('invalid_url', lang)}</p>}
      {reading.kind === 'profile' && (
        <p className="form-problem" role="alert">
          {t.linkProfile}{' '}
          <button type="button" className="link" onClick={() => go({ name: 'follow', link: reading.link })}>
            {t.followThis}
          </button>
        </p>
      )}
      <button type="button" className="link" data-testid="welcome-browse" onClick={() => go({ name: 'browse' })}>
        <Compass />
        {t.emptyBrowse}
      </button>
      {engine === 'coming' && <p className="welcome-engine" role="status">{t.emptyEngine}</p>}
      {engine === 'failed' && (
        <p className="welcome-engine" role="status" data-testid="engine-failed">
          {t.emptyEngineFailed}{' '}
          <button type="button" className="link" data-testid="engine-again" onClick={install}>
            {t.retry}
          </button>
        </p>
      )}
    </section>
  );
}

