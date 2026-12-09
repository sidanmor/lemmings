import { createHash } from 'node:crypto';
import { relative } from 'node:path';
import type { StorageProvider } from './storage-provider.js';

type LockStore = { lockAsync?: (key: string) => Promise<() => void> };
type LockProvider = StorageProvider & {
  createLockStore?: (anchor: string) => LockStore | Promise<LockStore>;
};

const queues = new WeakMap<StorageProvider, Map<string, Promise<void>>>();

/** Serialize a file update, using the provider's shared lock when available. */
export async function withStorageFileLock<T>(
  storage: StorageProvider,
  anchor: string,
  file: string,
  update: () => Promise<T>,
): Promise<T> {
  const path = relative(anchor, file).replace(/\\/g, '/');
  const identity = process.platform === 'win32' || process.platform === 'darwin' ? path.toLowerCase() : path;
  const key = createHash('sha256').update(identity).digest('hex');
  const store = await (storage as LockProvider).createLockStore?.(anchor);
  if (store) {
    if (!store.lockAsync) throw new Error('Storage lock provider does not support asynchronous locking.');
    const release = await store.lockAsync(`backend/locks/file-${key}`);
    try { return await update(); } finally { release(); }
  }

  let pending = queues.get(storage);
  if (!pending) queues.set(storage, pending = new Map());
  const previous = pending.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>(resolve => { release = resolve; });
  pending.set(key, current);
  await previous;
  try {
    return await update();
  } finally {
    release();
    if (pending.get(key) === current) pending.delete(key);
  }
}
