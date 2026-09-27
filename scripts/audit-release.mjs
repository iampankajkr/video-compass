import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const fail = (message) => {
  console.error(`Release audit failed: ${message}`);
  process.exitCode = 1;
};

const manifestPath = '.output/chrome-mv3/manifest.json';
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const exact = (actual, expected) =>
  JSON.stringify([...(actual ?? [])].sort()) === JSON.stringify([...expected].sort());
if (!exact(manifest.permissions, ['sidePanel', 'storage', 'scripting'])) {
  fail(`unexpected required permissions: ${JSON.stringify(manifest.permissions)}`);
}
if (!exact(manifest.host_permissions, ['https://www.youtube.com/*'])) {
  fail(`unexpected host permissions: ${JSON.stringify(manifest.host_permissions)}`);
}
if (
  !exact(manifest.optional_host_permissions, [
    'https://api.openai.com/*',
    'https://generativelanguage.googleapis.com/*',
  ])
) {
  fail(
    `unexpected optional host permissions: ${JSON.stringify(manifest.optional_host_permissions)}`,
  );
}

const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).trim().split('\n');
for (const file of tracked) {
  if (!file) continue;
  const lower = file.toLowerCase();
  if (
    lower.startsWith('work/') ||
    lower.includes('.superpowers') ||
    lower.endsWith('.env') ||
    lower.includes('/.env.')
  ) {
    fail(`forbidden tracked path: ${file}`);
  }
}

const walk = async (directory) => {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(target)));
    else files.push(target);
  }
  return files;
};
for (const file of await walk('.output/chrome-mv3')) {
  if (file.endsWith('.map') || path.basename(file).startsWith('.env')) {
    fail(`forbidden production artifact: ${file}`);
  }
  if (/\.(js|json|html|css)$/.test(file)) {
    const text = await readFile(file, 'utf8');
    if (/Synthetic point|synthetic-test-key|TEST_DRAFT/.test(text)) {
      fail(`test-only marker leaked into production: ${file}`);
    }
    if (/sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}/.test(text)) {
      fail(`credential-like value found in production: ${file}`);
    }
  }
}

const zips = (await readdir('.output')).filter((file) => file.endsWith('.zip'));
if (zips.length === 0) fail('no release ZIP found under .output');
for (const zip of zips.filter((file) => !file.includes('testing'))) {
  const entries = execFileSync('unzip', ['-Z1', path.join('.output', zip)], {
    encoding: 'utf8',
  }).split('\n');
  for (const entry of entries) {
    if (/\.map$|(^|\/)\.env|work\/|superpowers/i.test(entry)) {
      fail(`forbidden ZIP entry in ${zip}: ${entry}`);
    }
  }
}

if (!process.exitCode) console.log('Release audit passed.');
