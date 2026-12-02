#!/usr/bin/env node
/**
 * Copies the built Orca plugin (`dist/plugins/orca`, from `node scripts/build-plugins.mjs --only orca`) into a checkout
 * of the repository Orca installs it from, whose root is the plugin folder (`orca plugin install <owner>/<repo>` takes
 * the newest `vX.Y.Z` tag there):
 *
 *   node scripts/sync-orca-plugin.mjs <checkout> [--check]
 *
 * Every file of the checkout but `.git/` is replaced by the build, so the commit there is exactly the built plugin. With
 * `--check` it only says what would change. It never commits, tags or pushes: do that in the checkout, with the tag
 * `v<version>` of `orca-plugin.json`, after `orca plugin validate <checkout>`.
 */
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const built = join(repo, 'dist', 'plugins', 'orca');
const args = process.argv.slice(2);
const check = args.includes('--check');
const target = args.find((arg) => !arg.startsWith('--'));

if (!target) {
  console.error('usage: node scripts/sync-orca-plugin.mjs <checkout> [--check]');
  process.exit(2);
}
if (!existsSync(join(built, 'orca-plugin.json')) || !existsSync(join(built, 'dist', 'main.mjs'))) {
  console.error('sync-orca-plugin: build it first: node scripts/build-plugins.mjs --only orca --no-skill');
  process.exit(1);
}
const checkout = resolve(target);
if (!existsSync(join(checkout, '.git'))) {
  console.error(`sync-orca-plugin: ${checkout} is not a Git checkout`);
  process.exit(1);
}

/** Every file under `dir` (relative paths), leaving out `.git`. */
function files(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (dir === base && name === '.git') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...files(path, base));
    else out.push(relative(base, path));
  }
  return out;
}

const next = new Set(files(built));
const now = new Set(files(checkout));
const removed = [...now].filter((file) => !next.has(file));
const changed = [...next].filter((file) => !now.has(file) || !readFileSync(join(built, file)).equals(readFileSync(join(checkout, file))));
const { version } = JSON.parse(readFileSync(join(built, 'orca-plugin.json'), 'utf8'));

for (const file of removed) console.log(`- ${file}`);
for (const file of changed) console.log(`${now.has(file) ? '~' : '+'} ${file}`);
if (check) {
  console.log(`sync-orca-plugin: ${changed.length + removed.length} change(s) for v${version} (not written)`);
  process.exit(0);
}
for (const file of removed) rmSync(join(checkout, file), { force: true });
cpSync(built, checkout, { recursive: true });
console.log(`sync-orca-plugin: ${checkout} holds v${version}; commit, tag v${version} and push there.`);
