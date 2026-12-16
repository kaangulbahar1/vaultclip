// Fails when the runtime shipped to users has a high or critical advisory.
// `npm audit --omit=dev` misses Electron because it is a devDependency, yet it is the runtime inside
// the installer (docs/DECISIONS.md D-010). Build-only tools (electron-builder, vitest) are not checked.
// Usage (from app/): node scripts/audit-runtime.cjs
const { spawnSync } = require('node:child_process');

const RUNTIME_PACKAGES = ['electron'];
const BLOCKING = new Set(['high', 'critical']);

function audit(args) {
  // Fixed arguments only (no user input), so one shell command string is safe; npm is a .cmd on Windows.
  const r = spawnSync(['npm', 'audit', '--json', ...args].join(' '), { encoding: 'utf-8', shell: true });
  try {
    return JSON.parse(r.stdout || '{}');
  } catch {
    throw new Error(`npm audit returned no JSON: ${r.stderr || r.stdout}`);
  }
}

function blockingFindings(report, onlyNames) {
  return Object.entries(report.vulnerabilities || {})
    .filter(([name, v]) => (!onlyNames || onlyNames.includes(name)) && BLOCKING.has(v.severity))
    .map(([name, v]) => `${name} (${v.severity}, ${v.range})`);
}

if (require.main === module) {
  const problems = [
    ...blockingFindings(audit(['--omit=dev'])),
    ...blockingFindings(audit([]), RUNTIME_PACKAGES)
  ];
  if (problems.length > 0) {
    console.error(`Runtime dependencies with high/critical advisories:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log('Runtime audit: no high/critical advisories in production dependencies or Electron.');
}

module.exports = { blockingFindings };
