import type { Octokit } from "@octokit/rest";
import { serverCache } from "./cache";
import { githubStatus } from "./health-scan";
import type { ResumeScan } from "./resume";

const pending = new Map<string, Promise<ResumeScan>>();

// Do not serve stale suggestions or allow repeated clicks to bypass the TTL.
export async function cachedResume(key: string, scan: () => Promise<ResumeScan>) {
  const hit = serverCache.get<ResumeScan>(key);
  if (hit.status === "fresh" && hit.data) return hit.data;
  const existing = pending.get(key);
  if (existing) return existing;
  const operation = scan();
  pending.set(key, operation);
  try {
    const result = await operation;
    const ttl = result.limited || !result.branches || !result.issues ? 60_000 : 600_000;
    serverCache.set(key, result, ttl, ttl);
    return result;
  } finally {
    pending.delete(key);
  }
}

export async function scanResume(
  client: Octokit, owner: string, repo: string, defaultBranch: string | null,
): Promise<ResumeScan> {
  const target = { owner, repo };
  const result: ResumeScan = {
    defaultBranch, checkedAt: Date.now(), pulls: null, issues: null, branches: null,
    moreWork: false, moreBranches: false, limited: false,
  };
  function observe(headers: { "x-ratelimit-remaining"?: string | number }) {
    if (Number(headers["x-ratelimit-remaining"]) <= 3) result.limited = true;
  }
  function failure(error: unknown) {
    const status = githubStatus(error);
    if (status === 401) throw error;
    if (status === 429) result.limited = true;
  }
  // Only reports cached before this feature lack the default branch.
  if (!result.defaultBranch) {
    try {
      const { data, headers } = await client.repos.get(target);
      observe(headers);
      if (data.archived || data.fork) return result;
      result.defaultBranch = data.default_branch;
    } catch (error) {
      failure(error);
      return result;
    }
    if (result.limited) return result;
  }
  // One endpoint supplies open PRs *and* issues. Keep both samples disjoint.
  try {
    const { data, headers } = await client.issues.listForRepo({
      ...target, state: "open", sort: "updated", direction: "desc", per_page: 50,
    });
    observe(headers);
    result.moreWork = !!headers.link?.includes('rel="next"');
    result.pulls = [];
    result.issues = [];
    for (const { number, title, pull_request } of data) {
      (pull_request ? result.pulls : result.issues).push({ number, title });
    }
  } catch (error) {
    failure(error);
  }
  if (result.limited) return result;
  try {
    if (result.defaultBranch) {
      const { data, headers } = await client.repos.listBranches({ ...target, per_page: 100 });
      observe(headers);
      result.moreBranches = !!headers.link?.includes('rel="next"');
      const head = data.find((b) => b.name === result.defaultBranch)?.commit.sha;
      result.branches = data
        .filter((b) => b.name !== result.defaultBranch && (!head || b.commit.sha !== head))
        .map((b) => b.name);
    }
  } catch (error) {
    failure(error);
  }
  return result;
}
