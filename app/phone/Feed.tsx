import { ArrowDownToLine, Check, ExternalLink, LoaderCircle, Music, Play, TriangleAlert, VolumeX, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PhoneClip } from '../shared/types';
import { longDate } from '../src/lib/format';
import { calm } from '../src/lib/motion';
import { HeartButton, IconButton, usePhase } from '../src/ui/controls';
import { mediaUrl, thumbUrl } from './api';
import { saveToPhone } from './shell';
import type { Strings } from './strings';

interface Common {
  t: Strings;
  lang: 'tr' | 'en';
  onFavorite: (clip: PhoneClip) => void;
}

/** The archive as a full-screen reel: swipe up for the next clip. */
export function Feed({ clips, start, onClose, onNear, onSeen, ...common }: Common & { clips: PhoneClip[]; start: number; onClose: () => void; onNear: () => void; onSeen: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(start);
  const [muted, setMuted] = useState(false);

  useLayoutEffect(() => {
    const el = box.current!;
    el.scrollTop = start * el.clientHeight;
    el.focus({ preventScroll: true });
  }, [start]);

  // The page behind is out of reach while the reel covers it.
  useLayoutEffect(() => {
    const root = document.getElementById('root')!;
    root.inert = true;
    return () => {
      root.inert = false;
    };
  }, []);

  // The page leans with the speed of the swipe and comes to rest upright.
  useEffect(() => {
    const el = box.current!;
    let last = el.scrollTop;
    let at = performance.now();
    let tilt = 0;
    let frame = 0;
    const settle = () => {
      tilt *= 0.86;
      if (Math.abs(tilt) < 0.05) tilt = 0;
      el.style.setProperty('--tilt', `${tilt.toFixed(2)}deg`);
      frame = tilt ? requestAnimationFrame(settle) : 0;
    };
    const scrolled = () => {
      const now = performance.now();
      const speed = (el.scrollTop - last) / Math.max(1, now - at);
      last = el.scrollTop;
      at = now;
      const next = Math.round(el.scrollTop / el.clientHeight);
      setIndex((old) => (old === next ? old : next));
      if (calm()) return;
      tilt = Math.max(-7, Math.min(7, tilt * 0.6 + speed * 2.2));
      if (!frame) frame = requestAnimationFrame(settle);
    };
    el.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      el.removeEventListener('scroll', scrolled);
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (index >= clips.length - 4) onNear();
  }, [index, clips.length, onNear]);
  const current = clips[index]?.id;
  useEffect(() => {
    if (current) onSeen(current);
    // A control of the clip before went out of reach with it; the keyboard stays in the reel.
    if (!box.current!.contains(document.activeElement)) box.current!.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  return (
    <div
      className="feed"
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={clips[index]?.title}
      data-testid="feed"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        const step = e.target instanceof HTMLInputElement ? 0 : e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        box.current!.scrollTo({ top: (index + step) * box.current!.clientHeight, behavior: calm() ? 'auto' : 'smooth' });
      }}
    >
      {clips.map((clip, i) => (
        <section className="feed-page" key={clip.id} data-id={clip.id} aria-hidden={i !== index} inert={i !== index}>
          {Math.abs(i - index) <= 1 && <Page clip={clip} active={i === index} muted={muted} setMuted={setMuted} {...common} />}
        </section>
      ))}
      <IconButton className="feed-close" label={common.t.close} onClick={onClose} data-testid="feed-close">
        <X />
      </IconButton>
    </div>
  );
}

function Page({ clip, active, muted, setMuted, t, lang, onFavorite }: Common & { clip: PhoneClip; active: boolean; muted: boolean; setMuted: (on: boolean) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);
  const [missing, setMissing] = useState(false);
  const [time, setTime] = useState({ now: 0, all: clip.duration ?? 0 });
  const [phase, run] = usePhase();
  const [kept, setKept] = useState(false);
  const isImage = clip.format === 'gif';

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!active) {
      el.pause();
      el.currentTime = 0;
      return;
    }
    setPaused(false);
    el.play().catch((err: DOMException) => {
      // Phones let a page start with sound only right after a touch.
      if (err.name !== 'NotAllowedError') return;
      setMuted(true);
      el.muted = true;
      el.play().catch(() => setPaused(true));
    });
  }, [active, setMuted]);

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => {});
    else el.pause();
  };

  return (
    <>
      <div className="feed-stage">
        {clip.thumb && !missing && <img className="feed-still" src={thumbUrl(clip.id)} alt="" />}
        {isImage ? (
          <img className="feed-media" src={mediaUrl(clip.id)} alt={clip.title} onError={() => setMissing(true)} data-testid="feed-image" />
        ) : (
          <video
            ref={video}
            className="feed-media"
            src={mediaUrl(clip.id)}
            playsInline
            loop
            muted={muted}
            preload={active ? 'auto' : 'metadata'}
            data-testid={active ? 'feed-video' : undefined}
            onPlay={() => setPaused(false)}
            onPause={() => active && setPaused(true)}
            onError={() => setMissing(true)}
            onTimeUpdate={(e) => setTime({ now: e.currentTarget.currentTime, all: e.currentTarget.duration || clip.duration || 0 })}
          />
        )}
        {clip.format === 'mp3' && !missing && <Music className="feed-note" aria-hidden="true" />}
        {!isImage && !missing && (
          <button type="button" className="feed-tap" aria-label={paused ? t.play : t.pause} onClick={toggle} data-testid="feed-tap">
            {paused && <Play fill="currentColor" />}
          </button>
        )}
        {missing && (
          <p className="feed-missing" role="status">
            <TriangleAlert /> {t.missing}
          </p>
        )}
      </div>
      <div className="feed-side">
        <HeartButton on={clip.favorite} onChange={() => onFavorite(clip)} labels={{ on: t.unlike, off: t.like }} testId="feed-heart" />
        <button
          type="button"
          className="feed-act"
          data-testid="feed-save"
          data-phase={phase}
          disabled={missing}
          aria-label={phase === 'busy' ? t.saving : phase === 'error' ? t.again : kept ? t.saved : t.save}
          onClick={() =>
            phase !== 'busy' &&
            void run(async () => {
              const ok = await saveToPhone(clip.id, clip.title, clip.format);
              setKept(ok === true);
              return ok;
            })
          }
        >
          <span className="action-face" key={`${phase}${kept}`}>
            {phase === 'busy' ? <LoaderCircle className="spin" /> : phase === 'error' ? <TriangleAlert /> : kept ? <Check /> : <ArrowDownToLine />}
          </span>
        </button>
        <a className="feed-act" href={clip.url} target="_blank" rel="noreferrer" aria-label={t.original}>
          <ExternalLink />
        </a>
      </div>
      <div className="feed-words">
        {muted && active && !isImage && !missing && (
          <button type="button" className="feed-sound" data-testid="feed-sound" onClick={() => setMuted(false)}>
            <VolumeX /> {t.sound}
          </button>
        )}
        <strong>{clip.creatorHandle}</strong>
        <p>{clip.title}</p>
        <small>
          {clip.collection === 'Inbox' ? t.inbox : clip.collection}, {longDate(clip.downloadedAt, lang)}
        </small>
        {!isImage && time.all > 0 && (
          <input
            type="range"
            className="feed-seek"
            aria-label={t.position}
            min={0}
            max={time.all}
            step={0.1}
            value={Math.min(time.now, time.all)}
            style={{ '--at': `${(time.now / time.all) * 100}%` } as React.CSSProperties}
            onChange={(e) => {
              if (video.current) video.current.currentTime = Number(e.target.value);
            }}
          />
        )}
      </div>
    </>
  );
}
