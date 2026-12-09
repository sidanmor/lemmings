import { configDefaults, defineConfig } from 'vitest/config';

export const integrationTests = [
  'test/gh-aw-*.test.ts',
  'test/docs-*.test.ts',
  'test/**/*integration*.test.ts',
  'test/**/*e2e*.test.ts',
  'test/*pack*smoke*.test.ts',
  'test/clients-real-cli.test.ts',
  'test/super-agent-swarm.test.ts',
  'test/acceptance/**/*.test.ts',
];

export default defineConfig({
  resolve: {
    // Historical tests import the old CLI specifier; exercise the fork's real exports
    // without installing upstream or registering an alias in consumers' node_modules.
    alias: { '@bradygaster/squad-cli': '@sidanmor/lemmings-cli' },
    // Force vitest to resolve @bradygaster/squad-sdk from the workspace root,
    // not from a duplicate copy under packages/squad-cli/node_modules/.
    // Without this, vi.mock('@bradygaster/squad-sdk') targets the root copy
    // but the code under test imports from the duplicate — bypassing the mock.
    dedupe: ['@bradygaster/squad-sdk'],
  },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['test/**/*.test.ts'], exclude: [...configDefaults.exclude, ...integrationTests] } },
      { extends: true, test: { name: 'integration', include: integrationTests, testTimeout: 30_000 } },
    ],
    globalSetup: ['test/setup/tracked-worktree-guard.ts'],
    // Redirect every profile-level directory Squad knows about into a temp dir before any
    // test loads, so no test can read or write the developer's real user profile.
    setupFiles: ['test/setup/profile-guard.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'html'],
      reportsDirectory: './coverage',
      include: ['src/**/*.ts', 'packages/*/src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.d.ts', '**/node_modules/**'],
    },
  },
});
