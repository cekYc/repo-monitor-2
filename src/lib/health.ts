/** Shared by the original health report, sample data and Action Center.
 * The order is also the column order of the maintenance matrix. */
export const healthWeights = {
  hasReadme: 25,
  hasLicense: 20,
  hasDescription: 15,
  hasCI: 20,
  recentUpdate: 10,
  lowIssueRatio: 10,
} as const;

export type HealthCheck = keyof typeof healthWeights;
export const healthChecks = Object.keys(healthWeights) as HealthCheck[];
// null = could not verify. Only an explicit false is actionable.
export type CheckResults = Record<HealthCheck, boolean | null>;

export interface RepoHealth {
  name: string;
  score: number;
  checks: CheckResults;
}

export interface HealthResult {
  username: string;
  overallScore: number;
  grade: "excellent" | "good" | "fair" | "poor";
  repos: RepoHealth[];
  checkedAt?: number;
  limited?: boolean;
}

export function scoreRepo(name: string, checks: CheckResults): RepoHealth {
  const score = healthChecks.reduce((sum, key) => sum + (checks[key] ? healthWeights[key] : 0), 0);
  return { name, score, checks };
}

export function healthReport(username: string, repos: RepoHealth[]): HealthResult {
  const overallScore = repos.length
    ? Math.round(repos.reduce((sum, repo) => sum + repo.score, 0) / repos.length)
    : 0;
  return {
    username,
    overallScore,
    grade: overallScore >= 80 ? "excellent" : overallScore >= 60 ? "good" : overallScore >= 40 ? "fair" : "poor",
    repos: [...repos].sort((a, b) => b.score - a.score),
  };
}

export function healthActions(repos: RepoHealth[]) {
  return repos.flatMap((repo) =>
    healthChecks.filter((key) => repo.checks[key] === false).map((key) => ({
      repo: repo.name, key, points: healthWeights[key],
    }))
  ).sort((a, b) => b.points - a.points || a.repo.localeCompare(b.repo, "en", { numeric: true }));
}
