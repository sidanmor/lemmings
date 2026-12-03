/**
 * CLI Packaging Smoke Test
 *
 * Validates that the packaged CLI works end-to-end:
 * 1. Packs both squad-sdk and squad-cli packages
 * 2. Installs both tarballs in a clean temp directory
 * 3. Verifies every CLI command is reachable (routed correctly)
 *
 * This test complements cli-command-wiring.test.ts (source-level) by
 * testing the actual PACKAGED artifact that users install via npm.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execSync, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const NO_COLOR_ENV = {
  ...process.env,
  NO_COLOR: '1',
  FORCE_COLOR: '0',
  npm_config_loglevel: process.env['npm_config_loglevel'] ?? 'warn',
};
delete NO_COLOR_ENV['npm_config_local_prefix'];
delete NO_COLOR_ENV['npm_config_workspace'];
delete NO_COLOR_ENV['npm_config_workspaces'];
delete NO_COLOR_ENV['NPM_CONFIG_LOCAL_PREFIX'];
delete NO_COLOR_ENV['NPM_CONFIG_WORKSPACE'];
delete NO_COLOR_ENV['NPM_CONFIG_WORKSPACES'];
const MISSING_MODULE_RE = /MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND|Cannot find module|Cannot find package/i;
const EXIT_COMMAND_TIMEOUT_MS = process.platform === 'win32' ? 10_000 : 2_000;

interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut?: boolean;
}

interface InstalledCli {
  tempDir: string;
  cliEntryPath: string;
}

describe('CLI packaging smoke test', { timeout: 120_000 }, () => {
  let packageArtifactsDir: string | undefined;
  let installedCli: InstalledCli | undefined;
  let sdkTarball: string;
  let cliTarball: string;

  beforeAll(() => {
    const cwd = process.cwd();
    const sdkDir = join(cwd, 'packages', 'squad-sdk');
    const cliDir = join(cwd, 'packages', 'squad-cli');

    // Build first if dist/ doesn't exist
    const sdkDist = join(sdkDir, 'dist');
    const cliDist = join(cliDir, 'dist');

    // SKIP_BUILD_BUMP prevents bump-build.mjs from mutating versions to
    // invalid 4-part semver (e.g. 0.8.25.4) which npm install rejects.
    const buildEnv = { ...process.env, SKIP_BUILD_BUMP: '1' };

    if (!existsSync(sdkDist)) {
      console.log('Building squad-sdk...');
      execSync('npm run build', { cwd: sdkDir, stdio: 'inherit', env: buildEnv });
    }

    if (!existsSync(cliDist)) {
      console.log('Building squad-cli...');
      execSync('npm run build', { cwd: cliDir, stdio: 'inherit', env: buildEnv });
    }

    packageArtifactsDir = mkdtempSync(join(tmpdir(), 'squad-cli-pack-'));

    // Pack both packages into an isolated temp directory so reruns do not
    // reuse or mutate repo-local tarballs between installs.
    const sdkPackOutput = execSync(`npm pack --quiet --pack-destination "${packageArtifactsDir}"`, {
      cwd: sdkDir,
      encoding: 'utf8',
      env: NO_COLOR_ENV,
    }).trim();
    sdkTarball = join(packageArtifactsDir, sdkPackOutput.split('\n').pop()!.trim());

    const cliPackOutput = execSync(`npm pack --quiet --pack-destination "${packageArtifactsDir}"`, {
      cwd: cliDir,
      encoding: 'utf8',
      env: NO_COLOR_ENV,
    }).trim();
    cliTarball = join(packageArtifactsDir, cliPackOutput.split('\n').pop()!.trim());

    const installPackedCli = (prefix: string): InstalledCli => {
      const tempDir = mkdtempSync(join(tmpdir(), prefix));

      execSync('npm init -y', {
        cwd: tempDir,
        stdio: 'ignore',
        env: NO_COLOR_ENV,
      });

      execSync(`npm install "${sdkTarball}" "${cliTarball}"`, {
        cwd: tempDir,
        stdio: 'inherit',
        env: NO_COLOR_ENV,
      });

      const cliEntryPath = join(
        tempDir,
        'node_modules',
        '@sidanmor',
        'lemmings-cli',
        'dist',
        'cli-entry.js',
      );

      if (!existsSync(cliEntryPath)) {
        throw new Error(`CLI entry point not found at ${cliEntryPath}`);
      }

      return { tempDir, cliEntryPath };
    };

    installedCli = installPackedCli('squad-cli-test-');
  }, 180000);

  afterAll(() => {
    // Cleanup - with retry logic for Windows file locks
    const cleanupWithRetry = (path: string, maxRetries = 3) => {
      for (let i = 0; i < maxRetries; i++) {
        try {
          if (existsSync(path)) {
            rmSync(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
          }
          return;
        } catch (err: any) {
          if (i === maxRetries - 1 || err.code !== 'EBUSY') {
            // Last retry or not a busy error - give up silently
            // (test has already passed, cleanup is best-effort)
            return;
          }
          // Wait a bit before retrying
          const start = Date.now();
          while (Date.now() - start < 500) {
            // Busy wait
          }
        }
      }
    };

    cleanupWithRetry(installedCli?.tempDir ?? '');
    cleanupWithRetry(packageArtifactsDir ?? '');
  });

  /**
   * Helper to run a CLI command and capture output.
   * Many commands will exit non-zero (expected — no .squad/ dir, etc.).
   * Routing probes tolerate timeouts; exit-code assertions require a real exit.
   *
   * Uses a short timeout (2s) — if the command starts executing and doesn't
   * immediately fail with "Unknown command", it's routed. Commands like `rc`
   * and `start` hang waiting for infrastructure; a timeout means they were
   * routed, but not that they exited successfully.
   */
  function runCommand(args: string[], cli = installedCli, timeoutMs = 2000): CommandResult {
    if (!cli) {
      throw new Error('CLI package is not installed for this test');
    }

    try {
      const stdout = execFileSync(process.execPath, [cli.cliEntryPath, ...args], {
        cwd: cli.tempDir,
        encoding: 'utf8',
        timeout: timeoutMs,
        env: NO_COLOR_ENV,
      });
      return { stdout, stderr: '', exitCode: 0 };
    } catch (err: any) {
      // Only routing assertions may treat a timeout as acceptable.
      if (err.killed || err.signal === 'SIGTERM') {
        return {
          stdout: err.stdout?.toString() || '',
          stderr: err.stderr?.toString() || '',
          exitCode: null,
          timedOut: true,
        };
      }
      return {
        stdout: err.stdout?.toString() || '',
        stderr: err.stderr?.toString() || '',
        exitCode: err.status || 1,
      };
    }
  }

  /**
   * Helper to verify a command was routed (not unknown, not module error).
   */
  function expectCommandRouted(result: { stdout: string; stderr: string; timedOut?: boolean }) {
    // If the command timed out, it was routed — it started executing
    // but hung waiting for infrastructure (e.g., rc, start, aspire)
    if (result.timedOut) return;

    const output = result.stdout + result.stderr;
    expect(output.toLowerCase()).not.toContain('unknown command');
    expect(output).not.toMatch(MISSING_MODULE_RE);
  }

  function isDependencyInstalled(cli: InstalledCli | undefined, dependency: string): boolean {
    return Boolean(findDependencyPath(cli, dependency));
  }

  function findDependencyPath(cli: InstalledCli | undefined, dependency: string): string | undefined {
    if (!cli) return undefined;

    return [
      join(cli.tempDir, 'node_modules', dependency),
      join(cli.tempDir, 'node_modules', '@sidanmor', 'lemmings-cli', 'node_modules', dependency),
    ].find(path => existsSync(path));
  }

  // ============================================================================
  // PHASE 1.5 — PUBLISH SAFETY CHECKS
  // These prevent broken packages from reaching npm.
  // ============================================================================

  it('squad-cli has no file: dependencies (breaks global installs)', () => {
    expect(installedCli).toBeDefined();
    const pkgPath = join(installedCli!.tempDir, 'node_modules', '@sidanmor', 'lemmings-cli', 'package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const deps = pkg.dependencies || {};
    for (const [name, version] of Object.entries(deps)) {
      expect(String(version), `${name} has file: dependency — will break global installs`)
        .not.toMatch(/^file:/);
    }
  });

  it('squad-sdk resolves as a real package (not a workspace link)', () => {
    expect(installedCli).toBeDefined();
    const sdkPkg = join(installedCli!.tempDir, 'node_modules', '@bradygaster', 'squad-sdk', 'package.json');
    expect(existsSync(sdkPkg), 'squad-sdk not installed as dependency of squad-cli').toBe(true);
    const pkg = JSON.parse(readFileSync(sdkPkg, 'utf8'));
    expect(pkg.name).toBe('@bradygaster/squad-sdk');
    const probe = 'import { isSwarmRoster } from "@bradygaster/squad-sdk"; console.log(typeof isSwarmRoster)';
    expect(execFileSync(process.execPath, ['--input-type=module', '-e', probe], {
      cwd: installedCli!.tempDir, env: NO_COLOR_ENV, encoding: 'utf8',
    }).trim()).toBe('function');
  });

  // ============================================================================
  // PHASE 2 — SMOKE TESTS
  // ============================================================================

  it('a timed-out command never reports a successful exit', () => {
    const result = runCommand(
      ['setTimeout(() => {}, 10_000)'],
      { tempDir: process.cwd(), cliEntryPath: '-e' },
      50,
    );
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).toBeNull();
    expectCommandRouted(result);
  });

  it.each([
    ['--version', /^\d+\.\d+\.\d+/],
    ['--help', /Usage: lemmings \[command\]/],
  ] as const)('packed lemmings %s exits 0 via the installed npm shim', (flag, expected) => {
    const shim = process.platform === 'win32' ? '.\\node_modules\\.bin\\lemmings.cmd' : './node_modules/.bin/lemmings';
    const stdout = execSync(`${shim} ${flag}`, {
      cwd: installedCli!.tempDir, env: NO_COLOR_ENV, encoding: 'utf8', timeout: EXIT_COMMAND_TIMEOUT_MS,
    });
    expect(stdout).toMatch(expected);
  }, EXIT_COMMAND_TIMEOUT_MS + 2_000);

  // All commands that should be routable
  const COMMANDS = [
    'init',
    'upgrade',
    'migrate',
    'triage',
    'loop',
    'cast',
    'hire',
    'export',
    'import',
    'plugin',
    'copilot',
    'scrub-emails',
    'status',
    'build',
    'start',
    'nap',
    'doctor',
    'aspire',
    'link',
    'rc',
    'copilot-bridge',
    'init-remote',
    'rc-tunnel',
  ];

  for (const cmd of COMMANDS) {
    it(`command "${cmd}" is routable`, () => {
      const result = runCommand([cmd]);
      expectCommandRouted(result);
    });
  }

  it('start command gracefully handles forced-missing node-pty', () => {
    expect(installedCli).toBeDefined();

    const nodePtyPath = findDependencyPath(installedCli, 'node-pty');
    if (!nodePtyPath) {
      const result = runCommand(['start']);
      expect(result.timedOut).not.toBe(true);

      const output = result.stdout + result.stderr;
      expect(output).toMatch(/node-pty not available/i);
      expect(output).not.toMatch(MISSING_MODULE_RE);
      return;
    }

    const hiddenNodePtyPath = `${nodePtyPath}-forced-missing`;
    renameSync(nodePtyPath, hiddenNodePtyPath);

    try {
      expect(isDependencyInstalled(installedCli, 'node-pty')).toBe(false);

      const result = runCommand(['start']);
      expect(result.timedOut).not.toBe(true);

      const output = result.stdout + result.stderr;
      expect(output).toMatch(/node-pty not available/i);
      expect(output).not.toMatch(MISSING_MODULE_RE);
    } finally {
      renameSync(hiddenNodePtyPath, nodePtyPath);
    }
  });

  // Aliases
  it('alias "watch" routes same as "triage"', () => {
    const watchResult = runCommand(['watch']);
    const triageResult = runCommand(['triage']);
    expectCommandRouted(watchResult);
    expectCommandRouted(triageResult);
    // Both should fail in the same way (no .squad/ dir or similar)
    // Just verify they're both routed
  });

  it('alias "remote-control" routes same as "rc"', () => {
    const remoteControlResult = runCommand(['remote-control']);
    const rcResult = runCommand(['rc']);
    expectCommandRouted(remoteControlResult);
    expectCommandRouted(rcResult);
  });

  it('unknown command produces "Unknown command" error', () => {
    const result = runCommand(['banana']);
    const output = result.stdout + result.stderr;
    expect(output.toLowerCase()).toContain('unknown command');
    expect(result.exitCode).not.toBe(0);
  });
});

