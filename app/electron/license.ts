import crypto from 'node:crypto';
import type { ActivateResult, LicenseState } from '../shared/types';

// Licences are checked on this computer only: the key is a small signed note ("pro, for <owner>") and the
// app holds the public half of the signing key. No account, no licence server, works offline (D-051).
// Keys are made with tools/license/issue.mjs; the private half never enters the repository.

/** Flip to true in the release that starts selling. Until then every feature is open to everyone. */
export const SALES_OPEN = false;

export const FREE_LIMITS = { creators: 1, phone: false } as const;
export const PRO_LIMITS = { creators: 200, phone: true } as const;

const PRODUCT = 'vaultclip-pro';
const PREFIX = 'VC2-';

/** Ed25519 public key (raw, base64url). Replaced together with the private key before sales open. */
export const PUBLIC_KEY = 'REPLACE_WITH_PUBLIC_KEY';

interface LicenseNote {
  p: string;
  o: string;
  /** Issue date, YYYY-MM-DD. */
  d: string;
  n: string;
}

function publicKeyObject(raw: string): crypto.KeyObject | null {
  try {
    return crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw }, format: 'jwk' });
  } catch {
    return null;
  }
}

/** The note inside a genuine key, or why the key is refused. Spaces and line breaks from an e-mail are fine. */
export function readLicense(key: string, publicKey = PUBLIC_KEY): { note: LicenseNote } | { reason: 'invalid' | 'other_product' } {
  const text = key.replace(/\s+/g, '');
  if (!text.startsWith(PREFIX) || text.length > 2000) return { reason: 'invalid' };
  const [body, signature, ...rest] = text.slice(PREFIX.length).split('.');
  const verifier = publicKeyObject(publicKey);
  if (!body || !signature || rest.length > 0 || !verifier) return { reason: 'invalid' };
  try {
    if (!crypto.verify(null, Buffer.from(body, 'utf-8'), verifier, Buffer.from(signature, 'base64url'))) return { reason: 'invalid' };
    const note = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as LicenseNote;
    if (note.p !== PRODUCT) return { reason: 'other_product' };
    return { note };
  } catch {
    return { reason: 'invalid' };
  }
}

export interface LicenseStore {
  readLicenseKey(): string;
  writeLicenseKey(key: string): void;
}

export class License {
  constructor(
    private readonly store: LicenseStore,
    private readonly salesOpen: boolean = SALES_OPEN,
    private readonly publicKey: string = PUBLIC_KEY
  ) {}

  state(): LicenseState {
    const key = this.store.readLicenseKey();
    const read = key ? readLicense(key, this.publicKey) : null;
    const note = read && 'note' in read ? read.note : null;
    const pro = note !== null;
    return {
      salesOpen: this.salesOpen,
      pro,
      owner: note?.o ?? null,
      limits: { ...(pro || !this.salesOpen ? PRO_LIMITS : FREE_LIMITS) }
    };
  }

  activate(key: string): ActivateResult {
    const read = readLicense(key, this.publicKey);
    if ('reason' in read) return { ok: false, reason: read.reason };
    this.store.writeLicenseKey(key.replace(/\s+/g, ''));
    return { ok: true, state: this.state() };
  }

  remove(): LicenseState {
    this.store.writeLicenseKey('');
    return this.state();
  }
}
