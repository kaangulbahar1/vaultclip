import { ArrowDownToLine, ArrowUpRight, ChevronDown, ChevronUp, Copy, FileVideo, FolderOpen, Link2, Maximize, Pause, Play, Scissors, Volume2, VolumeX, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LibraryItem } from '../../shared/types';
import { bytes, clock, longDate, PLATFORM_NAMES, shortUrl } from '../lib/format';
import { startDrag } from '../lib/drag';
import { animate } from '../lib/motion';
import { api, isMac, useVault } from '../state';
import { ActionButton, Button, HeartButton, HoldButton, IconButton, Select, usePhase } from '../ui/controls';
import { useCover } from '../ui/cover';

const MIN_PIECE = 0.5;

export function ClipView({ item, from, order }: { item: LibraryItem; from?: DOMRect; order?: readonly string[] }) {
  const { t, lang, library, media, thumb, openClip, moveItems, removeItems, settings, collectionName, toast, go } = useVault();
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [missing, setMissing] = useState<false | 'gone' | 'unplayable'>(false);
  useCover(true);

  // The wall it was opened from decides what "next" means; without one, newest first.
  const neighbours = useMemo(() => {
    const byId = new Map((library ?? []).map((x) => [x.id, x]));
    const list = (order?.includes(item.id) ? order : [...byId.keys()]).filter((id) => byId.has(id));
    const at = list.indexOf(item.id);
    return { previous: byId.get(list[at - 1]), next: byId.get(list[at + 1]) };
  }, [library, item.id, order]);
  const show = useCallback((next: LibraryItem | undefined) => next && openClip({ id: next.id, order }), [openClip, order]);
  const close = useCallback(() => openClip(null), [openClip]);

  useLayoutEffect(() => {
    animate(root.current, [{ opacity: 0 }, { opacity: 1 }], 160);
    const to = stage.current?.getBoundingClientRect();
    if (!from || !to || !to.width) return;
    const scale = Math.max(from.width / to.width, from.height / to.height);
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    animate(stage.current, [{ transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.5 }, { transform: 'none', opacity: 1 }], 300);
    // Only when it opens, not when stepping to the next clip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    root.current?.focus();
    setMissing(false);
  }, [item.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.target instanceof HTMLInputElement || document.querySelector('.menu')) return;
      if (e.key === 'Escape') close();
      // Up and down also move a trim handle, and scroll the words beside the player when they don't fit.
      else if (e.target instanceof Element && e.target.closest('[role="slider"]')) return;
      else if (side.current!.contains(e.target as Node) && side.current!.scrollHeight > side.current!.clientHeight) return;
      else if (e.key === 'ArrowUp') show(neighbours.previous);
      else if (e.key === 'ArrowDown') show(neighbours.next);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, show, neighbours]);

  const failed = () => void api.hasFile(item.id).then((there) => setMissing(there ? 'unplayable' : 'gone'));
  const facts: [string, string][] = [
    [t.savedOn, longDate(item.downloadedAt, lang)],
    ...(item.duration ? ([[t.length, clock(item.duration)]] as [string, string][]) : []),
    [t.size, bytes(item.fileSize, lang)]
  ];
  const creator = item.creatorHandle && item.creatorHandle !== 'unknown' ? item.creatorHandle : '';

  return (
    <div className="clipview" role="dialog" aria-label={item.title} tabIndex={-1} ref={root} data-testid="clipview">
      <div className="clipview-player">
        <div className="clipview-bar">
          <IconButton label={t.close} data-testid="clip-close" onClick={close}>
            <X />
          </IconButton>
          <span className="spacer" />
          <IconButton label={t.previous} disabled={!neighbours.previous} onClick={() => show(neighbours.previous)}>
            <ChevronUp />
          </IconButton>
          <IconButton label={t.next} disabled={!neighbours.next} data-testid="clip-next" onClick={() => show(neighbours.next)}>
            <ChevronDown />
          </IconButton>
        </div>
        <div className="clipview-stage" ref={stage}>
          {missing ? (
            <div className="empty" data-testid="missing">
              <h2>{missing === 'gone' ? t.missingTitle : t.unplayableTitle}</h2>
              <p>{missing === 'gone' ? t.missingText : t.unplayableText}</p>
              {missing === 'gone' ? (
                <Button
                  kind="primary"
                  icon={<ArrowDownToLine />}
                  onClick={() => {
                    // The clip stays as it is until the new file is here; then it takes its place.
                    void api.enqueue({ url: item.url, format: item.format, collection: item.collection });
                    go({ name: 'downloads' });
                  }}
                >
                  {t.downloadAgain}
                </Button>
              ) : (
                <Button kind="primary" icon={<FileVideo />} onClick={() => void api.openFile(item.filePath).catch(() => setMissing('gone'))}>
                  {t.openWith}
                </Button>
              )}
            </div>
          ) : item.format === 'gif' ? (
            <img src={media(item.id)} alt={item.title} onError={failed} />
          ) : (
            <Player key={item.id} item={item} src={media(item.id)} poster={thumb(item) ?? undefined} video={player} onMissing={failed} />
          )}
        </div>
      </div>

      <aside className="clipview-side" ref={side}>
        <div className="clip-heading">
          <h2 data-testid="clip-title">{item.title}</h2>
          <HeartButton on={Boolean(item.favorite)} testId="view-heart" labels={{ on: t.unfavorite, off: t.favorite }} onChange={(favorite) => void api.updateItems([item.id], { favorite })} />
        </div>
        <button type="button" className="link post-link" title={shortUrl(item.url)} onClick={() => void api.openExternal(item.url)}>
          <span>{[creator, PLATFORM_NAMES[item.platform]].filter(Boolean).join(', ')}</span>
          <ArrowUpRight aria-label={t.openPost} />
        </button>
        <div className="side-field">
          <span>{t.collection}</span>
          <Select
            label={t.collection}
            testId="clip-collection"
            value={item.collection}
            onChange={(c) => void moveItems([item], c)}
            options={[...new Set([...settings.collections, item.collection])].map((c) => ({ value: c, label: collectionName(c) }))}
          />
        </div>
        <dl className="facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="side-actions">
          <Button icon={<FolderOpen />} onClick={() => void api.revealFile(item.filePath)}>{t.reveal(isMac)}</Button>
          <Button
            icon={<Copy />}
            draggable
            onDragStart={(e) => startDrag(e, [item.id])}
            onClick={() => void api.copyFileToClipboard(item.filePath).then(() => toast(t.copied), () => toast(t.missingTitle, { problem: true }))}
          >
            {item.format === 'mp4' ? t.copyFile : t.copyOther}
          </Button>
          <Button icon={<Link2 />} onClick={() => void navigator.clipboard.writeText(item.url).then(() => toast(t.copied))}>{t.copyLink}</Button>
          <Button icon={<FileVideo />} onClick={() => void api.openFile(item.filePath).catch(() => setMissing('gone'))}>{t.openWith}</Button>
        </div>
        {item.transcript && (
          <details className="transcript">
            <summary>{t.spoken}</summary>
            <p>{item.transcript}</p>
          </details>
        )}
        <span className="spacer" />
        <HoldButton
          testId="view-delete"
          label={t.holdDelete}
          onConfirm={() => {
            player.current?.pause();
            close();
            void removeItems([item.id], true);
          }}
        />
      </aside>
    </div>
  );
}

