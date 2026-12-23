// Stands in for yt-dlp in automated tests: same arguments, same output shape, no network.
// What a link does is written in its id: x.com/<name>/status/<id>
//   40300…  needs a signed-in session (works once --cookies holds one)     40400… deleted
//   55500…  slow (about 6 s, so a test can cancel it)                      anything else downloads at once
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const after = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const url = args[args.indexOf('--') + 1] || '';
const logFile = process.env.VAULTCLIP_TEST_ENGINE_LOG;
if (logFile) fs.appendFileSync(logFile, `${JSON.stringify(args)}\n`);

const fail = (text) => {
  process.stderr.write(`ERROR: ${text}\n`);
  process.exit(1);
};

if (args.includes('--version')) {
  console.log('2026.12.12');
  process.exit(0);
}
if (args.includes('-U')) process.exit(0);

const u = new URL(url);
const id = u.pathname.match(/\d{4,}(?=\/?$)/)?.[0] || path.basename(u.pathname) || 'video';
const parts = u.pathname.split('/').filter(Boolean);
const handle = parts[0] || 'someone';

if (args.includes('--flat-playlist')) {
  const file = process.env.VAULTCLIP_TEST_PROFILES;
  const count = file && fs.existsSync(file) ? Number(fs.readFileSync(file, 'utf-8')) : 12;
  if (/kapali/.test(handle)) fail('This account is private. Log in for access');
  const last = Math.min(count, Number(after('--playlist-end')));
  // Newest first, like the sites.
  const entries = Array.from({ length: last }, (_, i) => {
    const n = 7000000000000000000n + BigInt(count - i);
    return { id: String(n), title: `Takip videosu ${count - i}`, url: `https://www.tiktok.com/${handle}/video/${n}` };
  });
  console.log(JSON.stringify({ channel: handle.replace('@', ''), entries }));
  process.exit(0);
}

const cookies = after('--cookies');
const session = cookies && fs.existsSync(cookies) && /auth_token|sessionid/.test(fs.readFileSync(cookies, 'utf-8'));
if (id.startsWith('40300') && !session) fail('[twitter] Login required. Use --cookies, --cookies-from-browser to provide account credentials');
if (id.startsWith('40400')) fail('[twitter] HTTP Error 404: Not Found');

if (args.includes('--dump-single-json')) {
  // Instagram gives neither a title nor a length.
  const bare = u.hostname.endsWith('instagram.com');
  console.log(
    JSON.stringify({
      id,
      extractor_key: bare ? 'Instagram' : 'Generic',
      title: bare ? 'Video by kahveci' : `Deneme videosu ${id}`,
      description: bare ? 'Sabahın ilk kahvesi\n#deneme' : 'Kayıt #deneme',
      uploader_id: handle.startsWith('@') ? handle : `@${handle}`,
      uploader: handle.replace('@', ''),
      ...(bare ? {} : { duration: 3 }),
      timestamp: 1766400000
    })
  );
  process.exit(0);
}

const audio = after('--audio-format') === 'mp3';
const target = after('-o').replace('%(id)s', id).replace('%(autonumber)s', '00001').replace('%(ext)s', audio ? 'mp3' : 'mp4');
const steps = id.startsWith('55500') ? 60 : 4;
let step = 0;
const timer = setInterval(() => {
  step += 1;
  const percent = (step / steps) * 100;
  console.log(`[download]  ${percent.toFixed(1)}% of   10.00MiB at    2.50MiB/s ETA 00:0${Math.max(0, Math.min(9, Math.ceil((steps - step) / 10)))}`);
  if (step < steps) return;
  clearInterval(timer);
  fs.copyFileSync(path.join(__dirname, audio ? 'tone.mp3' : 'portrait-270x480.mp4'), target);
}, 100);
