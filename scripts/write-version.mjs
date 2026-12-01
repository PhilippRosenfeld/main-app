// Mirrors the package.json version into public/version.json, which is served
// at /version.json and bundled into the app footer.
// Runs automatically on `npm version`; `--check` only verifies they match (used in CI).
import { readFileSync, writeFileSync } from 'node:fs';

const TARGET = 'public/version.json';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const expected = JSON.stringify({ version }, null, 2) + '\n';

if (process.argv.includes('--check')) {
  let actual = '';
  try {
    actual = readFileSync(TARGET, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    // Missing file is reported as a mismatch below.
  }
  if (actual !== expected) {
    console.error(`${TARGET} does not match package.json version ${version}.`);
    console.error('Bump versions with `npm version patch|minor|major` instead of editing by hand.');
    process.exit(1);
  }
  console.log(`${TARGET} matches package.json version ${version}.`);
} else {
  writeFileSync(TARGET, expected);
  console.log(`Wrote ${TARGET} (${version}).`);
}