function Player({ item, src, poster, video, onMissing }: { item: LibraryItem; src: string; poster?: string; video: React.RefObject<HTMLVideoElement | null>; onMissing: () => void }) {
  const { t, openClip, toast } = useVault();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(item.duration ?? 0);
  const [piece, setPiece] = useState<[number, number] | null>(null);
  const [phase, run] = usePhase();
  const frame = useRef<HTMLDivElement>(null);

  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  }, [video]);
  const seek = useCallback(
    (to: number) => {
      const v = video.current;
      if (!v || !Number.isFinite(to)) return;
      v.currentTime = Math.max(0, Math.min(to, v.duration || 0));
      setTime(v.currentTime);
    },
    [video]
  );

  // Smooth position while playing; `timeupdate` alone moves in quarter-second steps.
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const step = () => {
      const v = video.current;
      if (v) {
        if (piece && v.currentTime >= piece[1]) v.currentTime = piece[0];
        setTime(v.currentTime);
      }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing, piece, video]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.defaultPrevented || document.querySelector('.menu') || el instanceof HTMLInputElement || el.getAttribute('role') === 'slider') return;
      if (e.key === ' ' && !(el instanceof HTMLButtonElement) && el.tagName !== 'SUMMARY') toggle();
      else if (e.key === 'ArrowLeft') seek(video.current!.currentTime - 5);
      else if (e.key === 'ArrowRight') seek(video.current!.currentTime + 5);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, seek, video]);

  // Escape first leaves the scissors; the next one closes the clip.
  const cutting = piece !== null;
  useEffect(() => {
    if (!cutting) return;
    const leave = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.menu') || document.fullscreenElement) return;
      e.preventDefault();
      setPiece(null);
      // The handle that had the focus is about to go.
      frame.current?.querySelector<HTMLElement>('[data-testid=trim]')?.focus();
    };
    window.addEventListener('keydown', leave, true);
    return () => window.removeEventListener('keydown', leave, true);
  }, [cutting]);

  const sound = item.format === 'mp3';
  return (
    <div className="player" ref={frame} data-sound={sound}>
      <div className="player-screen" onClick={toggle}>
        <video
          ref={video}
          src={src}
          poster={poster}
          autoPlay
          loop={!piece}
          playsInline
          data-testid="player"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setLength(e.currentTarget.duration)}
          onError={onMissing}
        />
        {sound && <strong>{item.title}</strong>}
      </div>
      <div className="player-controls">
        <IconButton label={playing ? t.pause : t.play} data-testid="play" onClick={toggle}>
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </IconButton>
        <Timeline length={length} time={time} piece={piece} onSeek={seek} onPiece={(p, moved) => { setPiece(p); seek(moved); }} />
        <span className="player-time">
          {clock(time)} / {clock(length)}
        </span>
        <IconButton label={muted ? t.unmute : t.mute} onClick={() => video.current && (video.current.muted = !video.current.muted)}>
          {muted ? <VolumeX /> : <Volume2 />}
        </IconButton>
        <IconButton
          label={t.trim}
          aria-pressed={piece !== null}
          data-testid="trim"
          disabled={length < MIN_PIECE * 2}
          onClick={() => setPiece(piece ? null : [Math.min(time, length * 0.5), Math.min(length, Math.min(time, length * 0.5) + Math.max(MIN_PIECE, length / 3))])}
        >
          <Scissors />
        </IconButton>
        {!sound && (
          <IconButton label={t.fullscreen} onClick={() => void video.current?.requestFullscreen().catch(() => {})}>
            <Maximize />
          </IconButton>
        )}
      </div>
      {piece && (
        <div className="trim-bar" data-testid="trim-bar">
          <span>
            {clock(piece[0])} – {clock(piece[1])}
          </span>
          <Button kind="quiet" onClick={() => setPiece(null)}>{t.cancel}</Button>
          <ActionButton
            phase={phase}
            icon={<Scissors />}
            data-testid="trim-save"
            labels={{ idle: t.trimSave, busy: t.trimSaving, done: t.trimSaved, error: t.trimFailed }}
            onClick={() =>
              void run(async () => {
                const made = await api.trimItem(item.id, piece[0], piece[1]);
                toast(t.trimSaved, { action: { label: t.show, run: () => openClip({ id: made.id }) } });
              })
            }
          />
        </div>
      )}
    </div>
  );
}

