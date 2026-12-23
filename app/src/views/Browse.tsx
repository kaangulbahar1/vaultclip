import { ArrowLeft, ArrowRight, ArrowUpRight, LogOut, RotateCw } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { BrowseSite } from '../../shared/types';
import { api, useVault } from '../state';
import { Button, IconButton, Segmented } from '../ui/controls';
import { useCovered } from '../ui/cover';

const SITES: { value: BrowseSite; label: string }[] = [
  { value: 'x', label: 'X' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'tiktok', label: 'TikTok' }
];

export function BrowseView({ site }: { site?: BrowseSite }) {
  const { t, browse } = useVault();
  const hole = useRef<HTMLDivElement>(null);
  const covered = useCovered();
  const open = browse.site !== null && !browse.error;

  useEffect(() => {
    if (site) void api.browse.open(site);
  }, [site]);

  // The site itself is drawn by the main process over this empty box, so it has to know where the box is.
  useEffect(() => {
    const el = hole.current;
    if (!el || !open || covered) {
      api.browse.place(false);
      return;
    }
    const place = () => {
      const r = el.getBoundingClientRect();
      api.browse.place(true, { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) });
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    window.addEventListener('resize', place);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', place);
      api.browse.place(false);
    };
  }, [open, covered]);

  if (!browse.site) {
    return (
      <section className="page browse-start" aria-label={t.browse} data-testid="browse-start">
        <h1>{t.browse}</h1>
        <p>{t.browseIntro}</p>
        <div className="site-doors">
          {SITES.map((s) => (
            <button key={s.value} type="button" className="site-door" data-testid={`browse-${s.value}`} onClick={() => void api.browse.open(s.value)}>
              <strong>{s.label}</strong>
              <small>{browse.signedIn.includes(s.value) ? t.signedIn : t.signedOut}</small>
            </button>
          ))}
        </div>
        <p className="quiet">{t.browsePrivacy}</p>
      </section>
    );
  }
  const name = SITES.find((s) => s.value === browse.site)!.label;
  return (
    <section className="browse" aria-label={t.browse}>
      <div className="browse-bar">
        <IconButton label={t.back} disabled={!browse.canGoBack} onClick={() => void api.browse.back()}>
          <ArrowLeft />
        </IconButton>
        <IconButton label={t.forward} disabled={!browse.canGoForward} onClick={() => void api.browse.forward()}>
          <ArrowRight />
        </IconButton>
        <IconButton label={t.reload} data-testid="browse-reload" onClick={() => void api.browse.reload()}>
          <RotateCw className={browse.loading ? 'spin' : undefined} />
        </IconButton>
        <Segmented label={t.browse} testId="browse-site" value={browse.site} options={SITES} onChange={(s) => void api.browse.open(s)} />
        <span className="spacer" />
        {browse.signedIn.includes(browse.site) && (
          <Button kind="quiet" icon={<LogOut />} onClick={() => void api.browse.signOut(browse.site!)}>
            {t.signOut(name)}
          </Button>
        )}
        <IconButton label={t.openInBrowser} onClick={() => void api.openExternal(browse.url)}>
          <ArrowUpRight />
        </IconButton>
      </div>
      <div className="browse-page" ref={hole} data-testid="browse-page">
        {browse.error && (
          <div className="empty" data-testid="browse-error">
            <h2>{t.pageFailed}</h2>
            <p>{t.pageFailedText}</p>
            <Button kind="primary" icon={<RotateCw />} onClick={() => void api.browse.reload()}>
              {t.reload}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
