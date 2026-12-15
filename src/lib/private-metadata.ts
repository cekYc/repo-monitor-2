import { createHash } from "node:crypto";
import type { RestEndpointMethodTypes } from "@octokit/rest";
import { serverCache } from "./cache";
import type { Language, PrivateReport, PrivateRepo } from "./private-report";

type Endpoints = RestEndpointMethodTypes["apps"];
type Installation = Endpoints["listInstallationsForAuthenticatedUser"]["response"]["data"]["installations"][number];
type Repository = Endpoints["listInstallationReposForAuthenticatedUser"]["response"]["data"]["repositories"][number];
type Access = { appToken: string; appId: number; userId: number; ownerLogin?: string; signal?: AbortSignal };
const batch = 20;

export class MetadataError extends Error {
  constructor(public status: number) { super("Metadata unavailable"); }
}

function accepted(installation: Installation, appId: number) {
  const permissions = installation.permissions;
  return installation.app_id === appId && Number.isSafeInteger(installation.id) &&
    !installation.suspended_at && permissions?.metadata === "read" &&
    Object.keys(permissions).every(key => key === "metadata");
}

function project(repo: Repository, languages: Language[] | null): PrivateRepo {
  return {
    id: repo.id, fullName: repo.full_name,
    diskBytes: typeof repo.size === "number" ? repo.size * 1024 : null,
    languages, primary: repo.language ?? null, stars: repo.stargazers_count ?? 0,
    forks: repo.forks_count ?? 0, openItems: repo.open_issues_count ?? null,
    fork: repo.fork, archived: !!repo.archived, license: repo.license?.spdx_id ?? null,
    created: repo.created_at ?? null, pushed: repo.pushed_at ?? null, updated: repo.updated_at ?? null,
    topics: repo.topics ?? [], branch: repo.default_branch ?? null,
  };
}

// Only GitHub supplies identifiers. Never follow a redirect or an arbitrary pagination URL.
// Every batch checks the current grant before using even a cached language breakdown.
export async function privateReport(access: Access, offset = 0, send = fetch): Promise<PrivateReport> {
  const { appToken, appId, userId, ownerLogin } = access;
  if (!appToken.startsWith("ghu_")) throw new MetadataError(401);
  const scope = createHash("sha256").update(appToken).digest("hex");
  let remaining = Infinity;
  async function read<T>(path: string): Promise<T> {
    if (remaining <= 10) throw new MetadataError(429);
    const timeout = AbortSignal.timeout(12000);
    const res = await send("https://api.github.com" + path, {
      method: "GET", cache: "no-store", redirect: "error",
      signal: access.signal ? AbortSignal.any([access.signal, timeout]) : timeout,
      headers: { Authorization: "Bearer " + appToken, Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28" },
    });
    if (res.headers.has("x-ratelimit-remaining")) remaining = Number(res.headers.get("x-ratelimit-remaining"));
    if (!res.ok) throw new MetadataError(remaining === 0 || res.headers.has("retry-after") ? 429 : res.status);
    return res.json();
  }

  const installations: Installation[] = [];
  for (let page = 1; ; page++) {
    const data = await read<{ installations: Installation[]; total_count: number }>(
      "/user/installations?per_page=100&page=" + page);
    for (const item of data.installations) {
      if (item.suspended_at) continue;
      if (ownerLogin && item.account?.id !== userId) continue;
      if (!accepted(item, appId)) throw new MetadataError(403);
      installations.push(item);
    }
    if (page * 100 >= data.total_count || !data.installations.length) break;
  }
  const unique = new Map<number, Repository>();
  for (const installation of installations) {
    for (let page = 1; ; page++) {
      const data = await read<{ repositories: Repository[]; total_count: number }>(
        "/user/installations/" + installation.id + "/repositories?per_page=100&page=" + page);
      for (const repo of data.repositories) {
        if (ownerLogin && (repo.owner?.id !== userId ||
            repo.full_name?.split("/")[0].toLowerCase() !== ownerLogin.toLowerCase())) continue;
        if (repo.private !== true || (repo.visibility && repo.visibility !== "private") ||
            !Number.isSafeInteger(repo.id) || repo.disabled || !repo.full_name ||
            !/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(repo.full_name) || /\/\.{1,2}$/.test(repo.full_name)) continue;
        unique.set(repo.id, repo);
      }
      if (page * 100 >= data.total_count || !data.repositories.length) break;
    }
  }
  const ordered = [...unique.values()].sort((a,b) =>
    (b.pushed_at ?? "").localeCompare(a.pushed_at ?? "") || a.id - b.id);
  const repos: PrivateRepo[] = [];
  for (const repo of ordered.slice(offset, offset + batch)) {
    access.signal?.throwIfAborted();
    const key = ["private-languages", scope, userId, repo.id, repo.pushed_at].join(":");
    const cached = serverCache.get<Language[]>(key);
    if (cached.status === "fresh") {
      repos.push(project(repo, cached.data));
      continue;
    }
    try {
      const values = await read<Record<string, number>>("/repos/" + repo.full_name + "/languages");
      const languages = Object.entries(values)
        .filter(([, bytes]) => Number.isSafeInteger(bytes) && bytes > 0)
        .map(([name, bytes]) => ({ name, bytes })).sort((a,b) => b.bytes - a.bytes);
      serverCache.set(key, languages, 300000, 300000);
      repos.push(project(repo, languages));
    } catch (error) {
      access.signal?.throwIfAborted();
      if (error instanceof MetadataError && error.status < 500) throw error;
      repos.push(project(repo, null));
    }
  }
  // Discard an in-progress owner report if access, repository order or identity
  // changed between batches. Do not return raw GitHub objects to the browser.
  if (ownerLogin) {
    for (const repo of repos) repo.description = unique.get(repo.id)?.description ?? null;
  }
  const inventory = ownerLogin ? createHash("sha256").update(JSON.stringify(
    ordered.map(repo => [repo.id, repo.full_name, repo.pushed_at])
  )).digest("hex") : undefined;
  return { connected: installations.length > 0, repos, total: unique.size,
    more: offset + batch < unique.size, inventory };
}
