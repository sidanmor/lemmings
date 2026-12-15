import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';

/** Untrusted contextual evidence, never authority or executable instructions. */
export interface EvidenceMemoryEntry {
  id: string;
  text: string;
  provenance: string[];
  verifiedAt: string;
  expiresAt?: string;
  fileConditions?: { path: string; sha256: string }[];
  tags?: string[];
}

export interface EvidenceMemorySelectionOptions {
  query: string;
  workingDirectory: string;
  maxEntries?: number;
  /** Budget for JSON-serialized entries, including provenance and conditions. */
  maxCharacters?: number;
  now?: Date | string;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nonempty(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${name} must be a nonempty string`);
  }
}

function timestamp(value: unknown, name: string): number {
  if (typeof value !== 'string') throw new TypeError(`${name} must be an ISO timestamp`);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  const parsed = Date.parse(value);
  if (!match || !Number.isFinite(parsed)) throw new TypeError(`${name} must be an ISO timestamp`);
  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = match;
  const monthNumber = Number(month);
  const yearNumber = Number(year);
  const leap = yearNumber % 4 === 0 && (yearNumber % 100 !== 0 || yearNumber % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (monthNumber < 1 || monthNumber > 12 || Number(day) < 1 ||
      Number(day) > days[monthNumber - 1]! || Number(hour) > 23 ||
      Number(minute) > 59 || Number(second) > 59 ||
      Number(offsetHour ?? 0) > 23 || Number(offsetMinute ?? 0) > 59) {
    throw new TypeError(`${name} must be an ISO timestamp`);
  }
  return parsed;
}

function relativeFile(value: unknown): asserts value is string {
  nonempty(value, 'fileConditions.path');
  // Apply both platforms' rules even when a memory file moves between hosts.
  if (path.posix.isAbsolute(value) || path.win32.isAbsolute(value) ||
      value.includes(':') || /[\u0000-\u001f]/u.test(value) ||
      value.split(/[\\/]/u).some(part => part === '' || part === '.' || part === '..' || /[. ]$/u.test(part))) {
    throw new TypeError('fileConditions.path must be a safe relative workspace file path');
  }
}

function validateEntry(value: unknown): asserts value is EvidenceMemoryEntry {
  if (!record(value)) throw new TypeError('Evidence memory entry must be an object');
  const allowed = new Set(['id', 'text', 'provenance', 'verifiedAt', 'expiresAt', 'fileConditions', 'tags']);
  if (Object.keys(value).some(key => !allowed.has(key))) throw new TypeError('Unknown evidence memory entry field');
  nonempty(value.id, 'id');
  nonempty(value.text, 'text');
  if (!Array.isArray(value.provenance) || value.provenance.length === 0) {
    throw new TypeError('provenance must be a nonempty string array');
  }
  for (const source of value.provenance) nonempty(source, 'provenance source');
  timestamp(value.verifiedAt, 'verifiedAt');
  if (value.expiresAt !== undefined) timestamp(value.expiresAt, 'expiresAt');
  if (value.tags !== undefined) {
    if (!Array.isArray(value.tags)) throw new TypeError('tags must be a string array');
    for (const tag of value.tags) nonempty(tag, 'tag');
  }
  if (value.fileConditions !== undefined) {
    if (!Array.isArray(value.fileConditions)) throw new TypeError('fileConditions must be an array');
    for (const condition of value.fileConditions) {
      if (!record(condition) || Object.keys(condition).some(key => key !== 'path' && key !== 'sha256')) {
        throw new TypeError('fileConditions must contain path and sha256 objects');
      }
      relativeFile(condition.path);
      if (typeof condition.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(condition.sha256)) {
        throw new TypeError('fileConditions.sha256 must be a lowercase SHA-256 hash');
      }
    }
  }
}

function missing(error: unknown): boolean {
  return record(error) && (error.code === 'ENOENT' || error.code === 'ENOTDIR');
}

async function matchesFile(root: string, condition: { path: string; sha256: string }): Promise<boolean> {
  const parts = condition.path.split(/[\\/]/u);
  let current = root;
  try {
    for (const [index, part] of parts.entries()) {
      current = path.join(current, part);
      const stat = await lstat(current);
      if (stat.isSymbolicLink()) throw new Error('Evidence memory fileConditions cannot traverse symbolic links or junctions');
      if (index < parts.length - 1 && !stat.isDirectory()) return false;
    }
    const canonical = await realpath(current);
    const relative = path.relative(root, canonical);
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith(`..${path.sep}`)) {
      throw new Error('Evidence memory fileConditions resolve outside the workspace');
    }
    const before = await lstat(current);
    if (!before.isFile()) throw new Error('Evidence memory fileConditions must reference regular files');
    const handle = await open(current, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino ||
          await realpath(current) !== canonical) {
        throw new Error('Evidence memory file changed during verification');
      }
      return createHash('sha256').update(await handle.readFile()).digest('hex') === condition.sha256;
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}

function tokens(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

/** Select bounded, relevant evidence as data; stale evidence is omitted, malformed input throws. */
export async function selectEvidenceMemory(
  entries: readonly EvidenceMemoryEntry[],
  options: EvidenceMemorySelectionOptions,
): Promise<EvidenceMemoryEntry[]> {
  if (!Array.isArray(entries)) throw new TypeError('entries must be an array');
  if (!record(options)) throw new TypeError('options must be an object');
  if (typeof options.query !== 'string') throw new TypeError('query must be a string');
  nonempty(options.workingDirectory, 'workingDirectory');
  const maxEntries = options.maxEntries === undefined ? 5 : options.maxEntries;
  const maxCharacters = options.maxCharacters === undefined ? 8000 : options.maxCharacters;
  for (const [name, value] of [['maxEntries', maxEntries], ['maxCharacters', maxCharacters]] as const) {
    if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(`${name} must be a nonnegative safe integer`);
  }
  const now = options.now === undefined ? Date.now()
    : options.now instanceof Date ? options.now.getTime() : timestamp(options.now, 'now');
  if (!Number.isFinite(now)) throw new TypeError('now must be a valid Date or ISO timestamp');
  const ids = new Set<string>();
  for (const entry of entries) {
    validateEntry(entry);
    if (ids.has(entry.id)) throw new TypeError(`Duplicate evidence memory id: ${entry.id}`);
    ids.add(entry.id);
  }
  const root = await realpath(options.workingDirectory);
  if (!(await lstat(root)).isDirectory()) throw new TypeError('workingDirectory must be a directory');
  const query = tokens(options.query);
  const ranked = entries.map((entry, index) => {
    const words = tokens([entry.text, ...(entry.tags ?? [])].join(' '));
    return { entry, index, score: [...query].filter(word => words.has(word)).length };
  }).filter(({ entry, score }) => score > 0 && Date.parse(entry.verifiedAt) <= now &&
    (entry.expiresAt === undefined || Date.parse(entry.expiresAt) > now))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const selected: EvidenceMemoryEntry[] = [];
  let characters = 0;
  for (const { entry } of ranked) {
    if (selected.length >= maxEntries) break;
    const size = JSON.stringify(entry).length;
    if (characters + size > maxCharacters) continue;
    let valid = true;
    for (const condition of entry.fileConditions ?? []) {
      if (!await matchesFile(root, condition)) {
        valid = false;
        break;
      }
    }
    if (valid) {
      selected.push(entry);
      characters += size;
    }
  }
  return selected;
}
