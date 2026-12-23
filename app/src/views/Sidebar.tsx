import { ArrowDownToLine, ArrowUpRight, Compass, Ellipsis, Folder, Heart, LayoutGrid, Plus, Settings2, Smartphone, UserRoundPlus } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { draggedIds } from '../lib/drag';
import { isActive } from '../lib/format';
import { useGlide } from '../lib/motion';
import { api, INBOX, isMac, useVault, type View } from '../state';
import { HoldButton, IconButton } from '../ui/controls';
import { Mark } from '../ui/Mark';
import { Popover } from '../ui/Popover';

export function Sidebar() {
  const { t, view, go, library, jobs, settings, collectionName, info, creators } = useVault();
  const box = useRef<HTMLElement>(null);
  const activeKey = view.name === 'archive' ? `archive:${view.favorites ? '*' : (view.collection ?? '')}` : view.name;
  const pill = useGlide(box, `${activeKey}|${settings.collections.join()}|${settings.language}`);
  const [adding, setAdding] = useState(false);

  const counts = useMemo(() => {
    const byName = new Map<string, number>();
    let favorites = 0;
    for (const item of library ?? []) {
      byName.set(item.collection, (byName.get(item.collection) ?? 0) + 1);
      if (item.favorite) favorites += 1;
    }
    return { byName, favorites };
  }, [library]);
  const running = jobs.filter(isActive).length;
  // A clip can sit in a collection that was never listed (older versions, the extension).
  const names = [...new Set([...settings.collections, ...counts.byName.keys()])];

  const item = (key: string, to: View, icon: ReactNode, label: string, badge?: ReactNode) => (
    <button key={key} type="button" className="nav-item" data-on={activeKey === key} aria-current={activeKey === key ? 'page' : undefined} data-testid={`nav-${key.replace(/:.*/, key === 'archive:*' ? '-favorites' : '')}`} onClick={() => go(to)}>
      {icon}
      <span>{label}</span>
      {badge}
    </button>
  );
  const count = (value: number) => (value > 0 ? <small>{value.toLocaleString(settings.language)}</small> : null);

  return (
    <aside className="sidebar" ref={box as React.RefObject<HTMLElement>}>
      <div className="sidebar-top">
        {!isMac && (
          <>
            <Mark size={24} />
            <strong>VaultClip</strong>
          </>
        )}
      </div>
      <span className="glide" ref={pill} aria-hidden="true" />
      <nav aria-label="VaultClip">
        {item('archive:', { name: 'archive' }, <LayoutGrid />, t.archive, count(library?.length ?? 0))}
        {item('downloads', { name: 'downloads' }, <ArrowDownToLine />, t.downloads, running > 0 ? <small className="badge" data-testid="running">{running}</small> : null)}
        {item('browse', { name: 'browse' }, <Compass />, t.browse)}
        {item('follow', { name: 'follow' }, <UserRoundPlus />, t.follow, count(creators.length))}
        {item('phone', { name: 'phone' }, <Smartphone />, t.phone)}
      </nav>
      <div className="sidebar-head">
        <h2>{t.collections}</h2>
        <IconButton label={t.newCollection} data-testid="new-collection" onClick={() => setAdding(true)}>
          <Plus />
        </IconButton>
      </div>
      <nav className="collections" aria-label={t.collections}>
        {item('archive:*', { name: 'archive', favorites: true }, <Heart />, t.favorites, count(counts.favorites))}
        {names.map((name) => (
          <CollectionRow key={name} name={name} label={collectionName(name)} active={activeKey === `archive:${name}`} badge={count(counts.byName.get(name) ?? 0)} />
        ))}
        {adding && (
          <NameField
            initial=""
            taken={names}
            onDone={async (name) => {
              setAdding(false);
              if (name) await api.updateSettings({ collections: [...settings.collections, name] });
            }}
          />
        )}
      </nav>
      <div className="sidebar-foot">
        {info.update && (
          <button type="button" className="nav-item nav-update" onClick={() => api.openExternal(info.update!.url)}>
            <ArrowUpRight />
            <span>{t.updateReady(info.update.version)}</span>
          </button>
        )}
        {item('settings', { name: 'settings' }, <Settings2 />, t.settings)}
      </div>
    </aside>
  );
}

function CollectionRow({ name, label, active, badge }: { name: string; label: string; active: boolean; badge: ReactNode }) {
  const { t, go, view, library, moveItems, settings } = useVault();
  const [over, setOver] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const accepts = (e: React.DragEvent) => {
    if (draggedIds().length === 0) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOver(true);
  };

  if (renaming) {
    return (
      <NameField
        initial={name}
        taken={settings.collections.filter((c) => c !== name)}
        onDone={async (next) => {
          setRenaming(false);
          if (next && next !== name && (await api.renameCollection(name, next)) && view.name === 'archive' && view.collection === name) go({ name: 'archive', collection: next });
        }}
      />
    );
  }
  return (
    <div
      className="nav-row"
      data-over={over}
      onDragEnter={accepts}
      onDragOver={accepts}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const ids = new Set(draggedIds());
        void moveItems((library ?? []).filter((item) => ids.has(item.id)), name);
      }}
    >
      <button type="button" className="nav-item" data-on={active} aria-current={active ? 'page' : undefined} data-testid="collection" data-name={name} title={label} onClick={() => go({ name: 'archive', collection: name })}>
        <Folder />
        <span>{label}</span>
        {badge}
      </button>
      {name !== INBOX && (
        <Popover
          label={t.moreFor(label)}
          trigger={(props) => (
            <button type="button" className="nav-more" aria-label={t.moreFor(label)} data-testid="collection-more" {...props}>
              <Ellipsis />
            </button>
          )}
          items={[{ label: t.rename, onSelect: () => setRenaming(true), testId: 'collection-rename' }]}
          footer={(close) => (
            <div className="menu-hold">
              <HoldButton
                label={t.removeCollection}
                testId="collection-remove"
                onConfirm={() => {
                  close();
                  void api.removeCollection(name).then(() => active && go({ name: 'archive' }));
                }}
              />
              <small>{t.removeCollectionHint}</small>
            </div>
          )}
        />
      )}
    </div>
  );
}

function NameField({ initial, taken, onDone }: { initial: string; taken: readonly string[]; onDone: (name: string | null) => void }) {
  const { t } = useVault();
  const [value, setValue] = useState(initial);
  const clash = taken.some((c) => c.toLocaleLowerCase('tr') === value.trim().toLocaleLowerCase('tr')) || value.trim().toLocaleLowerCase('tr') === t.inbox.toLocaleLowerCase('tr');
  const finish = (keep: boolean) => onDone(keep && value.trim() && !clash ? value.trim() : null);
  return (
    <form
      className="nav-field"
      onSubmit={(e) => {
        e.preventDefault();
        if (!clash) finish(true);
      }}
    >
      <Folder />
      <input
        autoFocus
        maxLength={60}
        value={value}
        placeholder={t.collectionName}
        aria-label={t.collectionName}
        aria-invalid={clash}
        data-testid="collection-name"
        onChange={(e) => setValue(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => finish(true)}
        onKeyDown={(e) => e.key === 'Escape' && finish(false)}
      />
      {clash && <small role="alert">{t.nameTaken}</small>}
    </form>
  );
}
