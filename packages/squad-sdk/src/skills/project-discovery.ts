import fs from 'node:fs';
import path from 'node:path';
import { FSStorageProvider } from '../storage/fs-storage-provider.js';
import type { StorageProvider } from '../storage/storage-provider.js';

export const PROJECT_SKILL_ROOTS = ['.squad', '.github', '.copilot', '.claude', '.agents'] as const;
export const normalizeSkillId = (id: string): string => id.normalize('NFKC').toLowerCase();
export const isSafeSkillId = (id: string): boolean => /^[\p{L}\p{N}_-]+$/u.test(id) && id !== '.' && id !== '..';

export interface ProjectSkillFile {
  id: string;
  file: string;
  content: string;
}

export function discoverSkillDirectory(
  skills: string,
  storage: StorageProvider = new FSStorageProvider(),
  accept: (entry: ProjectSkillFile) => boolean = () => true,
): ProjectSkillFile[] {
  const regular = (file: string, directory: boolean): boolean => {
    if (!(storage instanceof FSStorageProvider)) return directory ? storage.isDirectorySync(file) : storage.existsSync(file);
    try {
      const stat = fs.lstatSync(file);
      return !stat.isSymbolicLink() && (directory ? stat.isDirectory() : stat.isFile());
    } catch { return false; }
  };
  if (!regular(path.dirname(skills), true) || !regular(skills, true)) return [];
  const result = new Map<string, ProjectSkillFile>();
  for (const id of storage.listSync(skills).sort()) {
    const key = normalizeSkillId(id);
    if (!isSafeSkillId(id) || result.has(key) || !regular(path.join(skills, id), true)) continue;
    const filename = storage.listSync(path.join(skills, id)).sort()
      .find(name => name.toLowerCase() === 'skill.md');
    if (!filename) continue;
    const file = path.join(skills, id, filename);
    if (!regular(file, false)) continue;
    const content = storage.readSync(file);
    if (content !== undefined) {
      const entry = { id, file, content };
      if (accept(entry)) result.set(key, entry);
    }
  }
  return [...result.values()];
}

/** One level only; links are never traversed and rejected entries never participate in precedence. */
export function discoverProjectSkills(
  root: string,
  storage: StorageProvider = new FSStorageProvider(),
  squadDir = '.squad',
  accept: (entry: ProjectSkillFile) => boolean = () => true,
): ProjectSkillFile[] {
  const result = new Map<string, ProjectSkillFile>();
  for (const namespace of PROJECT_SKILL_ROOTS) {
    const parent = path.resolve(root, namespace === '.squad' ? squadDir : namespace);
    const skills = path.join(parent, 'skills');
    for (const entry of discoverSkillDirectory(skills, storage, accept)) {
      const key = normalizeSkillId(entry.id);
      if (!result.has(key)) result.set(key, entry);
    }
  }
  return [...result.values()];
}
