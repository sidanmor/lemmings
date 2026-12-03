/**
 * M4-11: Migration for install path changes
 * Detects current install method and generates migration instructions.
 */

export type InstallMethod = 'npx-github' | 'npm-global' | 'npm-local' | 'unknown';

export interface MigrationStep {
  description: string;
  command?: string;
  manual?: boolean;
}

export interface MigrationPlan {
  from: InstallMethod;
  to: InstallMethod;
  steps: MigrationStep[];
}

/**
 * Detect the current install method based on environment heuristics.
 */
export function detectInstallMethod(): InstallMethod {
  // Check for npm global prefix
  const execPath = process.argv[1] ?? '';
  const npmGlobalPrefix = process.env.npm_config_prefix ?? '';

  if (process.env.npm_execpath?.includes('npx') || execPath.includes('_npx')) {
    return 'npx-github';
  }

  if (npmGlobalPrefix && execPath.startsWith(npmGlobalPrefix)) {
    return 'npm-global';
  }

  if (execPath.includes('node_modules')) {
    return 'npm-local';
  }

  return 'unknown';
}

/**
 * Generate a migration plan between install methods.
 */
export function migrateInstallPath(from: InstallMethod, to: InstallMethod): MigrationPlan {
  if (from === to) {
    return { from, to, steps: [{ description: 'No migration needed — already using this install method' }] };
  }

  if (from === 'unknown') {
    return { from, to, steps: [{ description: 'Cannot determine current install method; perform a fresh install', manual: true }] };
  }

  if (to === 'npm-global') {
    return { from, to, steps: [
      { description: 'From the fork checkout, build and link lemmings with its SDK', command: 'npm ci && npm run dev:link' },
      { description: 'In the target project, verify the linked CLI', command: 'lemmings --version' },
    ] };
  }
  if (to === 'npm-local') {
    return { from, to, steps: [
      { description: 'Obtain matching SDK and CLI tarballs from the same fork build', manual: true },
      { description: 'Install both local tarballs together in the target project', command: 'npm install --save-dev "<path-to-sdk.tgz>" "<path-to-cli.tgz>"' },
      { description: 'Run lemmings through a project npm script, without downloading a CLI', manual: true },
    ] };
  }
  return { from, to, steps: [{ description: 'This private fork does not support registry or GitHub npx installs. Keep the existing install.', manual: true }] };
}

/**
 * Generate user-facing markdown migration instructions.
 */
export function generateMigrationInstructions(from: InstallMethod, to: InstallMethod): string {
  const plan = migrateInstallPath(from, to);
  const lines: string[] = [];

  lines.push(`# Migrate from \`${from}\` to \`${to}\``);
  lines.push('');

  if (plan.steps.length === 1 && from === to) {
    lines.push('No migration needed — you are already using this install method.');
    return lines.join('\n') + '\n';
  }

  for (let i = 0; i < plan.steps.length; i++) {
    const step = plan.steps[i]!;
    lines.push(`${i + 1}. ${step.description}`);
    if (step.command) {
      lines.push('');
      lines.push('   ```bash');
      lines.push(`   ${step.command}`);
      lines.push('   ```');
      lines.push('');
    }
    if (step.manual) {
      lines.push('   *(manual step)*');
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}
