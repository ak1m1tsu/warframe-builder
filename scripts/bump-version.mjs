/* global console, process */
import fs from 'node:fs';
import path from 'node:path';

const rawVersion = process.argv[2]?.replace(/^v/, '');
if (!rawVersion || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(rawVersion)) {
  console.error('Usage: npm run release:version <x.y.z>');
  process.exit(1);
}

const root = process.cwd();

const jsonFiles = [
  'packages/data/package.json',
  'packages/engine/package.json',
  'apps/app/package.json',
  'apps/app/src-tauri/tauri.conf.json',
];

for (const rel of jsonFiles) {
  const full = path.join(root, rel);
  const data = JSON.parse(fs.readFileSync(full, 'utf8'));
  const prev = data.version;
  data.version = rawVersion;
  fs.writeFileSync(full, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log(`Updated ${rel}: ${prev} -> ${rawVersion}`);
}

const cargoPath = path.join(root, 'apps/app/src-tauri/Cargo.toml');
const cargo = fs.readFileSync(cargoPath, 'utf8');
const updatedCargo = cargo.replace(
  /^(version\s*=\s*")[^"]+(")/m,
  `$1${rawVersion}$2`,
);
if (updatedCargo === cargo) {
  console.warn(`Warning: version field not changed in apps/app/src-tauri/Cargo.toml`);
} else {
  fs.writeFileSync(cargoPath, updatedCargo, 'utf8');
  console.log(`Updated apps/app/src-tauri/Cargo.toml -> ${rawVersion}`);
}

console.log(`\nNext steps:\n  1. Update CHANGELOG.md\n  2. git commit -am "chore(release): v${rawVersion}"\n  3. git tag -a v${rawVersion} -m "Warframe Builder v${rawVersion}"\n  4. git push origin main --tags`);
