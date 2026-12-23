import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppInfo, AppSettings, BrowseSite, BrowseState, Creator, DownloadFormat, DownloadJob, LibraryItem, LicenseState, PhoneState } from '../shared/types';
import type { Lang } from './lib/format';
import { STRINGS, type Strings } from './lib/strings';
import type { Toast } from './ui/Toasts';

export const api = window.vaultclip;
export const isMac = api.platform === 'darwin';
export const INBOX = 'Inbox';

export type View =
  | { name: 'archive'; collection?: string; favorites?: boolean }
  | { name: 'downloads' }
  | { name: 'browse'; site?: BrowseSite }
  | { name: 'follow'; link?: string }
  | { name: 'phone' }
  | { name: 'settings'; section?: string };

export interface OpenClip {
  id: string;
  /** Where it was pressed, so the clip can grow out of that spot. */
  from?: DOMRect;
  /** The clips as they stood on screen: what "next" and "previous" mean. */
  order?: readonly string[];
}

export interface Vault {
  t: Strings;
  lang: Lang;
  settings: AppSettings;
  info: AppInfo;
  /** null until the archive has been read. */
  library: LibraryItem[] | null;
  jobs: DownloadJob[];
  creators: Creator[];
  browse: BrowseState;
  phone: PhoneState;
  license: LicenseState;
  view: View;
  go: (view: View) => void;
  query: string;
  setQuery: (query: string) => void;
  clip: OpenClip | null;
  openClip: (clip: OpenClip | null) => void;
  toasts: Toast[];
  toast: (text: string, options?: Omit<Toast, 'id' | 'text'>) => void;
  closeToast: (id: number) => void;
  update: (patch: Partial<AppSettings>) => Promise<void>;
  setLicense: (license: LicenseState) => void;
  collectionName: (name: string) => string;
  thumb: (item: Pick<LibraryItem, 'id' | 'thumbnailPath'>) => string | null;
  media: (id: string) => string;
  save: (url: string, format?: DownloadFormat) => Promise<DownloadJob>;
  moveItems: (items: readonly LibraryItem[], collection: string) => Promise<void>;
  removeItems: (ids: string[], deleteFiles: boolean) => Promise<void>;
}

const Context = createContext<Vault | null>(null);

export function useVault(): Vault {
  const vault = useContext(Context);
  if (!vault) throw new Error('useVault outside VaultProvider');
  return vault;
}

interface Loaded {
  settings: AppSettings;
  info: AppInfo;
  creators: Creator[];
  browse: BrowseState;
  phone: PhoneState;
  license: LicenseState;
}

async function load(): Promise<Loaded> {
  const [settings, creators, browse, phone, license] = await Promise.all([
    api.getSettings(),
    api.getCreators(),
    api.browse.state(),
    api.phone.state(),
    api.license.state()
  ]);
  // The local media server opens its port while the window loads.
  let info = await api.getInfo();
  for (let i = 0; i < 20 && info.mediaBase.endsWith(':0'); i += 1) {
    await new Promise((done) => setTimeout(done, 100));
    info = await api.getInfo();
  }
  return { settings, info, creators, browse, phone, license };
}

