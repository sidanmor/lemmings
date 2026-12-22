import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const cliDir = path.join(root, 'packages', 'squad-cli');
const sdkDir = path.join(root, 'packages', 'squad-sdk');
const readManifest = dir => JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
const cli = readManifest(cliDir);
const sdk = readManifest(sdkDir);
const { name } = readManifest(root);
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run this script with npm run pack:lemmings.');

function mergeDependencies(...groups) {
  const merged = {};
  for (const group of groups) {
    for (const [dependency, range] of Object.entries(group ?? {})) {
      if (dependency in merged && merged[dependency] !== range) {
        throw new Error(`Conflicting CLI and SDK dependency ranges for ${dependency}`);
      }
      merged[dependency] = range;
    }
  }
  return merged;
}

const destination = path.resolve(process.argv[2] ?? '.');
mkdirSync(destination, { recursive: true });
const stage = mkdtempSync(path.join(tmpdir(), 'lemmings-npm-'));
try {
  for (const dir of ['dist', 'templates', 'scripts']) {
    cpSync(path.join(cliDir, dir), path.join(stage, dir), { recursive: true });
  }
  for (const file of ['LICENSE', 'README.md', 'CHANGELOG.md']) {
    cpSync(path.join(root, file), path.join(stage, file));
  }

  // Declare the bundled SDK's dependencies on the public package so npm installs
  // them normally, rather than expecting them to be part of the SDK bundle.
  const bundledSdk = path.join(stage, 'node_modules', sdk.name);
  mkdirSync(bundledSdk, { recursive: true });
  for (const file of [...sdk.files, 'LICENSE']) {
    const source = file === 'LICENSE' ? root : sdkDir;
    cpSync(path.join(source, file), path.join(bundledSdk, file), { recursive: true });
  }
  const { dependencies, optionalDependencies, peerDependencies, peerDependenciesMeta,
    devDependencies: _sdkDev, scripts: _sdkScripts, ...sdkManifest } = sdk;
  writeFileSync(path.join(bundledSdk, 'package.json'), `${JSON.stringify(sdkManifest, null, 2)}\n`);

  const { private: _private, devDependencies: _dev, scripts, ...manifest } = cli;
  writeFileSync(path.join(stage, 'package.json'), `${JSON.stringify({
    ...manifest,
    name,
    scripts: { postinstall: scripts.postinstall },
    dependencies: mergeDependencies(
      { ...cli.dependencies, [sdk.name]: sdk.version }, dependencies,
    ),
    optionalDependencies: mergeDependencies(cli.optionalDependencies, optionalDependencies),
    peerDependencies,
    peerDependenciesMeta,
    bundleDependencies: [sdk.name],
    publishConfig: { access: 'public' },
  }, null, 2)}\n`);
  execFileSync(process.execPath, [npm, 'pack', '--pack-destination', destination, '--quiet'], {
    cwd: stage,
    stdio: 'inherit',
  });
} finally {
  rmSync(stage, { recursive: true, force: true });
}
