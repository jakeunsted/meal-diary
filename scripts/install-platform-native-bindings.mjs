#!/usr/bin/env node
// npm skips optional native bindings that are not already in the lockfile for
// this OS (https://github.com/npm/cli/issues/4828). Walk the installed tree
// and unpack the binding each package asks for.
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { createRequire } from 'node:module';

const dryRun = process.argv.includes('--dry-run');

const osName = process.env.NPM_OS || process.platform;
const cpu = process.env.NPM_CPU || process.arch;

if (osName !== 'linux') {
  console.log(`Skipping native binding install for ${osName}/${cpu}.`);
  process.exit(0);
}

if (cpu !== 'x64' && cpu !== 'arm64') {
  console.error(`Unsupported cpu for native bindings: ${cpu}`);
  process.exit(1);
}

const libc = detectLibc();
const modulesDir = join(process.cwd(), 'node_modules');

if (!existsSync(modulesDir)) {
  console.error('node_modules is missing. Install dependencies before native bindings.');
  process.exit(1);
}

const jobs = collectMissingBindings(modulesDir, { cpu, libc });

if (jobs.length === 0) {
  console.log(`Linux ${cpu} ${libc} native bindings are already installed.`);
  process.exit(0);
}

console.log(`Installing ${jobs.length} Linux ${cpu} ${libc} native binding(s).`);

for (const job of jobs) {
  console.log(`  ${job.spec} for ${job.parentName}`);
}

if (dryRun) {
  process.exit(0);
}

const cacheDir = mkdtempSync(join(tmpdir(), 'meal-diary-bindings-'));

try {
  const tarballs = new Map();

  for (const job of jobs) {
    const tarball = tarballFor(job.spec, cacheDir, tarballs);
    rmSync(job.dest, { recursive: true, force: true });
    mkdirSync(job.dest, { recursive: true });
    execFileSync('tar', ['-xzf', tarball, '-C', job.dest, '--strip-components=1']);

    const installed = readPackageJson(join(job.dest, 'package.json'));
    if (!installed || installed.name !== job.depName || installed.version !== job.version) {
      const found = installed ? `${installed.name}@${installed.version}` : 'nothing';
      throw new Error(`Expected ${job.spec} but unpacked ${found} into ${job.dest}`);
    }
  }
} finally {
  rmSync(cacheDir, { recursive: true, force: true });
}

function collectMissingBindings(rootModulesDir, platform) {
  const jobs = [];
  const seenDest = new Set();

  const visitPackage = (pkgDir) => {
    const pkg = readPackageJson(join(pkgDir, 'package.json'));
    if (pkg?.optionalDependencies) {
      for (const [depName, declaredVersion] of Object.entries(pkg.optionalDependencies)) {
        if (typeof declaredVersion !== 'string' || !bindingMatchesPlatform(depName, platform)) {
          continue;
        }
        if (/^(file|link|workspace|git|github|http|https):/.test(declaredVersion)) {
          continue;
        }

        const version = declaredVersion.replace(/^=/, '');
        const resolved = resolvedVersion(pkgDir, depName);
        if (resolved === version) {
          continue;
        }

        const dest = join(pkgDir, 'node_modules', ...depName.split('/'));
        if (seenDest.has(dest)) {
          continue;
        }
        seenDest.add(dest);
        jobs.push({
          parentName: pkg.name || relative(rootModulesDir, pkgDir),
          depName,
          version,
          spec: `${depName}@${version}`,
          dest,
        });
      }
    }

    const nested = join(pkgDir, 'node_modules');
    if (existsSync(nested)) {
      walk(nested);
    }
  };

  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name === '.bin' || entry.name === '.cache') {
        continue;
      }
      const full = join(dir, entry.name);
      if (!isDirectory(entry, full)) {
        continue;
      }
      if (entry.name.startsWith('@')) {
        let scoped;
        try {
          scoped = readdirSync(full, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const child of scoped) {
          const childPath = join(full, child.name);
          if (!isDirectory(child, childPath)) {
            continue;
          }
          visitPackage(childPath);
        }
        continue;
      }
      visitPackage(full);
    }
  };

  walk(rootModulesDir);
  return jobs;
}

function bindingMatchesPlatform(depName, { cpu, libc }) {
  if (!depName.includes('linux') || !hasCpu(depName, cpu)) {
    return false;
  }
  return !libcConflicts(depName, libc);
}

function hasCpu(name, cpu) {
  return new RegExp(`(?:^|[^a-z0-9])${cpu}(?:[^a-z0-9]|$)`).test(name);
}

function libcConflicts(name, libc) {
  const isMusl = name.includes('musl');
  const isGnu = name.includes('-gnu') || name.includes('glibc') || name.includes('gnueabi');
  if (libc === 'musl') {
    return isGnu;
  }
  return isMusl;
}

function resolvedVersion(pkgDir, depName) {
  try {
    const require = createRequire(join(pkgDir, 'package.json'));
    const resolved = require.resolve(join(depName, 'package.json'));
    const installed = readPackageJson(resolved);
    return installed?.name === depName ? installed.version : null;
  } catch {
    return null;
  }
}

function detectLibc() {
  if (process.env.LIBC === 'musl' || process.env.LIBC === 'gnu') {
    return process.env.LIBC;
  }
  try {
    const output = execFileSync('ldd', ['--version'], { encoding: 'utf8' });
    if (output.includes('musl')) {
      return 'musl';
    }
  } catch (error) {
    const output = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    if (output.includes('musl')) {
      return 'musl';
    }
  }
  return 'gnu';
}

function tarballFor(spec, cacheDir, tarballs) {
  const cached = tarballs.get(spec);
  if (cached) {
    return cached;
  }

  const stdout = execFileSync('npm', ['pack', spec, '--json', '--pack-destination', cacheDir], {
    cwd: cacheDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      NO_UPDATE_NOTIFIER: '1',
      npm_config_update_notifier: 'false',
    },
  });
  const parsed = JSON.parse(stdout);
  const entry = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!entry?.filename) {
    throw new Error(`npm pack did not return a filename for ${spec}`);
  }
  const tarball = join(cacheDir, entry.filename);
  tarballs.set(spec, tarball);
  return tarball;
}

function readPackageJson(pkgJsonPath) {
  try {
    return JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
  } catch {
    return null;
  }
}

function isDirectory(entry, full) {
  if (entry.isDirectory()) {
    return true;
  }
  if (!entry.isSymbolicLink()) {
    return false;
  }
  try {
    return statSync(full).isDirectory();
  } catch {
    return false;
  }
}
