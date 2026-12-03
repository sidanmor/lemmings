#!/usr/bin/env node

// Show deprecation only when invoked via npx/npm (not `node cli.js`)
if (process.env.npm_execpath) {
  console.error('\x1b[33m');
  console.error('⚠  DEPRECATION NOTICE');
  console.error('   Use lemmings for this fork; squad is the upstream CLI.');
  console.error('   From the fork checkout: npm ci && npm run dev:link');
  console.error('\x1b[0m');
}

// Forward to the built CLI entry point (auto-executes main())
import './packages/squad-cli/dist/cli-entry.js';