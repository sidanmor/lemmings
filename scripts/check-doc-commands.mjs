#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Find references to root npm scripts that do not exist. */
export function unknownCommands(markdown, scripts) {
  return [...markdown.matchAll(/\bnpm\s+run\s+([A-Za-z0-9][\w:-]*)/g)]
    .filter(match => !Object.hasOwn(scripts, match[1]))
    .map(match => ({
      command: match[1],
      line: markdown.slice(0, match.index).split('\n').length,
    }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const markdown = readFileSync(new URL('../CONTRIBUTING.md', import.meta.url), 'utf8');
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const failures = unknownCommands(markdown, scripts);
  for (const { command, line } of failures) {
    console.error(`CONTRIBUTING.md:${line}: npm script "${command}" does not exist.`);
  }
  if (failures.length) process.exitCode = 1;
  else console.log('Contributor npm commands match package.json.');
}
