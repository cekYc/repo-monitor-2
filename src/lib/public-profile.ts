import { createHash } from "node:crypto";
import { serverCache } from "./cache";
import { validLogin, type PublicProject, type Showcase } from "./showcase";

const pending = new Map<string, Promise<Showcase>>();
const PAGE_LIMIT = 5;
type Payload = Record<string, unknown>;

export class PublicProfileError extends Error {
  constructor(readonly status: number) { super("Public profile unavailable"); }
}

function string(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

// Explicit field allowlist. Drop forks, uncertain visibility and transfers
// before caching, selecting or counting anything. Never spread GitHub objects.
function publicProjects(rows: unknown, login: string, userId: number): PublicProject[] {
  if (!Array.isArray(rows)) throw new PublicProfileError(502);
  const projects: PublicProject[] = [];
  for (const row of rows) {
    if (!row || row.private !== false || row.visibility !== "public" || row.fork !== false ||
        row.owner?.id !== userId || typeof row.owner.login !== "string" ||
        row.owner.login.toLowerCase() !== login.toLowerCase() ||
        !Number.isSafeInteger(row.id) || row.id <= 0 || typeof row.name !== "string" ||
        !/^[\w.-]{1,100}$/.test(row.name) || row.name === "." || row.name === "..") continue;
    projects.push({
      key: createHash("sha256").update("public-project:" + row.id).digest("hex").slice(0, 16),
      name: row.name, description: string(row.description), language: string(row.language),
      stars: Number.isSafeInteger(row.stargazers_count) ? row.stargazers_count : 0,
      forks: Number.isSafeInteger(row.forks_count) ? row.forks_count : 0,
      pushedAt: typeof row.pushed_at === "string" && Number.isFinite(Date.parse(row.pushed_at))
        ? row.pushed_at : null,
    });
  }
  return projects;
}

type Checked<T> = { data: T; etag: string | null; more: boolean };

// Always ask the anonymous endpoint to validate its last representation.
// Neither a cache hit alone nor a failed request authorizes showing old data.
async function verify<T>(
  path: string, key: string, project: (raw: unknown) => T, request: typeof fetch,
) {
  const cacheKey = "showcase:v1:" + key;
  const cached = serverCache.get<Checked<T>>(cacheKey).data;
  const res = await request("https://api.github.com" + path, {
    cache: "no-store", credentials: "omit", redirect: "error",
    headers: {
      Accept: "application/vnd.github+json", "User-Agent": "Repo-Monitor-Public",
      ...(cached?.etag ? { "If-None-Match": cached.etag } : {}),
    },
    signal: AbortSignal.timeout(9000),
  });
  const left = res.headers.get("x-ratelimit-remaining");
  const low = left !== null && Number(left) <= 3;
  if (res.status === 304 && cached?.etag) return { ...cached, low };
  if (!res.ok) {
    serverCache.delete(cacheKey);
    if (res.status === 403 || res.status === 429) throw new PublicProfileError(429);
    throw new PublicProfileError(res.status === 404 ? 404 : 502);
  }
  const result: Checked<T> = {
    data: project(await res.json()), etag: res.headers.get("etag"),
    more: !!res.headers.get("link")?.includes('rel="next"'),
  };
  if (result.etag) serverCache.set(cacheKey, result);
  else serverCache.delete(cacheKey);
  return { ...result, low };
}

async function readPublic(login: string, request: typeof fetch): Promise<Showcase> {
  const path = "/users/" + login;
  const account = await verify(path, login, (raw) => {
    const user = raw as Payload;
    if (!user || typeof user.login !== "string" || user.login.toLowerCase() !== login ||
        typeof user.id !== "number" || !Number.isSafeInteger(user.id) || user.id <= 0) {
      throw new PublicProfileError(404);
    }
    return { login: user.login, id: user.id, name: string(user.name), bio: string(user.bio) };
  }, request);
  if (account.low) throw new PublicProfileError(429);
  const { id, name, bio } = account.data;
  const projects = new Map<string, PublicProject>();
  let partial = false;
  for (let page = 1; page <= PAGE_LIMIT; page++) {
    const slice = await verify(
      path + "/repos?type=owner&sort=pushed&direction=desc&per_page=100&page=" + page,
      login + ":" + id + ":" + page,
      (rows) => publicProjects(rows, login, id), request,
    );
    for (const project of slice.data) projects.set(project.key, project);
    if (!slice.more) break;
    if (slice.low || page === PAGE_LIMIT) {
      partial = true;
      break;
    }
  }
  return {
    login: account.data.login, name, bio, avatar: "https://avatars.githubusercontent.com/u/" + id + "?s=240",
    projects: [...projects.values()], checkedAt: Date.now(), partial,
  };
}

export async function loadPublicProfile(username: string, request = fetch) {
  if (!validLogin(username)) throw new PublicProfileError(400);
  const login = username.toLowerCase();
  const existing = pending.get(login);
  if (existing) return existing;
  const operation = readPublic(login, request);
  pending.set(login, operation);
  try {
    return await operation;
  } finally {
    pending.delete(login);
  }
}
