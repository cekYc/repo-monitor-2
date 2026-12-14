// This view model is deliberately independent of authenticated UserAnalysis,
// browser caches, workspaces and contributed repository data.
export interface PublicProject {
  key: string;
  name: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  pushedAt: string | null;
}

export interface Showcase {
  login: string;
  name: string | null;
  bio: string | null;
  avatar: string;
  projects: PublicProject[];
  checkedAt: number;
  partial: boolean;
}

export const MAX_FEATURED = 6;

export function validLogin(login: string) {
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login);
}

// Unknown keys (including projects that are no longer public) never enter
// the rendered page or the copy link. An explicit list never auto-fills.
export function selection(projects: PublicProject[], raw: string | null) {
  if (raw === null) {
    return [...projects].sort((a, b) => b.stars - a.stars ||
      (b.pushedAt ?? "").localeCompare(a.pushedAt ?? "")).slice(0, 3);
  }
  const byKey = new Map(projects.map((p) => [p.key, p]));
  return [...new Set(raw.split(",", MAX_FEATURED))].flatMap((key) => {
    const project = byKey.get(key);
    return project ? [project] : [];
  });
}

export function showcasePath(login: string, selected?: PublicProject[]) {
  const path = "/p/" + encodeURIComponent(login);
  return selected ? path + "?pick=" + selected.map((p) => p.key).join(",") : path;
}

export function publicSummary({ projects, checkedAt }: Showcase) {
  const counts = new Map<string, number>();
  let stars = 0;
  let recent = 0;
  for (const project of projects) {
    stars += project.stars;
    const pushed = Date.parse(project.pushedAt ?? "");
    if (pushed <= checkedAt && pushed >= checkedAt - 30 * 86_400_000) recent++;
    if (project.language) counts.set(project.language, (counts.get(project.language) ?? 0) + 1);
  }
  const languages = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { languages, stars, recent };
}
