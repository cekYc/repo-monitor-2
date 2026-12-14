import type { Octokit } from "@octokit/rest";
import { serverCache } from "./cache";
import { healthReport, scoreRepo, type HealthResult, type RepoHealth } from "./health";

const pending = new Map<string, Promise<HealthResult>>();

/** An explicit recheck can replace a stale report, but never starts a second
 * scan while the result is fresh or the same scan is still running. */
export async function cachedHealth(key: string, refresh: boolean, scan: () => Promise<HealthResult>) {
  const cached = serverCache.get<HealthResult>(key);
  if (cached.status === "fresh" || (cached.status === "stale" && !refresh)) {
    return { result: cached.data, status: cached.status === "fresh" ? "HIT" : "STALE" };
  }
  const existing = pending.get(key);
  if (existing) return { result: await existing, status: "HIT" };

  const operation = scan();
  pending.set(key, operation);
  try {
    const result = await operation;
    const partial = result.repos.some((repo) => Object.values(repo.checks).includes(null));
    if (partial) serverCache.set(key, result, 60_000, 60_000);
    else serverCache.set(key, result, 30 * 60_000, 2 * 60 * 60_000);
    return { result, status: "MISS" };
  } finally {
    pending.delete(key);
  }
}

export function githubStatus(error: unknown): number | undefined {
  if (error && typeof error === "object" && "status" in error && typeof error.status === "number") {
    if (error.status === 403) {
      const { response, message } = error as { response?: { headers?: Record<string, string> }; message?: string };
      const headers = response?.headers;
      if (headers?.["x-ratelimit-remaining"] === "0" || headers?.["retry-after"] || /rate limit/i.test(message ?? "")) {
        return 429;
      }
    }
    return error.status;
  }
}

/** Reuse the same six checks for the score and the work list. Process GitHub
 * calls sequentially. A quota error leaves the remaining remote checks unknown. */
export async function scanHealth(octokit: Octokit, username: string) {
  const repos: RepoHealth[] = [];
  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  let limited = false;

  async function verify(check: () => Promise<boolean | null>, missingOn404 = false) {
    if (limited) return null;
    try {
      return await check();
    } catch (error) {
      const status = githubStatus(error);
      if (status === 401) throw error;
      if (status === 429) limited = true;
      if (status === 404 && missingOn404) return false;
      return null;
    }
  }

  // Finish listing first so quota exhaustion during per-repo reads cannot
  // silently drop an entire page of repositories from the report.
  const allRepos: Awaited<ReturnType<typeof octokit.repos.listForUser>>["data"] = [];
  for (let page = 1; ; page++) {
    const { data } = await octokit.repos.listForUser({
      username, type: "owner", per_page: 100, page, sort: "pushed",
    });
    allRepos.push(...data.filter((repo) => !repo.fork && !repo.private));
    if (data.length < 100) break;
  }

  for (const repo of allRepos) {
    const target = { owner: username, repo: repo.name };
    const hasReadme = await verify(async () => {
      await octokit.repos.getReadme(target);
      return true;
    }, true);
    const hasCI = await verify(async () => {
      const { data } = await octokit.git.getTree({
        ...target, tree_sha: repo.default_branch || "main", recursive: "1",
      });
      const found = data.tree.some(({ path }) =>
        path?.startsWith(".github/workflows/") && (path.endsWith(".yml") || path.endsWith(".yaml"))
      );
      return !found && data.truncated ? null : found;
    });
    const lastActivity = Date.parse(repo.pushed_at || repo.created_at || "");
    const issues = repo.open_issues_count;
    const stars = repo.stargazers_count;
    repos.push(scoreRepo(repo.name, {
      hasReadme,
      hasCI,
      hasLicense: repo.license === undefined ? null : !!repo.license,
      hasDescription: repo.description === undefined ? null : !!repo.description,
      recentUpdate: Number.isFinite(lastActivity) ? lastActivity > cutoff : null,
      lowIssueRatio: issues == null || stars == null ? null : issues / Math.max(stars, 1) < 2,
    }));
  }
  return { ...healthReport(username, repos), checkedAt: Date.now(), limited };
}
