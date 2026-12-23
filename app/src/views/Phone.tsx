import qrcode from 'qrcode-generator';
import { Smartphone } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ago, clock } from '../lib/format';
import { api, useVault } from '../state';
import { Button, HoldButton, Switch } from '../ui/controls';

/** The code as one path, crisp at any size. */
function Qr({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { size: n, path: d };
  }, [text]);
  return (
    <svg className="qr" viewBox={`-3 -3 ${size + 6} ${size + 6}`} role="img" aria-label={label} data-testid="qr" data-text={text} shapeRendering="crispEdges">
      <path d={path} fill="#14201B" />
    </svg>
  );
}

export function PhoneView() {
  const { t, lang, phone, license, go } = useVault();
  const [now, setNow] = useState(Date.now());
  const [adding, setAdding] = useState(false);
  const left = phone.pairExpiresAt ? Math.max(0, Math.round((Date.parse(phone.pairExpiresAt) - now) / 1000)) : 0;
  const showCode = phone.running && phone.addresses.length > 0 && (adding || phone.devices.length === 0);
  const known = phone.devices.length;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  // A code exists only while this screen shows it.
  useEffect(() => {
    if (!showCode) return;
    void api.phone.newCode();
    return () => void api.phone.dropCode();
  }, [showCode]);
  useEffect(() => setAdding(false), [known]);

  const address = phone.addresses[0] && phone.port ? `http://${phone.addresses[0]}:${phone.port}` : '';
  return (
    <section className="page phone" aria-label={t.phone}>
      <h1>{t.phoneTitle}</h1>
      <p className="lead">{t.phoneText}</p>
      {!license.limits.phone ? (
        <Button kind="primary" onClick={() => go({ name: 'settings', section: 'about' })}>
          {t.pro}
        </Button>
      ) : (
        <Switch testId="phone-switch" label={t.phoneSwitch} hint={t.phoneNetwork} checked={phone.enabled} onChange={(on) => void api.phone.enable(on)} />
      )}
      {phone.enabled && phone.error && <p className="form-problem" role="alert">{t.phoneError}</p>}
      {phone.running && phone.addresses.length === 0 && <p className="form-problem">{t.phoneNoNetwork}</p>}
      {phone.running && phone.blocked && <p className="form-problem" role="alert" data-testid="phone-blocked">{t.phoneBlocked}</p>}
      {showCode && (
        <div className="pair" data-testid="pair">
          {phone.pairCode && left > 0 ? (
            <>
              <Qr text={`${address}/#${phone.pairCode}`} label={t.phoneScan} />
              <div>
                <h2>{t.phoneScan}</h2>
                <p className="quiet">{t.phoneType}</p>
                <dl className="facts">
                  <div>
                    <dt>{t.phoneAddress}</dt>
                    <dd className="mono" data-testid="phone-address">{address.replace('http://', '')}</dd>
                  </div>
                  <div>
                    <dt>{t.phoneCode}</dt>
                    <dd className="mono" data-testid="phone-code">{phone.pairCode}</dd>
                  </div>
                </dl>
                <p className="quiet">{t.phoneExpires(clock(left))}</p>
              </div>
            </>
          ) : (
            <div className="empty">
              <h2>{t.phoneExpired}</h2>
              <Button kind="primary" onClick={() => void api.phone.newCode()}>
                {t.phoneNewCode}
              </Button>
            </div>
          )}
        </div>
      )}
      {phone.enabled && known > 0 && (
        <>
          <div className="list-line">
            <h2 className="list-head">{t.phoneDevices}</h2>
            <Button kind="quiet" icon={<Smartphone />} data-testid="phone-add" onClick={() => setAdding((a) => !a)}>
              {adding ? t.cancel : t.phoneAdd}
            </Button>
          </div>
          <ul className="rows">
            {phone.devices.map((d) => (
              <li className="row" key={d.id} data-testid="phone-device">
                <span className="row-image">
                  <Smartphone />
                </span>
                <div className="row-text">
                  <strong>{d.name}</strong>
                  <small>{t.phoneSeen(ago(d.lastSeenAt ?? d.createdAt, lang, now))}</small>
                </div>
                <div className="row-actions">
                  <HoldButton label={t.phoneForget} testId="phone-forget" onConfirm={() => void api.phone.forget(d.id)} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
