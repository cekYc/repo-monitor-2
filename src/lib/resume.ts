import type { RepoInfo } from "./github";

export type OpenWork = { number: number; title: string };

export interface ResumeScan {
  checkedAt: number;
  defaultBranch: string | null;
  // null means the request failed or was skipped, never zero open items.
  pulls: OpenWork[] | null;
  issues: OpenWork[] | null;
  branches: string[] | null;
  moreWork: boolean;
  moreBranches: boolean;
  limited: boolean;
}

export function lastCommit(repo: RepoInfo): string | null {
  // A failed commit lookup may set lastMaintenance to pushed_at. Never use
  // push time as a commit date. Legacy reports have only sampled UTC days.
  const date = repo.lastCommitAt === undefined
    ? repo.advancedMetrics?.commitDates.at(-1)
    : repo.lastCommitAt;
  return date && Number.isFinite(Date.parse(date)) ? date : null;
}

export function recentProjects(repos: RepoInfo[]) {
  const time = (r: RepoInfo) => Date.parse(lastCommit(r) ?? "") || 0;
  return repos.filter((r) => !r.archived && !r.isContributed)
    .sort((a, b) => time(b) - time(a) || a.name.localeCompare(b.name));
}

export function incomplete(scan: ResumeScan) {
  return !scan.pulls || !scan.issues || !scan.branches || scan.moreWork || scan.moreBranches;
}

export function nextStep(scan: ResumeScan) {
  // The issues endpoint returns both types, newest update first. Choose only
  // observed work. No inactivity threshold or inference about merge status.
  const pull = scan.pulls?.[0];
  if (pull) return { kind: "pull", label: "#" + pull.number + " · " + pull.title, path: "/pull/" + pull.number } as const;
  const issue = scan.issues?.[0];
  if (issue) return { kind: "issue", label: "#" + issue.number + " · " + issue.title, path: "/issues/" + issue.number } as const;
  const branch = scan.branches?.[0];
  if (branch && scan.defaultBranch) {
    return {
      kind: "branch", label: branch,
      path: "/compare/" + encodeURIComponent(scan.defaultBranch) + "..." + encodeURIComponent(branch),
    } as const;
  }
  return null;
}
