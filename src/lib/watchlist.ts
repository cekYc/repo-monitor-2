// Client-side watchlist + snapshot store (IndexedDB).
// Powers the "Monitor" half of the app: track a user or repo over time and
// diff each check against the previous snapshot. No backend required.

import type { UserAnalysis, RepoDeepAnalysis } from "./github";

export type WatchType = "user" | "repo";

export interface WatchItem {
  id: string; // "user:login" | "repo:owner/name" (lowercased)
  type: WatchType;
  label: string; // display label: "login" or "owner/name"
  avatarUrl?: string;
  addedAt: number;
}

export interface UserSnapshotData {
  analysisScope?: UserAnalysis["analysisScope"]; // Unknown on older checks.
  repoCount: number;
  totalStars: number;
  totalForks: number;
  totalBytes: number;
  followers: number;
  following: number;
  topLanguages: { name: string; value: number }[]; // top languages, %
  repoNames: string[];
}

export interface RepoSnapshotData {
  stars: number;
  forks: number;
  watchers: number;
  openIssues: number;
  openPRs: number;
  sizeKb: number;
  pushedAt: string;
  recentCommits: number; // commits in the recent window
  topLanguages: { name: string; value: number }[];
  latestReleaseTag: string | null;
  latestReleaseAt: string | null;
  releaseCount: number;
  contributorCount: number;
}

export type SnapshotData = UserSnapshotData | RepoSnapshotData;

export interface Snapshot {
  id?: number; // autoincrement
  watchId: string;
  type: WatchType;
  timestamp: number;
  data: SnapshotData;
}

// ---------------------------------------------------------------------------
// IndexedDB plumbing
// ---------------------------------------------------------------------------

const DB_NAME = "repo-monitor-db";
const STORE_WATCHES = "watches";
const STORE_SNAPSHOTS = "snapshots";
export const MAX_SNAPSHOTS_PER_ITEM = 60;

function isBrowser(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!isBrowser()) {
    return Promise.reject(new Error("IndexedDB is not available"));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    // Both local schema versions have the same watch and snapshot stores.
    // Read the installed version without downgrading a newer database.
    const req = indexedDB.open(DB_NAME);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_WATCHES)) {
        db.createObjectStore(STORE_WATCHES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        const snap = db.createObjectStore(STORE_SNAPSHOTS, {
          keyPath: "id",
          autoIncrement: true,
        });
        snap.createIndex("watchId", "watchId", { unique: false });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });

  return dbPromise;
}

function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const request = run(transaction.objectStore(store));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error);
      })
  );
}

// ---------------------------------------------------------------------------
// Watch CRUD
// ---------------------------------------------------------------------------

export function makeWatchId(type: WatchType, label: string): string {
  return `${type}:${label.toLowerCase()}`;
}

/** Lets the nav badge and any open list react to a watch toggled elsewhere. */
export const WATCHLIST_CHANGED_EVENT = "rm:watchlist-changed";

function announceChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WATCHLIST_CHANGED_EVENT));
  }
}

export async function addWatch(
  item: Omit<WatchItem, "addedAt"> & { addedAt?: number }
): Promise<WatchItem> {
  const record: WatchItem = { ...item, addedAt: item.addedAt ?? Date.now() };
  await tx(STORE_WATCHES, "readwrite", (s) => s.put(record));
  announceChange();
  return record;
}

export async function removeWatch(id: string): Promise<void> {
  await tx(STORE_WATCHES, "readwrite", (s) => s.delete(id));
  // Drop the item's snapshots too.
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_SNAPSHOTS, "readwrite");
    const index = transaction.objectStore(STORE_SNAPSHOTS).index("watchId");
    const cursorReq = index.openCursor(IDBKeyRange.only(id));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  announceChange();
}

export async function listWatches(): Promise<WatchItem[]> {
  if (!isBrowser()) return [];
  const all = await tx<WatchItem[]>(STORE_WATCHES, "readonly", (s) =>
    s.getAll()
  );
  return all.sort((a, b) => b.addedAt - a.addedAt);
}

