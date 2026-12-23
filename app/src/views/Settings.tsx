import { FolderOpen, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AppSettings, CookiesBrowser, EngineStatus, OrganizationPreset, StorageInfo, VideoQuality } from '../../shared/types';
import { bytes } from '../lib/format';
import { api, isMac, useVault } from '../state';
import { ActionButton, Button, HoldButton, IconButton, Segmented, Select, Switch, usePhase } from '../ui/controls';

const REPO = 'https://github.com/kaangulbahar1/vaultclip';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="settings-section" id={`settings-${id}`} aria-labelledby={`settings-${id}-title`}>
      <h2 id={`settings-${id}-title`}>{title}</h2>
      <div>{children}</div>
    </section>
  );
}

function Setting({ label, hint, children }: { label: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="setting">
      <div className="setting-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

export function SettingsView({ section }: { section?: string }) {
  const { t, settings, update, collectionName, info, license, go, lang, toast } = useVault();
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [phase, run] = usePhase();
  const page = useRef<HTMLElement>(null);
  const set = <K extends keyof AppSettings>(key: K) => (value: AppSettings[K]) => void update({ [key]: value });

  useEffect(() => {
    void api.getEngineStatus().then(setEngine);
    void api.getStorage().then(setStorage);
  }, []);
  useEffect(() => {
    if (section) page.current?.querySelector(`#settings-${section}`)?.scrollIntoView({ block: 'start' });
  }, [section]);

  const browsers: { value: CookiesBrowser; label: string }[] = [
    { value: 'none', label: t.none },
    { value: 'chrome', label: 'Chrome' },
    ...(isMac ? [{ value: 'safari' as const, label: 'Safari' }] : []),
    { value: 'edge', label: 'Edge' },
    { value: 'firefox', label: 'Firefox' },
    { value: 'brave', label: 'Brave' }
  ];

  return (
    <section className="page settings" aria-label={t.settings} ref={page}>
      <h1>{t.settings}</h1>
      <Section id="general" title={t.general}>
        <Setting label={t.language}>
          <Segmented label={t.language} testId="language" value={settings.language} onChange={set('language')} options={[{ value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }]} />
        </Setting>
        <Setting label={t.theme}>
          <Segmented
            label={t.theme}
            testId="theme"
            value={settings.theme}
            onChange={set('theme')}
            options={[
              { value: 'system', label: t.themeSystem },
              { value: 'light', label: t.themeLight },
              { value: 'dark', label: t.themeDark }
            ]}
          />
        </Setting>
        <Switch testId="watch-clipboard" label={t.watchClipboard} hint={t.watchClipboardHint} checked={settings.autoWatchClipboard} onChange={set('autoWatchClipboard')} />
        <Switch label={t.notifications} hint={t.notificationsHint} checked={settings.notifyOnComplete} onChange={set('notifyOnComplete')} />
        <Switch label={t.background} hint={t.backgroundHint(isMac)} checked={settings.minimizeToTray} onChange={set('minimizeToTray')} />
        <Switch label={t.startup} checked={settings.launchAtStartup} onChange={set('launchAtStartup')} />
      </Section>

      <Section id="saving" title={t.savingSection}>
        <Setting label={t.folder} hint={<span className="path" title={settings.downloadRoot}>{settings.downloadRoot}</span>}>
          <div className="setting-pair">
            <IconButton label={t.openFolder} onClick={() => void api.openFolder(settings.downloadRoot)}>
              <FolderOpen />
            </IconButton>
            <Button
              onClick={async () => {
                const folder = await api.selectFolder();
                if (folder) await update({ downloadRoot: folder });
              }}
            >
              {t.change}
            </Button>
          </div>
        </Setting>
        <Setting label={t.layout}>
          <Select
            label={t.layout}
            testId="layout"
            value={settings.organizationPreset}
            onChange={set('organizationPreset')}
            options={(Object.keys(t.layouts) as OrganizationPreset[]).map((value) => ({ value, label: t.layouts[value] }))}
          />
        </Setting>
        <Setting label={t.format}>
          <Segmented
            label={t.format}
            value={settings.defaultFormat}
            onChange={set('defaultFormat')}
            options={[
              { value: 'mp4', label: t.video },
              { value: 'mp3', label: t.sound },
              { value: 'gif', label: t.gif }
            ]}
          />
        </Setting>
        <Setting label={t.quality}>
          <Segmented<VideoQuality>
            label={t.quality}
            value={settings.quality}
            onChange={set('quality')}
            options={[
              { value: 'best', label: t.qualityBest },
              { value: '1080p', label: '1080p' },
              { value: '720p', label: '720p' }
            ]}
          />
        </Setting>
        <Setting label={t.defaultCollection}>
          <Select label={t.defaultCollection} value={settings.defaultCollection} onChange={set('defaultCollection')} options={settings.collections.map((c) => ({ value: c, label: collectionName(c) }))} />
        </Setting>
        <Setting label={t.rules} hint={t.rulesHint} />
        {settings.rules.length > 0 && (
          <ul className="rules">
            {settings.rules.map((rule) => (
              <li key={rule.id} data-testid="rule">
                <strong>{rule.match}</strong>
                <span>{collectionName(rule.collection)}</span>
                <IconButton label={t.ruleRemove(rule.match)} onClick={() => void update({ rules: settings.rules.filter((r) => r.id !== rule.id) })}>
                  <X />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="follow" title={t.followSection}>
        <Switch testId="sync" label={t.syncOn} checked={settings.syncEnabled} onChange={set('syncEnabled')} />
        <Setting label={t.syncEvery}>
          <Segmented
            label={t.syncEvery}
            value={String(settings.syncIntervalHours)}
            onChange={(h) => void update({ syncIntervalHours: Number(h) })}
            options={[6, 12, 24].map((h) => ({ value: String(h), label: t.hours(h) }))}
          />
        </Setting>
      </Section>

      <Section id="accounts" title={t.accounts}>
        <Setting label={t.goSignIn} hint={t.accountsHint}>
          <Button onClick={() => go({ name: 'browse' })}>{t.browse}</Button>
        </Setting>
        <details className="more-ways" open={settings.cookiesBrowser !== 'none' || settings.cookiesFilePath !== ''}>
          <summary>{t.otherCookies}</summary>
          <Setting label={t.cookiesBrowser}>
            <Select label={t.cookiesBrowser} testId="cookies-browser" value={settings.cookiesBrowser} onChange={set('cookiesBrowser')} options={browsers} />
          </Setting>
          <Setting label={t.cookiesFile} hint={settings.cookiesFilePath && <span className="path">{settings.cookiesFilePath}</span>}>
            {settings.cookiesFilePath ? (
              <Button onClick={() => void update({ cookiesFilePath: '' })}>{t.removeFile}</Button>
            ) : (
              <Button
                onClick={async () => {
                  const file = await api.selectCookiesFile();
                  if (file) await update({ cookiesFilePath: file });
                }}
              >
                {t.choose}
              </Button>
            )}
          </Setting>
        </details>
      </Section>

      <Section id="extension" title={t.extension}>
        <p>{t.extensionText}</p>
        <ol className="steps">
          {t.extensionSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <Button icon={<FolderOpen />} onClick={async () => !(await api.openExtensionFolder()) && toast(t.extensionMissing, { problem: true })}>
          {t.extensionOpen}
        </Button>
      </Section>

      <Section id="about" title={t.about}>
        {license.salesOpen && <Licence />}
        <Setting label={t.version}>
          <span data-testid="version">{info.version}</span>
        </Setting>
        <Setting label={t.engine} hint={engine ? (engine.installing ? t.engineInstalling : engine.ytDlpInstalled ? t.engineReady(engine.ytDlpVersion ?? '') : t.engineMissing) : ''}>
          <ActionButton
            phase={phase}
            className="btn-plain"
            labels={{ idle: t.engineRepair, busy: t.engineBusy, done: t.engineDone, error: t.engineFailed }}
            onClick={() =>
              void run(async () => {
                const status = await api.installEngine();
                setEngine(status);
                return status.ytDlpInstalled && !status.lastInstallError;
              })
            }
          />
        </Setting>
        <Setting label={t.storage}>
          <span>{storage ? t.storageText(bytes(storage.archiveBytes, lang), storage.freeBytes === null ? null : bytes(storage.freeBytes, lang)) : ''}</span>
        </Setting>
        <Setting label={t.website}>
          <Button onClick={() => void api.openExternal(REPO)}>{t.open}</Button>
        </Setting>
        <p className="quiet">{t.rights}</p>
      </Section>
    </section>
  );
}

function Licence() {
  const { t, license, setLicense } = useVault();
  const [key, setKey] = useState('');
  const [bad, setBad] = useState(false);
  const [phase, run] = usePhase();
  if (license.pro) {
    return (
      <Setting label={t.pro} hint={t.proActive(license.owner ?? '')}>
        <HoldButton label={t.proRemove} testId="licence-remove" onConfirm={() => void api.license.remove().then(setLicense)} />
      </Setting>
    );
  }
  return (
    <form
      className="licence"
      data-testid="licence"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          const result = await api.license.activate(key);
          setBad(!result.ok);
          if (result.ok) setLicense(result.state);
          return result.ok;
        });
      }}
    >
      <strong>{t.pro}</strong>
      <p>{t.proText}</p>
      <div className="follow-line">
        <input type="text" autoComplete="off" spellCheck={false} value={key} placeholder={t.proKey} aria-label={t.proKey} aria-invalid={bad} data-testid="licence-key" onChange={(e) => setKey(e.target.value)} />
        <ActionButton type="submit" phase={phase} disabled={!key.trim()} data-testid="licence-activate" labels={{ idle: t.proActivate, busy: t.checking, done: t.engineDone, error: t.proActivate }} />
      </div>
      {bad && <p className="form-problem" role="alert">{t.proInvalid}</p>}
    </form>
  );
}
