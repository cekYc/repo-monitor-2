import type { RepoInfo } from "./github";

export const folderColors = ["coral", "teal", "blue", "gold", "violet"] as const;

export interface ProjectCollection {
  id: number;
  name: string;
  color: (typeof folderColors)[number];
  members: string[];
}

export interface CollectionLibrary {
  revision: number;
  items: ProjectCollection[];
}

export function repoKey(repo: RepoInfo) {
  return repo.id == null ? "name:" + repo.name.toLowerCase() : "id:" + repo.id;
}

// Resolve references from pre-ID reports on read. Retain unavailable members
// so a partial analysis can never implicitly remove a project on edit.
export function resolveMembers(items: ProjectCollection[], repos: RepoInfo[]) {
  const keys = new Map(repos.map((repo) => ["name:" + repo.name.toLowerCase(), repoKey(repo)]));
  return items.map((item) => ({
    ...item,
    members: [...new Set(item.members.map((key) => keys.get(key) ?? key))],
  }));
}

export function normalizeName(name: string) {
  return name.trim().replace(/\s+/g, " ").normalize("NFC");
}

export function hasName(items: ProjectCollection[], name: string, except?: number) {
  const fold = (s: string) => normalizeName(s).toLowerCase().replace(/i\u0307/g, "i");
  return items.some((item) => item.id !== except && fold(item.name) === fold(name));
}

// A separate database keeps both installed watchlist schemas untouched.
// Each workspace is keyed by report scope and profile. Only references are
// persisted, never a copy of the analysis or private repository metadata.
const STORE = "libraries";

export class CollectionConflict extends Error {}

function openCollections(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("repo-monitor-collections");
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Compare and replace in one read/write transaction. A stale dialog in another
// tab must not silently undo a more recent edit or resurrect a deleted folder.
async function access(scope: string, change?: CollectionLibrary): Promise<CollectionLibrary> {
  const db = await openCollections();
  try {
    return await new Promise<CollectionLibrary>((resolve, reject) => {
      const tx = db.transaction(STORE, change ? "readwrite" : "readonly");
      const store = tx.objectStore(STORE);
      const request = store.get(scope);
      let result: CollectionLibrary;
      let conflict = false;
      request.onsuccess = () => {
        result = request.result ?? { revision: 0, items: [] };
        if (!change) return;
        if (change.revision !== result.revision) {
          conflict = true;
          tx.abort();
          return;
        }
        result = { revision: result.revision + 1, items: change.items };
        store.put(result, scope);
      };
      tx.onabort = () => reject(conflict ? new CollectionConflict() : tx.error);
      tx.oncomplete = () => resolve(result);
    });
  } finally {
    db.close();
  }
}

export const readCollections = (scope: string) => access(scope);
export const saveCollections = (scope: string, change: CollectionLibrary) => access(scope, change);