it('links only lemmings and leaves upstream shims pointing at their original package', () => {
  const fork = join(process.cwd(), 'packages', 'squad-cli');
  const root = mkdtempSync(join(tmpdir(), 'lemmings-npm-bins-'));
  const env = { ...NO_COLOR_ENV, npm_config_cache: join(root, 'cache'), npm_config_offline: 'true' };
  const consumer = join(root, 'consumer');
  const upstream = join(root, 'upstream');
  const npm = (cmd: string) => execSync(`npm ${cmd}`, { cwd: consumer, env, encoding: 'utf8' });
  try {
    mkdirSync(consumer);
    mkdirSync(upstream);
    writeFileSync(join(upstream, 'package.json'), JSON.stringify({
      name: '@bradygaster/squad-cli', version: '0.0.0-test',
      bin: { squad: 'upstream.cjs', 'squad-cli': 'upstream.cjs', 'squad-test': 'upstream.cjs' },
    }));
    writeFileSync(join(upstream, 'upstream.cjs'), '#!/usr/bin/env node\nconsole.log("upstream fixture");\n', { mode: 0o755 });
    writeFileSync(join(consumer, 'package.json'), JSON.stringify({
      private: true, scripts: { old: 'squad', fork: 'lemmings', alias: 'squad-cli', testAlias: 'squad-test' },
    }));
    npm('install --ignore-scripts --no-audit --no-fund --install-links=false "../upstream"');
    expect(npm('run --silent old').trim()).toBe('upstream fixture');
    npm(`install --ignore-scripts --no-audit --no-fund --install-links=false "${fork}"`);
    // npm scripts resolve the real generated .bin shims (.cmd on Windows), not `node cli-entry.js`.
    expect(existsSync(join(consumer, 'node_modules', '.bin', process.platform === 'win32' ? 'lemmings.cmd' : 'lemmings'))).toBe(true);
    expect(npm('run --silent fork -- init --help')).toContain('Usage: lemmings init');
    expect(existsSync(join(consumer, '.squad'))).toBe(false);
    for (const script of ['old', 'alias', 'testAlias']) {
      expect(npm(`run --silent ${script}`).trim()).toBe('upstream fixture');
    }
    const pkg = JSON.parse(readFileSync(join(consumer, 'node_modules', '@sidanmor', 'lemmings-cli', 'package.json'), 'utf8'));
    expect(Object.keys(pkg.bin)).toEqual(['lemmings']);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 90_000);
