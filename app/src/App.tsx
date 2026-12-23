import { useEffect, useRef } from 'react';
import { api, isMac, useVault, VaultProvider, type View } from './state';
import { Toasts } from './ui/Toasts';
import { ArchiveView } from './views/Archive';
import { BrowseView } from './views/Browse';
import { ClipView } from './views/Clip';
import { DownloadsView } from './views/Downloads';
import { FollowView } from './views/Follow';
import { Omnibox } from './views/Omnibox';
import { PhoneView } from './views/Phone';
import { SettingsView } from './views/Settings';
import { Sidebar } from './views/Sidebar';

function Shell() {
  const { view, go, openClip, clip, library, toasts, closeToast, t } = useVault();

  useEffect(
    () =>
      api.onCommand((command) => {
        if (command === 'search') {
          // An open clip covers the box.
          openClip(null);
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#omnibox')?.focus());
          return;
        }
        go({ name: command } as View);
      }),
    [go, openClip]
  );
  useEffect(
    () =>
      api.onOpenItem((id) => {
        go({ name: 'archive' });
        openClip({ id });
      }),
    [go, openClip]
  );

  const opened = clip && library?.find((item) => item.id === clip.id);
  const openedId = opened ? opened.id : null;
  // Closing a clip gives the keyboard back to where it was: the clip on the wall.
  const before = useRef<string | null>(null);
  useEffect(() => {
    if (before.current && !openedId && document.activeElement === document.body) {
      document.querySelector<HTMLElement>(`.clip[data-id="${CSS.escape(before.current)}"] .clip-open`)?.focus({ preventScroll: true });
    }
    before.current = openedId;
  }, [openedId]);
  return (
    <div className="shell" data-mac={isMac} data-toasts={toasts.length > 0}>
      <Sidebar />
      <main className="main">
        <Omnibox covered={Boolean(opened)} />
        <div className="stage" key={view.name} data-view={view.name} inert={Boolean(opened)}>
          {view.name === 'archive' && <ArchiveView view={view} />}
          {view.name === 'downloads' && <DownloadsView />}
          {view.name === 'browse' && <BrowseView site={view.site} />}
          {view.name === 'follow' && <FollowView link={view.link} />}
          {view.name === 'phone' && <PhoneView />}
          {view.name === 'settings' && <SettingsView section={view.section} />}
        </div>
        {opened && <ClipView item={opened} from={clip.from} order={clip.order} />}
      </main>
      <Toasts toasts={toasts} close={closeToast} label={t.notifications_region} closeLabel={t.close} />
    </div>
  );
}

export function App() {
  return (
    <VaultProvider>
      <Shell />
    </VaultProvider>
  );
}
