// Makes the key pair that signs licences. Run once, before sales open:
//   node tools/license/keygen.mjs ~/vaultclip-license-key.pem
// The private key goes to that file only (never into this repository, a chat or a CI log). The printed
// public key replaces PUBLIC_KEY in app/electron/license.ts.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const target = process.argv[2] && path.resolve(process.argv[2]);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (!target) {
  console.error('Usage: node tools/license/keygen.mjs <file for the private key, outside this folder>');
  process.exit(1);
}
if (!path.relative(repo, target).startsWith('..')) {
  console.error('The private key must be kept outside the repository, which is public.');
  process.exit(1);
}
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
// "wx": an existing key is never overwritten. Losing it would make every sold licence impossible to reissue.
fs.writeFileSync(target, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
console.log(`Private key: ${target} (back it up in a password manager)`);
console.log(`PUBLIC_KEY = '${publicKey.export({ format: 'jwk' }).x}'`);
