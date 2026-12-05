#!/usr/bin/env node
/**
 * Publishes `dist/plugins/antigravity/` to the standalone Antigravity plugin
 * distribution repository (default: `openartifactsai/open-artifacts-agy`) so users can
 * install with:
 *
 *   agy plugin install https://github.com/openartifactsai/open-artifacts-agy
 *
 * Usage:
 *   node scripts/publish-antigravity-repo.mjs [--repo owner/name] [--branch main] [--version x.y.z] [--build] [--dry-run]
 *
 * Authentication (first match wins):
 *   1. `ANTIGRAVITY_DEPLOY_KEY` — SSH private key (PEM/OpenSSH) installed as a
 *      write-enabled deploy key on the target repo (recommended for CI; never expires).
 *   2. `ANTIGRAVITY_REPO_TOKEN` — GitHub PAT with Contents: Read and write on the target repo.
 *   3. Local git / GitHub CLI credentials.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pluginDir = join(repoRoot, 'dist', 'plugins', 'antigravity');
const sourceRepoBlob = 'https://github.com/openartifactsai/open-artifacts/blob/main';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

const targetRepo = arg('repo') || process.env.ANTIGRAVITY_REPO || 'openartifactsai/open-artifacts-agy';
const branch = arg('branch') || 'main';
const dryRun = process.argv.includes('--dry-run');
const shouldBuild = process.argv.includes('--build');
const deployKey = process.env.ANTIGRAVITY_DEPLOY_KEY || '';
const token = process.env.ANTIGRAVITY_REPO_TOKEN || '';

const remoteUrl = deployKey
  ? `git@github.com:${targetRepo}.git`
  : token
    ? `https://x-access-token:${token}@github.com/${targetRepo}.git`
    : `https://github.com/${targetRepo}.git`;

const log = (msg) => console.log(`publish-antigravity-repo: ${msg}`);

if (shouldBuild || !existsSync(join(pluginDir, 'plugin.json'))) {
  log('building dist/plugins/antigravity...');
  const buildArgs = [join(repoRoot, 'scripts', 'build-plugins.mjs'), '--only', 'antigravity'];
  if (existsSync(join(repoRoot, 'skills', 'open-artifacts', 'vendor', 'open-artifacts.mjs'))) {
    buildArgs.push('--no-skill');
  }
  const run = spawnSync(process.execPath, buildArgs, { stdio: 'inherit' });
  if (run.status !== 0) throw new Error('build-plugins.mjs failed');
}

for (const required of ['plugin.json', 'mcp_config.json', 'hooks.json', 'skills/open-artifacts/scripts/open-artifacts.mjs']) {
  if (!existsSync(join(pluginDir, required))) {
    throw new Error(`missing required plugin file: ${join(pluginDir, required)}`);
  }
}

const manifest = JSON.parse(readFileSync(join(pluginDir, 'plugin.json'), 'utf8'));
const version = (arg('version') || manifest.version || '').replace(/^v/, '');
if (!version) throw new Error('could not determine plugin version');
const tag = `v${version}`;

const rewriteReadmeLinks = (markdown) =>
  markdown
    .replace(/\]\(\.\.\/\.\.\/([^)]+)\)/g, `](${sourceRepoBlob}/$1)`)
    .replace(/\]\(\.\.\/([^)]+)\)/g, `](${sourceRepoBlob}/plugins/$1)`);

const scratchDir = mkdtempSync(join(tmpdir(), 'open-artifacts-agy-'));
const workDir = join(scratchDir, 'repo');
const gitEnv = { ...process.env };

try {
  if (deployKey) {
    const keyPath = join(scratchDir, 'deploy_key');
    const knownHostsPath = join(scratchDir, 'known_hosts');
    writeFileSync(keyPath, deployKey.endsWith('\n') ? deployKey : `${deployKey}\n`, { mode: 0o600 });
    chmodSync(keyPath, 0o600);
    gitEnv.GIT_SSH_COMMAND = `ssh -i "${keyPath}" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="${knownHostsPath}"`;
  }

  const git = (args, cwd, { allowFailure = false } = {}) => {
    const res = spawnSync('git', args, { cwd, env: gitEnv, encoding: 'utf8' });
    if (res.status !== 0 && !allowFailure) {
      const safeArgs = args.map((a) => (token ? a.replaceAll(token, '***') : a)).join(' ');
      const safeErr = (res.stderr || res.stdout || '').replaceAll(token || '\0', '***').trim();
      throw new Error(`git ${safeArgs} failed (exit ${res.status}): ${safeErr}`);
    }
    return res;
  };

  log(`preparing ${targetRepo} (${branch}) for ${tag}...`);
  const probe = git(['ls-remote', '--heads', remoteUrl, branch], scratchDir, { allowFailure: true });
  const hasRemoteBranch = probe.status === 0 && probe.stdout.trim().length > 0;

  if (hasRemoteBranch) {
    git(['clone', '--depth', '1', '--branch', branch, remoteUrl, workDir], scratchDir);
  } else {
    git(['init', '-b', branch, workDir], scratchDir);
    git(['remote', 'add', 'origin', remoteUrl], workDir);
  }

  for (const entry of readdirSync(workDir)) {
    if (entry === '.git') continue;
    rmSync(join(workDir, entry), { recursive: true, force: true });
  }

  cpSync(pluginDir, workDir, { recursive: true });

  const readmePath = join(workDir, 'README.md');
  if (existsSync(readmePath)) {
    writeFileSync(readmePath, rewriteReadmeLinks(readFileSync(readmePath, 'utf8')));
  }

  git(['add', '-A'], workDir);
  const status = git(['status', '--porcelain'], workDir).stdout.trim();
  const changedCount = status ? status.split('\n').length : 0;

  if (dryRun) {
    log(`dry-run: ${changedCount} changed path(s) for ${targetRepo}@${branch} (${tag})`);
    process.exit(0);
  }

  if (!git(['config', 'user.name'], workDir, { allowFailure: true }).stdout.trim()) {
    git(['config', 'user.name', 'github-actions[bot]'], workDir);
    git(['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'], workDir);
  }

  if (changedCount > 0) {
    git(['commit', '-m', `Release ${tag}`], workDir);
    log(`committed Release ${tag} (${changedCount} path(s))`);
    git(['push', 'origin', branch], workDir);
    log(`pushed ${branch} to ${targetRepo}`);
  } else {
    log(`no file changes to commit for ${tag}`);
  }

  const remoteTag = git(['ls-remote', '--tags', 'origin', `refs/tags/${tag}`], workDir, { allowFailure: true });
  if (!remoteTag.stdout.trim()) {
    git(['tag', '-a', tag, '-m', `Release ${tag}`], workDir);
    git(['push', 'origin', tag], workDir);
    log(`pushed tag ${tag} to ${targetRepo}`);
  } else {
    log(`tag ${tag} already exists on ${targetRepo}`);
  }
} finally {
  rmSync(scratchDir, { recursive: true, force: true });
}
