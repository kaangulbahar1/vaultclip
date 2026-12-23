// Writes licence keys, one per line:
//   node tools/license/issue.mjs <private key file> "Buyer name or e-mail" [how many]
// Several at once make a list to upload to a shop that hands out keys from a list.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function issue(privateKeyPem, owner, date = new Date().toISOString().slice(0, 10)) {
  const note = { p: 'vaultclip-pro', o: owner, d: date, n: crypto.randomBytes(6).toString('hex') };
  const body = Buffer.from(JSON.stringify(note), 'utf-8').toString('base64url');
  const signature = crypto.sign(null, Buffer.from(body, 'utf-8'), crypto.createPrivateKey(privateKeyPem)).toString('base64url');
  return `VC2-${body}.${signature}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [keyFile, owner, count = '1'] = process.argv.slice(2);
  if (!keyFile || !owner || !(Number(count) >= 1)) {
    console.error('Usage: node tools/license/issue.mjs <private key file> "Buyer" [how many]');
    process.exit(1);
  }
  const pem = fs.readFileSync(keyFile, 'utf-8');
  for (let i = 0; i < Number(count); i += 1) console.log(issue(pem, owner));
}
