// On-device persistence: IndexedDB via `idb`, with localStorage then memory fallbacks.
// Stores: attempts (append-only), sessions (current progress), feedbackCache, meta.
import { openDB, type IDBPDatabase } from 'idb';
import type { AttemptRecord, FeedbackResponse, Progress } from './types';

const DB_NAME = 'teamagi';
const DB_VERSION = 1;
const LS_PREFIX = 'teamagi:';

export type Backend = 'indexeddb' | 'localstorage' | 'memory';

interface KV {
  get<T>(store: string, key: string): Promise<T | undefined>;
  put(store: string, key: string, value: unknown): Promise<void>;
  del(store: string, key: string): Promise<void>;
  all<T>(store: string): Promise<T[]>;
  clear(): Promise<void>;
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
export const newId = uuid;

class IdbKV implements KV {
  constructor(private db: IDBPDatabase) {}
  async get<T>(store: string, key: string) {
    return (await this.db.get(store, key)) as T | undefined;
  }
  async put(store: string, key: string, value: unknown) {
    await this.db.put(store, value, key);
  }
  async del(store: string, key: string) {
    await this.db.delete(store, key);
  }
  async all<T>(store: string) {
    return (await this.db.getAll(store)) as T[];
  }
  async clear() {
    for (const s of ['attempts', 'sessions', 'feedbackCache', 'meta']) await this.db.clear(s);
  }
}

class LocalKV implements KV {
  private k = (store: string, key: string) => `${LS_PREFIX}${store}:${key}`;
  async get<T>(store: string, key: string) {
    const raw = localStorage.getItem(this.k(store, key));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }
  async put(store: string, key: string, value: unknown) {
    localStorage.setItem(this.k(store, key), JSON.stringify(value));
  }
  async del(store: string, key: string) {
    localStorage.removeItem(this.k(store, key));
  }
  async all<T>(store: string) {
    const out: T[] = [];
    const prefix = `${LS_PREFIX}${store}:`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) out.push(JSON.parse(localStorage.getItem(key) as string) as T);
    }
    return out;
  }
  async clear() {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(LS_PREFIX)) keys.push(key);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  }
}

export class MemoryKV implements KV {
  private m = new Map<string, unknown>();
  async get<T>(store: string, key: string) {
    return this.m.get(`${store}:${key}`) as T | undefined;
  }
  async put(store: string, key: string, value: unknown) {
    this.m.set(`${store}:${key}`, structuredCloneSafe(value));
  }
  async del(store: string, key: string) {
    this.m.delete(`${store}:${key}`);
  }
  async all<T>(store: string) {
    return [...this.m.entries()].filter(([k]) => k.startsWith(`${store}:`)).map(([, v]) => v as T);
  }
  async clear() {
    this.m.clear();
  }
}

const structuredCloneSafe = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

async function openBackend(): Promise<{ kv: KV; backend: Backend }> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('no indexedDB');
    const db = await openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('attempts')) d.createObjectStore('attempts');
        if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions');
        if (!d.objectStoreNames.contains('feedbackCache')) d.createObjectStore('feedbackCache');
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
      },
    });
    // Probe a write: some private modes open but refuse writes.
    await db.put('meta', Date.now(), 'probe');
    return { kv: new IdbKV(db), backend: 'indexeddb' };
  } catch (err) {
    console.warn('[storage] IndexedDB unavailable, falling back', err);
  }
  try {
    localStorage.setItem(LS_PREFIX + 'probe', '1');
    localStorage.removeItem(LS_PREFIX + 'probe');
    return { kv: new LocalKV(), backend: 'localstorage' };
  } catch (err) {
    console.warn('[storage] localStorage unavailable, using memory only', err);
  }
  return { kv: new MemoryKV(), backend: 'memory' };
}

export interface CachedFeedback {
  key: string;
  response: FeedbackResponse;
  at: number;
}

export class Store {
  private constructor(
    private kv: KV,
    readonly backend: Backend,
  ) {}
  /** Listeners notified when a write fails (UI shows "Progress won't be saved…"). */
  onWriteError: ((err: unknown) => void) | null = null;

  static async open(): Promise<Store> {
    const { kv, backend } = await openBackend();
    return new Store(kv, backend);
  }
  static inMemory(): Store {
    return new Store(new MemoryKV(), 'memory');
  }

  private async safePut(store: string, key: string, value: unknown) {
    try {
      await this.kv.put(store, key, value);
      return true;
    } catch (err) {
      console.warn('[storage] write failed', store, key, err);
      this.onWriteError?.(err);
      return false;
    }
  }

  async loadProgress(): Promise<Progress> {
    try {
      const p = await this.kv.get<Progress>('sessions', 'progress');
      if (p) return p;
    } catch (err) {
      console.warn('[storage] read failed', err);
    }
    const fresh: Progress = { learnerId: uuid(), welcomeSeen: false, completed: [], session: null };
    await this.safePut('sessions', 'progress', fresh);
    return fresh;
  }

  saveProgress(p: Progress) {
    return this.safePut('sessions', 'progress', p);
  }

  addAttempt(a: AttemptRecord) {
    return this.safePut('attempts', a.id, a);
  }

  async listAttempts(): Promise<AttemptRecord[]> {
    try {
      return (await this.kv.all<AttemptRecord>('attempts')).sort((a, b) => a.at - b.at);
    } catch {
      return [];
    }
  }

  async getFeedback(key: string): Promise<CachedFeedback | undefined> {
    try {
      return await this.kv.get<CachedFeedback>('feedbackCache', key);
    } catch {
      return undefined;
    }
  }

  putFeedback(key: string, response: FeedbackResponse) {
    return this.safePut('feedbackCache', key, { key, response, at: Date.now() } satisfies CachedFeedback);
  }

  /** Social profile record (token, handle, cached leaderboard, pending events) in `meta`. */
  async getSocial(): Promise<unknown> {
    try {
      return await this.kv.get<unknown>('meta', 'social');
    } catch {
      return undefined;
    }
  }

  putSocial(profile: unknown) {
    return this.safePut('meta', 'social', profile);
  }

  async deleteSocial() {
    try {
      await this.kv.del('meta', 'social');
      return true;
    } catch (err) {
      console.warn('[storage] delete failed', 'meta', 'social', err);
      this.onWriteError?.(err);
      return false;
    }
  }

  async exportAll() {
    return {
      exportedAt: new Date().toISOString(),
      backend: this.backend,
      progress: await this.kv.get<Progress>('sessions', 'progress'),
      attempts: await this.listAttempts(),
    };
  }

  async resetAll() {
    try {
      await this.kv.clear();
    } catch (err) {
      console.warn('[storage] reset failed', err);
    }
  }
}