function Timeline({ length, time, piece, onSeek, onPiece }: { length: number; time: number; piece: [number, number] | null; onSeek: (to: number) => void; onPiece: (piece: [number, number], moved: number) => void }) {
  const { t } = useVault();
  const track = useRef<HTMLDivElement>(null);
  const grabbed = useRef<'seek' | 0 | 1 | null>(null);
  const share = (seconds: number) => (length > 0 ? Math.min(1, Math.max(0, seconds / length)) : 0);
  const at = (e: React.PointerEvent) => {
    const r = track.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * length;
  };
  const movePiece = (side: 0 | 1, to: number) => {
    if (!piece) return;
    const next: [number, number] = [...piece];
    next[side] = side === 0 ? Math.max(0, Math.min(to, piece[1] - MIN_PIECE)) : Math.min(length, Math.max(to, piece[0] + MIN_PIECE));
    onPiece(next, side === 0 ? next[0] : Math.max(next[0], next[1] - 0.05));
  };
  const drag = (e: React.PointerEvent) => {
    if (grabbed.current === null) return;
    if (grabbed.current === 'seek') onSeek(at(e));
    else movePiece(grabbed.current, at(e));
  };
  const handle = (side: 0 | 1) => (
    <button
      type="button"
      className="trim-handle"
      role="slider"
      aria-label={side === 0 ? t.trimStart : t.trimEnd}
      aria-valuemin={0}
      aria-valuemax={Math.round(length * 10) / 10}
      aria-valuenow={Math.round(piece![side] * 10) / 10}
      aria-valuetext={clock(piece![side])}
      data-testid={side === 0 ? 'trim-start' : 'trim-end'}
      style={{ left: `${share(piece![side]) * 100}%` }}
      onPointerDown={(e) => {
        e.stopPropagation();
        grabbed.current = side;
        track.current!.setPointerCapture(e.pointerId);
      }}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0;
        if (!step) return;
        e.preventDefault();
        movePiece(side, piece![side] + step * (e.shiftKey ? 10 : 1));
      }}
    />
  );
  return (
    <div
      className="timeline"
      ref={track}
      onPointerDown={(e) => {
        grabbed.current = 'seek';
        e.currentTarget.setPointerCapture(e.pointerId);
        onSeek(at(e));
      }}
      onPointerMove={drag}
      onPointerUp={() => (grabbed.current = null)}
      onPointerCancel={() => (grabbed.current = null)}
    >
      <div className="timeline-track">
        <div className="timeline-played" style={{ transform: `scaleX(${share(time)})` }} />
        {piece && <div className="timeline-piece" style={{ left: `${share(piece[0]) * 100}%`, right: `${(1 - share(piece[1])) * 100}%` }} />}
      </div>
      <div className="timeline-head" style={{ transform: `translateX(${share(time) * 100}%)` }} />
      <input type="range" min={0} max={length || 0} step={0.1} value={time} aria-label={t.position} aria-valuetext={clock(time)} onChange={(e) => onSeek(Number(e.target.value))} />
      {piece && handle(0)}
      {piece && handle(1)}
    </div>
  );
}
