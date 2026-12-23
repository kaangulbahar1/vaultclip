import { Ellipsis, RefreshCw, UserRoundPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Creator } from '../../shared/types';
import { ago, PLATFORM_NAMES } from '../lib/format';
import { api, useVault } from '../state';
import { ActionButton, Button, HoldButton, Segmented, Select, usePhase } from '../ui/controls';
import { Popover } from '../ui/Popover';

type Backfill = '0' | '10' | '30';

export function FollowView({ link }: { link?: string }) {
  const { t, creators, settings, collectionName, go } = useVault();
  const [value, setValue] = useState(link ?? '');
  const [backfill, setBackfill] = useState<Backfill>('0');
  const [collection, setCollection] = useState(settings.defaultCollection);
  const [problem, setProblem] = useState('');
  const [phase, run] = usePhase();
  const collections = settings.collections.map((c) => ({ value: c, label: collectionName(c) }));
  // A profile link pasted into the box at the top while this view is open.
  useEffect(() => {
    if (link) setValue(link);
  }, [link]);

  return (
    <section className="page follow" aria-label={t.follow}>
      <h1>{t.followTitle}</h1>
      <form
        className="follow-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim() || phase === 'busy') return;
          void run(async () => {
            const result = await api.addCreator(value, { collection, backfill: Number(backfill) });
            setProblem(result.ok ? '' : t.profileProblem[result.problem]);
            if (result.ok) setValue('');
            return result.ok;
          });
        }}
      >
        <div className="follow-line">
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={value}
            placeholder={t.followField}
            aria-label={t.followField}
            aria-invalid={problem !== ''}
            aria-describedby="follow-problem"
            data-testid="follow-link"
            onChange={(e) => {
              setValue(e.target.value);
              setProblem('');
            }}
          />
          <ActionButton
            type="submit"
            magnetic
            phase={phase}
            icon={<UserRoundPlus />}
            data-testid="follow-add"
            disabled={!value.trim()}
            labels={{ idle: t.followButton, busy: t.saving, done: t.added, error: t.followButton }}
          />
        </div>
        <p className="form-problem" id="follow-problem" role="alert" data-testid="follow-problem">
          {problem}
        </p>
        <div className="follow-options">
          <label>
            <span>{t.followOlder}</span>
            <Segmented
              label={t.followOlder}
              value={backfill}
              onChange={setBackfill}
              options={[
                { value: '0', label: t.followNone },
                { value: '10', label: t.followLast(10) },
                { value: '30', label: t.followLast(30) }
              ]}
            />
          </label>
          <label>
            <span>{t.collection}</span>
            <Select label={t.collection} testId="follow-collection" value={collection} onChange={setCollection} options={collections} />
          </label>
        </div>
      </form>
      <div className="list-line">
        <p className="quiet">
          {settings.syncEnabled ? t.followEvery(settings.syncIntervalHours) : t.followPaused}{' '}
          <button type="button" className="link" onClick={() => go({ name: 'settings', section: 'follow' })}>
            {t.change}
          </button>
        </p>
        {creators.length > 1 && (
          <Button kind="quiet" icon={<RefreshCw className={creators.some((c) => c.checking) ? 'spin' : undefined} />} disabled={creators.some((c) => c.checking)} onClick={() => void api.checkAllCreators()}>
            {t.checkAll}
          </Button>
        )}
      </div>
      {creators.length === 0 ? (
        <p className="follow-empty" data-testid="follow-empty">{t.followEmpty}</p>
      ) : (
        <ul className="rows">
          {creators.map((c) => (
            <CreatorRow key={c.id} creator={c} collections={collections} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CreatorRow({ creator, collections }: { creator: Creator; collections: { value: string; label: string }[] }) {
  const { t, lang } = useVault();
  const bad = creator.status !== 'ok' && creator.status !== 'new';
  const name = creator.displayName || creator.handle;
  const state = creator.checking ? t.checking : !creator.enabled ? t.paused : creator.lastCheckedAt ? t.checkedAgo(ago(creator.lastCheckedAt, lang)) : t.neverChecked;
  return (
    <li className="row creator" data-testid="creator" data-status={creator.status} data-enabled={creator.enabled}>
      <span className="row-image row-letter" aria-hidden="true">
        {name.replace(/^@/, '').charAt(0).toLocaleUpperCase(lang)}
      </span>
      <div className="row-text">
        <strong>{name}</strong>
        <small>{name === creator.handle ? PLATFORM_NAMES[creator.platform] : `${creator.handle}, ${PLATFORM_NAMES[creator.platform]}`}</small>
        <span className="row-facts">
          {state}
          {creator.savedCount > 0 && `, ${t.savedSoFar(creator.savedCount)}`}
        </span>
        {bad && !creator.checking && <p className="row-problem">{t.creatorStatus[creator.status as keyof typeof t.creatorStatus]}</p>}
      </div>
      <div className="row-actions">
        <Select
          label={t.collection}
          value={creator.collection}
          onChange={(collection) => void api.updateCreator(creator.id, { collection })}
          options={collections.some((c) => c.value === creator.collection) ? collections : [...collections, { value: creator.collection, label: creator.collection }]}
        />
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={creator.enabled}
          aria-label={`${t.follow}: ${name}`}
          data-testid="creator-switch"
          onClick={() => void api.updateCreator(creator.id, { enabled: !creator.enabled })}
        >
          <span className="knob-lane">
            <span className="knob" />
          </span>
        </button>
        <Popover
          label={t.moreFor(name)}
          trigger={(props) => (
            <button type="button" className="icon-btn" aria-label={t.moreFor(name)} data-testid="creator-more" {...props}>
              <Ellipsis />
            </button>
          )}
          items={[
            { label: t.checkNow, onSelect: () => void api.checkCreator(creator.id), testId: 'creator-check' },
            { label: t.openInBrowser, onSelect: () => void api.openExternal(creator.profileUrl) }
          ]}
          footer={(close) => (
            <div className="menu-hold">
              <HoldButton
                label={t.stopFollowing}
                testId="creator-remove"
                onConfirm={() => {
                  close();
                  void api.removeCreator(creator.id);
                }}
              />
            </div>
          )}
        />
      </div>
    </li>
  );
}
