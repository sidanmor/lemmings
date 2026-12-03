/**
 * Self-update check — Phase 1: background version check with notification.
 *
 * The private fork has no public npm release channel. Only use its own
 * cached status; never query upstream or suggest installing a CLI alone.
 *
 * Disable with: SQUAD_NO_UPDATE_CHECK=1
 *
 * @module cli/self-update
 */

import path from 'node:path';
import os from 'node:os';
import { FSStorageProvider } from '@bradygaster/squad-sdk';

const storage = new FSStorageProvider();
import { compareVersions } from './upgrade.js';
import { BOLD, RESET, DIM, YELLOW } from './core/output.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface CacheData {
  latestVersion: string;
  checkedAt: number;
}

/** Directory for squad CLI cache files. */
function getCacheDir(): string {
  const base = process.env.APPDATA
    ?? (process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : path.join(os.homedir(), '.config'));
  return path.join(base, 'lemmings-cli');
}

/** Path to the update-check cache file (shared with `squad update-check`). */
export function getCachePath(): string {
  return path.join(getCacheDir(), 'update-check.json');
}

/** Read cached version check result, if still valid. */
function readCache(): CacheData | null {
  try {
    const raw = storage.readSync(getCachePath());
    if (!raw) return null;
    const data: CacheData = JSON.parse(raw);
    if (Date.now() - data.checkedAt < CACHE_TTL_MS) {
      return data;
    }
  } catch {
    // Cache missing, corrupt, or expired — ignore
  }
  return null;
}

/** Write version check result to cache. */
export function writeCache(data: CacheData): void {
  try {
    const dir = getCacheDir();
    storage.mkdirSync(dir, { recursive: true });
    storage.writeSync(getCachePath(), JSON.stringify(data));
  } catch {
    // Non-critical — silently ignore write failures
  }
}

/** There is no registry version to fetch for this private fork. */
export async function fetchLatestVersion(): Promise<string | null> {
  return null;
}

/**
 * Check for updates and print a banner if a newer version is available.
 *
 * This function is designed to be fire-and-forget: it never throws,
 * never blocks the shell, and silently no-ops on any failure.
 *
 * @param currentVersion - The currently running CLI version
 */
export async function notifyIfUpdateAvailable(currentVersion: string): Promise<void> {
  try {
    // Respect opt-out
    if (process.env.SQUAD_NO_UPDATE_CHECK === '1') return;

    // Check cache first
    const cached = readCache();
    if (!cached) return;
    const latest = cached.latestVersion;

    // Only notify if strictly newer
    if (compareVersions(latest, currentVersion) > 0) {
      console.log(
        `\n${YELLOW}⚡${RESET} ${BOLD}Squad v${latest}${RESET} available ${DIM}(you have v${currentVersion})${RESET}` +
        `\n   Update the fork checkout, then run ${BOLD}npm ci && npm run dev:link${RESET} there.\n`,
      );
    }
  } catch {
    // Absolute safety net — never crash the CLI for an update check
  }
}
