// Fails when installed @angular/* packages are on different major versions.
// Angular's packages must move in lockstep; npm does not always catch a mismatch.
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((n) =>
  n.startsWith('@angular/'),
);

const installed = names.map((name) => {
  const { version } = JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8'));
  return { name, version, major: version.split('.')[0] };
});

const majors = new Set(installed.map((p) => p.major));

if (majors.size > 1) {
  console.error('Angular packages are on different major versions:');
  for (const p of installed) console.error(`  ${p.name}@${p.version}`);
  process.exit(1);
}

console.log(`All ${installed.length} @angular/* packages are on major ${[...majors][0]}.`);
