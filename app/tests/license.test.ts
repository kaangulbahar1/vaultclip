import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FREE_LIMITS, License, PRO_LIMITS, PUBLIC_KEY, readLicense, SALES_OPEN } from '../electron/license';
// @ts-expect-error a plain script without types
import { issue } from '../../tools/license/issue.mjs';

function pair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { pub: publicKey.export({ format: 'jwk' }).x as string, pem: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string };
}

describe('licence keys', () => {
  const { pub, pem } = pair();

  it('accepts a genuine key, also when an e-mail broke it into lines', () => {
    const key = issue(pem, 'Ayşe Yılmaz', '2026-12-23') as string;
    const wrapped = key.replace(/(.{40})/g, '$1\n  ');
    for (const text of [key, wrapped]) expect(readLicense(text, pub)).toMatchObject({ note: { o: 'Ayşe Yılmaz', d: '2026-12-23' } });
  });

  it('refuses changed, foreign and unfinished keys', () => {
    const key = issue(pem, 'A') as string;
    const [body, signature] = key.slice(4).split('.');
    const forged = Buffer.from(JSON.stringify({ p: 'vaultclip-pro', o: 'B', d: '', n: '' })).toString('base64url');
    for (const bad of ['', 'VC2-', body, `VC2-${body}`, `VC2-${forged}.${signature}`, `${key}.x`, `VC2-${body}.${signature.slice(0, -4)}AAAA`, issue(pair().pem, 'A')]) {
      expect(readLicense(bad as string, pub)).toEqual({ reason: 'invalid' });
    }
  });

  it('refuses every key while no public key is built in', () => {
    expect(readLicense(issue(pem, 'A') as string, 'REPLACE_WITH_PUBLIC_KEY')).toEqual({ reason: 'invalid' });
  });

  it('never opens sales without a real public key', () => {
    if (SALES_OPEN) expect(PUBLIC_KEY).toMatch(/^[\w-]{43}$/);
  });

  it('unlocks everything before sales, and by key afterwards', () => {
    let saved = '';
    const store = { readLicenseKey: () => saved, writeLicenseKey: (k: string) => { saved = k; } };
    expect(new License(store, false, pub).state()).toMatchObject({ pro: false, limits: PRO_LIMITS });
    const selling = new License(store, true, pub);
    expect(selling.state()).toMatchObject({ pro: false, limits: FREE_LIMITS });
    expect(selling.activate('VC2-a.b')).toEqual({ ok: false, reason: 'invalid' });
    expect(selling.activate(`  ${issue(pem, 'Ayşe')}\n`)).toMatchObject({ ok: true, state: { pro: true, owner: 'Ayşe', limits: PRO_LIMITS } });
    expect(saved).not.toMatch(/\s/);
    expect(selling.remove()).toMatchObject({ pro: false, limits: FREE_LIMITS });
  });
});
