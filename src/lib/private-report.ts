export type Language = { name: string; bytes: number };

export interface PrivateRepo {
  id: number;
  fullName: string;
  description?: string | null;
  diskBytes: number | null;
  languages: Language[] | null;
  primary: string | null;
  stars: number;
  forks: number;
  openItems: number | null;
  fork: boolean;
  archived: boolean;
  license: string | null;
  created: string | null;
  updated: string | null;
  pushed: string | null;
  topics: string[];
  branch: string | null;
}

export interface PrivateReport {
  inventory?: string;
  repos: PrivateRepo[];
  connected: boolean;
  total: number;
  more: boolean;
}

export function sumLanguages(languages: Language[]) {
  return languages.reduce((sum, l) => sum + l.bytes, 0);
}

export function combineLanguages(repos: PrivateRepo[]) {
  const totals = new Map<string, number>();
  for (const repo of repos) {
    for (const lang of repo.languages ?? []) {
      totals.set(lang.name, (totals.get(lang.name) ?? 0) + lang.bytes);
    }
  }
  return Array.from(totals, ([name, bytes]) => ({ name, bytes })).sort((a,b) => b.bytes - a.bytes);
}
