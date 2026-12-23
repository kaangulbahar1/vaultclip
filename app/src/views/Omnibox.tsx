import { ArrowDownToLine, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { checkLinks, detectPlatform } from '../../shared/links';
import { parseProfileInput } from '../../shared/profiles';
import type { DownloadFormat } from '../../shared/types';
import { useVault } from '../state';
import { ActionButton, IconButton, Select, usePhase } from '../ui/controls';
import { useCover } from '../ui/cover';

type Reading = { kind: 'empty' } | { kind: 'search' } | { kind: 'profile'; link: string } | { kind: 'links'; urls: string[]; problem: string | null };

/** One field for both jobs: links are saved, any other text searches the archive. */
export function useReading(text: string): Reading {
  const { t } = useVault();
  return useMemo(() => {
    const trimmed = text.trim();
    if (!trimmed) return { kind: 'empty' };
    const { checks, hasNonLinkText } = checkLinks(trimmed);
    if (checks.length === 0 || (hasNonLinkText && checks.every((c) => c.status !== 'ok'))) return { kind: 'search' };
    const urls = checks.filter((c) => c.status === 'ok').map((c) => c.url);
    if (urls.length === 0 && checks.length === 1 && parseProfileInput(trimmed).ok) return { kind: 'profile', link: trimmed };
    const bad = checks.find((c) => c.status !== 'ok');
    let problem: string | null = null;
    if (bad) problem = detectPlatform(bad.url) === 'other' ? t.linkUnsupported(new URL(bad.url).hostname) : t.linkNotVideo;
    return { kind: 'links', urls, problem };
  }, [text, t]);
}

export function useSaveLinks(onSaved: () => void) {
  const { save, toast, openClip, t, go } = useVault();
  const [phase, run] = usePhase();
  const saveAll = (urls: string[], format: DownloadFormat) =>
    run(async () => {
      const jobs = [];
      for (const url of urls) jobs.push(await save(url, format));
      const known = jobs.filter((j) => j.status === 'duplicate');
      if (jobs.length === 1 && known.length === 1) {
        const { itemId } = known[0];
        toast(t.already, itemId ? { action: { label: t.show, run: () => { go({ name: 'archive' }); openClip({ id: itemId }); } } } : undefined);
      }
      onSaved();
      return jobs.some((j) => j.status !== 'failed');
    });
  return { phase, saveAll };
}

export function Omnibox({ covered }: { covered: boolean }) {
  const { t, query, setQuery, view, go, settings } = useVault();
  const [links, setLinks] = useState('');
  const [format, setFormat] = useState<DownloadFormat | null>(null);
  const text = links || query;
  const reading = useReading(text);
  const { phase, saveAll } = useSaveLinks(() => setLinks(''));
  const chosen = format ?? settings.defaultFormat;
  const noted = reading.kind === 'profile' || (reading.kind === 'links' && reading.problem !== null);
  useCover(noted);

  const change = (value: string) => {
    const { checks, hasNonLinkText } = checkLinks(value);
    if (checks.length > 0 && !hasNonLinkText) {
      setLinks(value);
      setQuery('');
      return;
    }
    setLinks('');
    if (value.trim() && view.name !== 'archive') go({ name: 'archive' });
    setQuery(value);
  };

  return (
    <header className="topbar" inert={covered}>
      <form
        className="omnibox"
        role="search"
        data-reading={reading.kind}
        onSubmit={(e) => {
          e.preventDefault();
          if (reading.kind === 'links' && reading.urls.length > 0 && phase !== 'busy') void saveAll(reading.urls, chosen);
        }}
      >
        <Search className="omnibox-icon" />
        <input
          id="omnibox"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder={t.omnibox}
          aria-label={t.omnibox}
          aria-describedby="omnibox-note"
          value={text}
          onChange={(e) => change(e.target.value)}
          onPaste={(e) => {
            // A pasted link needs no second press.
            const pasted = e.clipboardData.getData('text');
            const { checks, hasNonLinkText } = checkLinks(pasted);
            if (text.trim() || hasNonLinkText || checks.length === 0 || checks.some((c) => c.status !== 'ok')) return;
            e.preventDefault();
            setLinks(pasted.trim());
            void saveAll(checks.map((c) => c.url), chosen);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            if (text) change('');
            else e.currentTarget.blur();
          }}
        />
        {text && phase === 'idle' && (
          <IconButton label={t.clear} className="omnibox-clear" onClick={() => change('')}>
            <X />
          </IconButton>
        )}
        {(reading.kind === 'links' || phase !== 'idle') && (
          <>
            <Select
              label={t.format}
              testId="format"
              value={chosen}
              onChange={setFormat}
              options={[
                { value: 'mp4', label: t.video },
                { value: 'mp3', label: t.sound },
                { value: 'gif', label: t.gif }
              ]}
            />
            <ActionButton
              type="submit"
              phase={phase}
              data-testid="save"
              icon={<ArrowDownToLine />}
              disabled={reading.kind !== 'links' || reading.urls.length === 0}
              labels={{ idle: reading.kind === 'links' && reading.urls.length > 1 ? t.saveMany(reading.urls.length) : t.save, busy: t.saving, done: t.added, error: t.failed }}
            />
          </>
        )}
      </form>
      <div id="omnibox-note" className="omnibox-note" role="status">
        {reading.kind === 'links' && reading.problem && <p data-testid="link-problem">{reading.problem}</p>}
        {reading.kind === 'profile' && (
          <p>
            {t.linkProfile}{' '}
            <button
              type="button"
              className="link"
              onClick={() => {
                go({ name: 'follow', link: reading.link });
                setLinks('');
              }}
            >
              {t.followThis}
            </button>
          </p>
        )}
      </div>
    </header>
  );
}