export async function isWatched(id: string): Promise<boolean> {
  if (!isBrowser()) return false;
  const found = await tx<WatchItem | undefined>(STORE_WATCHES, "readonly", (s) =>
    s.get(id)
  );
  return !!found;
}

// ---------------------------------------------------------------------------
// Snapshot CRUD
// ---------------------------------------------------------------------------

export async function saveSnapshot(watch: WatchItem, snap: Omit<Snapshot, "id">): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([STORE_WATCHES, STORE_SNAPSHOTS], "readwrite");
    const source = transaction.objectStore(STORE_WATCHES).get(watch.id);
    const snapshots = transaction.objectStore(STORE_SNAPSHOTS);
    source.onsuccess = () => {
      // Do not attach an in-flight response to a removed or re-added watch.
      if (source.result?.addedAt !== watch.addedAt || snap.timestamp < watch.addedAt) return;
      snapshots.add(snap);
      const keys = snapshots.index("watchId").getAllKeys(watch.id);
      keys.onsuccess = () => {
        for (const id of keys.result.slice(0, -MAX_SNAPSHOTS_PER_ITEM)) snapshots.delete(id);
      };
    };
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function getSnapshots(watchId: string): Promise<Snapshot[]> {
  if (!isBrowser()) return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_SNAPSHOTS, "readonly");
    const index = transaction.objectStore(STORE_SNAPSHOTS).index("watchId");
    const req = index.getAll(IDBKeyRange.only(watchId));
    req.onsuccess = () =>
      resolve((req.result as Snapshot[]).sort((a, b) => a.timestamp - b.timestamp));
    req.onerror = () => reject(req.error);
  });
}

// ---------------------------------------------------------------------------
// Snapshot builders (from API payloads)
// ---------------------------------------------------------------------------

export function buildUserSnapshotData(a: UserAnalysis): UserSnapshotData {
  return {
    analysisScope: a.analysisScope,
    repoCount: a.totalRepos,
    totalStars: a.repos.reduce((s, r) => s + r.stargazers_count, 0),
    totalForks: a.repos.reduce((s, r) => s + r.forks_count, 0),
    totalBytes: a.totalBytes,
    followers: a.user.followers,
    following: a.user.following,
    topLanguages: a.overallLanguages
      .slice(0, 6)
      .map((l) => ({ name: l.name, value: l.value })),
    repoNames: a.repos.map((r) => r.name).sort(),
  };
}

export function buildRepoSnapshotData(d: RepoDeepAnalysis): RepoSnapshotData {
  return {
    stars: d.stars,
    forks: d.forks,
    watchers: d.watchers,
    openIssues: d.openIssues,
    openPRs: d.openPRs,
    sizeKb: d.sizeKb,
    pushedAt: d.pushedAt,
    recentCommits: d.recentCommits,
    topLanguages: d.languages
      .slice(0, 6)
      .map((l) => ({ name: l.name, value: l.value })),
    latestReleaseTag: d.releases[0]?.tag ?? null,
    latestReleaseAt: d.releases[0]?.publishedAt ?? null,
    releaseCount: d.releaseCount,
    contributorCount: d.contributorCount,
  };
}

// ---------------------------------------------------------------------------
// Diffing
// ---------------------------------------------------------------------------

export interface MetricDelta {
  key: string;
  before: number;
  after: number;
  delta: number;
}

export interface LanguageShift {
  name: string;
  before?: number;
  after?: number;
}

export interface WatchDiff {
  type: WatchType;
  hasChanges: boolean;
  sinceTimestamp: number;
  metrics: MetricDelta[];
  addedRepos: string[];
  removedRepos: string[];
  newReleaseTag: string | null;
  pushed: boolean;
  languageShifts: LanguageShift[];
}

function metric(key: string, before: number, after: number): MetricDelta {
  return { key, before, after, delta: after - before };
}

export function differentScope(prev: Snapshot, curr: Snapshot): boolean {
  const before = "repoCount" in prev.data && prev.data.analysisScope;
  const after = "repoCount" in curr.data && curr.data.analysisScope;
  return !!before && !!after && before !== after;
}

