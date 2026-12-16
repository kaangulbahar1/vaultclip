// Prints the CHANGELOG.md section for one version (used as the GitHub release body).
// Usage: node app/scripts/release-notes.cjs v1.2.0
const fs = require('node:fs');
const path = require('node:path');

function sectionFor(changelog, version) {
  const wanted = version.replace(/^v/, '');
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${wanted}]`));
  if (start === -1) return null;
  let end = lines.findIndex((line, i) => i > start && line.startsWith('## ['));
  if (end === -1) end = lines.length;
  return lines.slice(start + 1, end).join('\n').trim();
}

if (require.main === module) {
  const version = process.argv[2] || '';
  const changelog = fs.readFileSync(path.join(__dirname, '..', '..', 'CHANGELOG.md'), 'utf-8');
  const section = sectionFor(changelog, version);
  if (!section) {
    console.error(`CHANGELOG.md has no section for ${version}`);
    process.exit(1);
  }
  process.stdout.write(`${section}\n`);
}

module.exports = { sectionFor };