export function VaultProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [library, setLibrary] = useState<LibraryItem[] | null>(null);
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [view, setView] = useState<View>({ name: 'archive' });
  const [query, setQuery] = useState('');
  const [clip, setClip] = useState<OpenClip | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextToast = useRef(1);
  const latest = useRef(loaded);
  latest.current = loaded;

  useEffect(() => {
    const patch = (part: Partial<Loaded>) => setLoaded((l) => (l ? { ...l, ...part } : l));
    const offs = [
      api.onSettings((settings) => patch({ settings })),
      api.onCreators((creators) => patch({ creators })),
      api.onBrowse((browse) => patch({ browse })),
      api.onPhone((phone) => patch({ phone })),
      api.onUpdate((update) => setLoaded((l) => (l ? { ...l, info: { ...l.info, update } } : l))),
      api.onLibrary(setLibrary),
      api.onJobs(setJobs)
    ];
    void load().then(setLoaded);
    void api.getLibrary().then(setLibrary);
    void api.getJobs().then(setJobs);
    return () => offs.forEach((off) => off());
  }, []);

  const go = useCallback((next: View) => {
    setView(next);
    setClip(null);
    if (next.name !== 'archive') setQuery('');
  }, []);

  const toast = useCallback((text: string, options: Omit<Toast, 'id' | 'text'> = {}) => {
    setToasts((list) => [...list.filter((x) => x.text !== text).slice(-2), { id: nextToast.current++, text, ...options }]);
  }, []);
  const closeToast = useCallback((id: number) => setToasts((list) => list.filter((x) => x.id !== id)), []);
  const update = useCallback(async (patch: Partial<AppSettings>) => {
    // Shown at once; what the main process accepted arrives through onSettings.
    setLoaded((l) => (l ? { ...l, settings: { ...l.settings, ...patch } } : l));
    const settings = await api.updateSettings(patch);
    setLoaded((l) => (l ? { ...l, settings } : l));
  }, []);

  const lang = loaded?.settings.language ?? 'tr';
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const vault = useMemo<Vault | null>(() => {
    if (!loaded) return null;
    const { settings, info } = loaded;
    const t = STRINGS[lang];
    const collectionName = (name: string) => (name === INBOX ? t.inbox : name);
    const token = encodeURIComponent(info.mediaToken);
    return {
      ...loaded,
      t,
      lang,
      library,
      jobs,
      view,
      go,
      query,
      setQuery,
      clip,
      openClip: setClip,
      toasts,
      toast,
      closeToast,
      update,
      setLicense: (license) => setLoaded((l) => (l ? { ...l, license } : l)),
      collectionName,
      thumb: (item) => (item.thumbnailPath ? `${info.mediaBase}/thumb?id=${encodeURIComponent(item.id)}&token=${token}` : null),
      media: (id) => `${info.mediaBase}/media?id=${encodeURIComponent(id)}&token=${token}`,
      save: (url, format) => api.enqueue({ url, format }),
      moveItems: async (items, collection) => {
        const chosen = items.filter((item) => item.collection !== collection);
        if (chosen.length === 0) return;
        const kept = await api.updateItems(chosen.map((item) => item.id), { collection });
        if (kept.length > 0) toast(t.notMoved(kept.length), { problem: true });
        const moving = chosen.filter((item) => !kept.includes(item.id));
        if (moving.length === 0) return;
        const name = collectionName(collection);
        const creators = new Set(moving.map((item) => item.creatorHandle));
        const [creator] = creators;
        const covered = settings.rules.some((r) => r.match.toLowerCase() === creator?.toLowerCase());
        if (creators.size === 1 && creator && creator !== 'unknown' && collection !== INBOX && !covered) {
          toast(t.ruleOffer(creator, name), {
            action: {
              label: t.ruleAccept,
              run: () => {
                // The rules of this moment: another offer may have been accepted since this one appeared.
                const rules = latest.current?.settings.rules ?? settings.rules;
                const match = creator.startsWith('@') ? creator : `@${creator}`;
                void update({ rules: [...rules.filter((r) => r.match.toLowerCase() !== match.toLowerCase()), { id: crypto.randomUUID(), match, collection }] }).then(() => toast(t.ruleAdded(creator, name)));
              }
            }
          });
        } else toast(t.moved(moving.length, name));
      },
      removeItems: async (ids, deleteFiles) => {
        const kept = await api.removeItems(ids, deleteFiles);
        const gone = ids.length - kept.length;
        if (gone > 0) toast(deleteFiles ? t.trashed(gone, isMac) : t.removed(gone));
        if (kept.length > 0) toast(t.notRemoved(kept.length), { problem: true });
      }
    };
  }, [loaded, lang, library, jobs, view, go, query, clip, toasts, toast, closeToast, update]);

  return vault ? <Context.Provider value={vault}>{children}</Context.Provider> : <div className="boot" />;
}