function languageShifts(
  before: { name: string; value: number }[],
  after: { name: string; value: number }[],
  includeUnchanged: boolean,
): LanguageShift[] {
  const beforeMap = new Map(before.map((l) => [l.name, l.value]));
  const afterMap = new Map(after.map((l) => [l.name, l.value]));
  const names = new Set([...beforeMap.keys(), ...afterMap.keys()]);
  const shifts: LanguageShift[] = [];
  for (const name of names) {
    const b = beforeMap.get(name);
    const a = afterMap.get(name);
    // A language outside the six stored entries has an unknown share.
    if (includeUnchanged || a === undefined || b === undefined || Math.abs(a - b) >= 0.5) {
      shifts.push({ name, before: b, after: a });
    }
  }
  const byChange = (s: LanguageShift) => Math.abs((s.after ?? 0) - (s.before ?? 0));
  return shifts.sort((x, y) => includeUnchanged
    ? (y.after ?? -1) - (x.after ?? -1)
    : byChange(y) - byChange(x));
}

/** The compact watch row hides unchanged values. Time Machine needs both endpoints. */
export function computeDiff(prev: Snapshot, curr: Snapshot, includeUnchanged = false): WatchDiff {
  if (prev.type === "user" && curr.type === "user") {
    const b = prev.data as UserSnapshotData;
    const a = curr.data as UserSnapshotData;
    const beforeRepos = new Set(b.repoNames);
    const afterRepos = new Set(a.repoNames);
    const addedRepos = a.repoNames.filter((n) => !beforeRepos.has(n));
    const removedRepos = b.repoNames.filter((n) => !afterRepos.has(n));
    const metrics = [
      metric("repoCount", b.repoCount, a.repoCount),
      metric("totalStars", b.totalStars, a.totalStars),
      metric("totalForks", b.totalForks, a.totalForks),
      metric("followers", b.followers, a.followers),
      metric("totalBytes", b.totalBytes, a.totalBytes),
    ];
    const shifts = languageShifts(b.topLanguages, a.topLanguages, false);
    return {
      type: "user",
      sinceTimestamp: prev.timestamp,
      metrics: includeUnchanged ? metrics : metrics.filter((m) => m.delta !== 0),
      addedRepos,
      removedRepos,
      newReleaseTag: null,
      pushed: false,
      languageShifts: includeUnchanged ? languageShifts(b.topLanguages, a.topLanguages, true) : shifts,
      hasChanges:
        metrics.some((m) => m.delta !== 0) ||
        addedRepos.length > 0 ||
        removedRepos.length > 0 ||
        shifts.length > 0,
    };
  }

  const b = prev.data as RepoSnapshotData;
  const a = curr.data as RepoSnapshotData;
  const metrics = [
    metric("stars", b.stars, a.stars),
    metric("forks", b.forks, a.forks),
    metric("watchers", b.watchers, a.watchers),
    metric("openIssues", b.openIssues, a.openIssues),
    metric("openPRs", b.openPRs, a.openPRs),
    metric("releaseCount", b.releaseCount, a.releaseCount),
    metric("contributorCount", b.contributorCount, a.contributorCount),
  ];
  const shifts = languageShifts(b.topLanguages, a.topLanguages, false);
  const newReleaseTag =
    a.latestReleaseTag && a.latestReleaseTag !== b.latestReleaseTag
      ? a.latestReleaseTag
      : null;
  const pushed = a.pushedAt !== b.pushedAt;
  return {
    type: "repo",
    sinceTimestamp: prev.timestamp,
    metrics: includeUnchanged ? metrics : metrics.filter((m) => m.delta !== 0),
    addedRepos: [],
    removedRepos: [],
    newReleaseTag,
    pushed,
    languageShifts: includeUnchanged ? languageShifts(b.topLanguages, a.topLanguages, true) : shifts,
    hasChanges:
      metrics.some((m) => m.delta !== 0) || shifts.length > 0 || !!newReleaseTag || pushed,
  };
}
