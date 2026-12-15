import { publicOctokit } from "./public-octokit";
import { serverCache } from "./cache";
import { getLanguageFromPath } from "./utils";
import { getRepoActivityTimestamp } from "./repo-activity";

export interface RepoLanguages {
  [language: string]: number; // bytes
}

export interface RepoAdvancedMetrics {
  activeDays: number;
  totalDurationDays: number;
  developmentDensity: number; // activeDays / totalDurationDays
  commitDates: string[]; // array of ISO dates or YYYY-MM-DD
  /** Daily counts in the same recent sample, before deduplicating active days. */
  commitsByDate?: Record<string, number>;
  /** The oldest returned day may cut through the middle of a day's work. */
  commitSampleTruncated?: boolean;
  projectScore: number;
  totalCommits: number;
  commitsLastMonth: number;
  lastMaintenance: string | null;
  scoreBreakdown?: {
    effort: number;   // Max 45 (Aktif mesai günleri ve commit sayısı)
    polish: number;   // Max 25 (Açıklama, yıldızlar, forklar, çoklu dil)
    focus: number;    // Max 20 (Odak ve olgunluk eşikli yoğunluk)
    recency: number;  // Max 10 (Güncel momentum bonusu)
  };
}

export interface UserContributionStats {
  contributedBytes: number;
  contributedLines?: number;
  commits?: number;
  ratio: number;
}

export interface RepoInfo {
  id?: number; // Stable across renames. Older cached reports may lack this.
  fork?: boolean;
  privateMetadata?: import("./private-report").PrivateRepo;
  defaultBranch?: string;
  archived?: boolean;
  lastCommitAt?: string | null;
  name: string;
  description: string | null;
  html_url: string;
  stargazers_count: number;
  forks_count: number;
  size: number; // KB
  created_at: string;
  updated_at: string;
  pushed_at?: string;
  languages: RepoLanguages;
  languagePercentages: { name: string; value: number; bytes: number }[];
  totalBytes: number;
  private: boolean;
  advancedMetrics?: RepoAdvancedMetrics;
  fullName?: string;
  ownerLogin?: string;
  ownerAvatar?: string;
  isContributed?: boolean;
  userContribution?: UserContributionStats;
}

function parseLastPage(linkHeader: string | undefined): number | null {
  if (!linkHeader) return null;
  const match = linkHeader.match(/[?&]page=(\d+)>;\s*rel="last"/);
  return match ? parseInt(match[1], 10) : null;
}

export interface UserProfile {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  bio: string | null;
  public_repos: number;
  followers: number;
  following: number;
}

export interface UserAnalysis {
  user: UserProfile;
  repos: RepoInfo[];
  overallLanguages: { name: string; value: number; bytes: number }[];
  totalBytes: number;
  totalRepos: number;
  analysisScope: "owner" | "public";
}

export async function fetchUserAnalysis(
  username: string,
  token?: string,
  onProgress?: (current: number, total: number, repoName: string) => void,
  customExtensions?: { ext: string; lang: string; color: string }[],
  ownerId?: number,
): Promise<UserAnalysis> {
  const octokit = publicOctokit(token);

  // Fetch user profile
  const { data: userData } = await octokit.users.getByUsername({ username });

  const user: UserProfile = {
    login: userData.login,
    name: userData.name,
    avatar_url: userData.avatar_url,
    html_url: userData.html_url,
    bio: userData.bio,
    public_repos: userData.public_repos,
    followers: userData.followers,
    following: userData.following,
  };

  // Token varsa authenticated kullanıcının kendi repoları mı kontrol et
  let isOwnProfile = false;
  if (token) {
    try {
      const { data: authUser } = await octokit.users.getAuthenticated();
      isOwnProfile = authUser.login.toLowerCase() === username.toLowerCase();
    } catch {
      isOwnProfile = false;
    }
  }

  let page = 1;
  const perPage = 100;
  let allRepos: {
    id: number;
    name: string;
    fork: boolean;
    description: string | null;
    html_url: string;
    stargazers_count?: number;
    forks_count?: number;
    size?: number;
    created_at?: string | null;
    updated_at?: string | null;
    pushed_at?: string | null;
    private: boolean;
    default_branch?: string;
    archived?: boolean;
  }[] = [];

  if (isOwnProfile && token) {
    // The general GitHub client only handles public repositories.
    while (true) {
      const { data: repos } = await octokit.repos.listForAuthenticatedUser({
        per_page: perPage,
        page,
        sort: "pushed",
        affiliation: "owner", visibility: "public",
      });
      allRepos = allRepos.concat(repos);
      if (repos.length < perPage) break;
      page++;
    }
  } else {
    // Başkasının profili → sadece public repolar
    while (true) {
      const { data: repos } = await octokit.repos.listForUser({
        username,
        type: "owner",
        per_page: perPage,
        page,
        sort: "pushed",
      });
      allRepos = allRepos.concat(repos);
      if (repos.length < perPage) break;
      page++;
    }
  }

  const includeForks = ownerId !== undefined && userData.id === ownerId;
  const ownRepos = allRepos.filter((r) => (!r.fork || includeForks) && r.private === false);

  // The listing is always fresh. Reuse unchanged public measurements in
  // personal reports without caching a private inventory or custom mappings.
  const measurementKey = (repo: (typeof ownRepos)[number]) =>
    ["owner-public", ownerId, repo.id, repo.name, repo.updated_at, repo.pushed_at, repo.default_branch,
      repo.size, repo.stargazers_count, repo.forks_count].join(":");
  const cachePublic = includeForks && !customExtensions?.length;
  const BATCH_SIZE = 10;
  const repoInfos: RepoInfo[] = [];

  for (let i = 0; i < ownRepos.length; i += BATCH_SIZE) {
    const batch = ownRepos.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (repo, batchIdx) => {
        if (onProgress) {
          onProgress(i + batchIdx + 1, ownRepos.length, repo.name);
        }
        if (cachePublic) {
          const hit = serverCache.get<RepoInfo>(measurementKey(repo));
          if (hit.status === "fresh" && hit.data) return structuredClone(hit.data);
        }
        const { data: languages } = await octokit.repos.listLanguages({
          owner: username,
          repo: repo.name,
        });

        if (customExtensions && customExtensions.length > 0 && repo.default_branch) {
          try {
            const { data: tree } = await octokit.git.getTree({
              owner: username,
              repo: repo.name,
              tree_sha: repo.default_branch,
              recursive: "true",
            });
            for (const ce of customExtensions) {
              const matchExt = ce.ext.toLowerCase();
              const matchingFiles = tree.tree.filter(
                (f) => f.type === "blob" && f.path && f.path.toLowerCase().endsWith(matchExt)
              );
              if (matchingFiles.length > 0) {
                const bytes = matchingFiles.reduce((acc, f) => acc + (f.size || 2000), 0);
                languages[ce.lang] = (languages[ce.lang] || 0) + bytes;
              }
            }
          } catch {
            // ignore error
          }
        }

        const totalBytes = Object.values(languages).reduce(
          (sum, b) => sum + b,
          0
        );

        const languagePercentages = Object.entries(languages).map(
          ([name, bytes]) => ({
            name,
            value: totalBytes > 0 ? Math.round((bytes / totalBytes) * 10000) / 100 : 0,
            bytes,
          })
        );

        languagePercentages.sort((a, b) => b.value - a.value);

        // Fetch commits for advanced metrics
        let commitDates: string[] = [];
        let totalCommits = 0;
        let commitsLastMonth = 0;
        let lastMaintenance: string | null = null;
        try {
          const res = await octokit.repos.listCommits({
            owner: username,
            repo: repo.name,
            per_page: 100,
          });
          const commits = res.data;
          const head = commits[0]?.commit;
          const lastPage = parseLastPage(res.headers.link);
          totalCommits = lastPage ? lastPage * 100 : commits.length;

          const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
          const datesSet = new Set<string>();
          const commitsByDate: Record<string, number> = {};
          const normalizedUsername = username.toLowerCase();
          const repoCreatedDay = repo.created_at ? repo.created_at.slice(0, 10) : "";
          let userCommitsInSample = 0;
          let validCommitsInSample = 0;

          for (const c of commits) {
            const dateStr = c.commit.author?.date || c.commit.committer?.date;
            const commitDay = dateStr ? dateStr.slice(0, 10) : "";
            // Ignore inherited commits dated before the repository itself was created
            if (repoCreatedDay && commitDay && commitDay < repoCreatedDay) {
              continue;
            }
            validCommitsInSample++;

            const authorLogin = c.author?.login?.toLowerCase();
            const committerLogin = c.committer?.login?.toLowerCase();
            const authorName = c.commit.author?.name?.toLowerCase();
            if (
              authorLogin === normalizedUsername ||
              committerLogin === normalizedUsername ||
              authorName === normalizedUsername ||
              (!authorLogin && !committerLogin)
            ) {
              userCommitsInSample++;
            }

            if (dateStr) {
              if (!lastMaintenance) lastMaintenance = dateStr;
              datesSet.add(commitDay); // YYYY-MM-DD
              commitsByDate[commitDay] = (commitsByDate[commitDay] ?? 0) + 1;
              commitDates.push(dateStr);
              if (new Date(dateStr).getTime() >= thirtyDaysAgo) {
                commitsLastMonth++;
              }
            }
          }
          commitDates = Array.from(datesSet).sort();
          if (!lastPage) {
            totalCommits = Math.max(validCommitsInSample, 1);
          }

          const sampleRatio = validCommitsInSample > 0 ? userCommitsInSample / validCommitsInSample : 1;
          const ratio = Math.min(1, Math.max(0.01, Math.round(sampleRatio * 10000) / 10000));
          const userCommits = Math.max(1, Math.round(totalCommits * ratio));
          const contributedBytes = ratio >= 0.99 ? totalBytes : Math.round(totalBytes * ratio);

          const userContribution: UserContributionStats = {
            contributedBytes,
            contributedLines: Math.round(contributedBytes / 45),
            commits: userCommits,
            ratio,
          };

          const createdAt = repo.created_at ? new Date(repo.created_at).getTime() : Date.now();
          const activityAt = lastMaintenance || repo.pushed_at || repo.created_at;
          const activityAtMs = activityAt ? new Date(activityAt).getTime() : createdAt;
          const totalDurationDays = Math.max(1, Math.round((activityAtMs - createdAt) / (1000 * 60 * 60 * 24)));
          const activeDays = commitDates.length;
          const developmentDensity = totalDurationDays > 0 ? activeDays / totalDurationDays : 0;

          const advancedMetrics: RepoAdvancedMetrics = {
            activeDays,
            totalDurationDays,
            developmentDensity,
            commitDates,
            commitsByDate,
            commitSampleTruncated: !!res.headers.link?.includes('rel="next"'),
            projectScore: 0, // Will be calculated after all repos are fetched
            totalCommits,
            commitsLastMonth,
            lastMaintenance,
          };

          const measured: RepoInfo = {
            id: repo.id,
            fork: repo.fork,
            defaultBranch: repo.default_branch,
            archived: repo.archived,
            lastCommitAt: head?.committer?.date ?? head?.author?.date ?? null,
            name: repo.name,
            description: repo.description,
            html_url: repo.html_url,
            stargazers_count: repo.stargazers_count ?? 0,
            forks_count: repo.forks_count ?? 0,
            size: repo.size ?? 0,
            created_at: repo.created_at ?? "",
            updated_at: repo.updated_at ?? "",
            pushed_at: repo.pushed_at ?? "",
            languages,
            languagePercentages,
            totalBytes,
            private: repo.private ?? false,
            advancedMetrics,
            userContribution,
          };
          if (cachePublic) serverCache.set(measurementKey(repo), structuredClone(measured), 300000, 300000);
          return measured;
        } catch {
          // Fallback if commits fetch fails
          const createdAt = repo.created_at ? new Date(repo.created_at).getTime() : Date.now();
          const activityAt = repo.pushed_at || repo.created_at;
          const activityAtMs = activityAt ? new Date(activityAt).getTime() : createdAt;
          const totalDurationDays = Math.max(1, Math.round((activityAtMs - createdAt) / (1000 * 60 * 60 * 24)));

          const userContribution: UserContributionStats = {
            contributedBytes: totalBytes,
            contributedLines: Math.round(totalBytes / 45),
            commits: totalCommits || 1,
            ratio: 1,
          };

          const advancedMetrics: RepoAdvancedMetrics = {
            activeDays: 1,
            totalDurationDays,
            developmentDensity: totalDurationDays > 0 ? 1 / totalDurationDays : 0,
            commitDates: [],
            projectScore: 0,
            totalCommits: 1,
            commitsLastMonth: 0,
            lastMaintenance: repo.pushed_at || null,
          };

          return {
            id: repo.id,
            fork: repo.fork,
            defaultBranch: repo.default_branch,
            archived: repo.archived,
            lastCommitAt: null,
            name: repo.name,
            description: repo.description,
            html_url: repo.html_url,
            stargazers_count: repo.stargazers_count ?? 0,
            forks_count: repo.forks_count ?? 0,
            size: repo.size ?? 0,
            created_at: repo.created_at ?? "",
            updated_at: repo.updated_at ?? "",
            pushed_at: repo.pushed_at ?? "",
            languages,
            languagePercentages,
            totalBytes,
            private: repo.private ?? false,
            advancedMetrics,
            userContribution,
          } satisfies RepoInfo;
        }
      })
    );
    repoInfos.push(...results);
  }

  const overallMap: Record<string, number> = {};
  let totalBytes = 0;

  for (const repo of repoInfos) {
    for (const [lang, bytes] of Object.entries(repo.languages)) {
      overallMap[lang] = (overallMap[lang] || 0) + bytes;
      totalBytes += bytes;
    }
  }

  const overallLanguages = Object.entries(overallMap)
    .map(([name, bytes]) => ({
      name,
      value: totalBytes > 0 ? Math.round((bytes / totalBytes) * 10000) / 100 : 0,
      bytes,
    }))
    .sort((a, b) => b.value - a.value);

  // 4-Pillar Multi-Dimensional Prestige Scoring
  const maxActiveDays = Math.max(...repoInfos.map((r) => r.advancedMetrics?.activeDays || 0), 1);
  const maxCommits = Math.max(...repoInfos.map((r) => r.advancedMetrics?.totalCommits || 0), 1);
  const now = Date.now();

  for (const repo of repoInfos) {
    if (repo.advancedMetrics) {
      // 1. Efor & Derinlik (Effort & Depth) - Max 45 Puan
      const activeDaysRatio = Math.min(1, repo.advancedMetrics.activeDays / Math.max(15, maxActiveDays));
      const commitsRatio = Math.min(1, repo.advancedMetrics.totalCommits / Math.max(20, maxCommits));
      const effortPts = Math.min(45, Math.round((activeDaysRatio * 30) + (commitsRatio * 15)));

      // 2. Vitrin & Kalite (Presentation & Polish) - Max 25 Puan
      let polishPts = 0;
      if (repo.description && repo.description.trim().length > 3) polishPts += 8;
      if (repo.stargazers_count > 0) polishPts += Math.min(10, 5 + repo.stargazers_count * 2);
      if (repo.forks_count > 0) polishPts += Math.min(5, 3 + repo.forks_count);
      if (Object.keys(repo.languages).length > 1) polishPts += 4;
      if (repo.size > 500) polishPts += 3;
      polishPts = Math.min(25, polishPts);

      // 3. Odak & Yoğunluk (Focus & Density) - Max 20 Puan
      // 15+ aktif gün veya 50+ commit alan projeler kendini kanıtladığı için tam odak puanı alır
      let focusPts = 20;
      if (repo.advancedMetrics.activeDays < 15 && repo.advancedMetrics.totalCommits < 50) {
        focusPts = Math.min(20, Math.round((repo.advancedMetrics.activeDays / Math.max(25, repo.advancedMetrics.totalDurationDays)) * 20));
      }

      // 4. Güncel Momentum Bonusu (Recency Booster) - Max 10 Puan
      const activityTimestamp = getRepoActivityTimestamp(repo);
      const daysSinceUpdate = activityTimestamp
        ? Math.max(0, Math.floor((now - activityTimestamp) / (1000 * 60 * 60 * 24)))
        : 365;
      let recencyPts = 0;
      if (daysSinceUpdate <= 7) recencyPts = 10;
      else if (daysSinceUpdate <= 30) recencyPts = 8;
      else if (daysSinceUpdate <= 90) recencyPts = 5;
      else if (daysSinceUpdate <= 180) recencyPts = 2;

      repo.advancedMetrics.scoreBreakdown = {
        effort: effortPts,
        polish: polishPts,
        focus: focusPts,
        recency: recencyPts,
      };

      repo.advancedMetrics.projectScore = effortPts + polishPts + focusPts + recencyPts;
    }
  }

  return {
    user,
    repos: repoInfos,
    overallLanguages,
    totalBytes,
    totalRepos: repoInfos.length,
    analysisScope: isOwnProfile || includeForks ? "owner" : "public",
  };
}

// --- Commit History Language Analysis ---

export interface CommitLanguageSnapshot {
  sha: string;
  shortSha: string;
  date: string;
  message: string;
  languages: Record<string, number>;
  languagePercentages: { name: string; value: number; bytes: number }[];
  totalBytes: number;
}

export interface RepoCommitHistory {
  repoName: string;
  snapshots: CommitLanguageSnapshot[];
  allLanguages: string[];
}

export async function fetchRepoCommitHistory(
  owner: string,
  repo: string,
  token?: string,
  limit: number = 30
): Promise<RepoCommitHistory> {
  const octokit = publicOctokit(token);

  const { data: commits } = await octokit.repos.listCommits({
    owner,
    repo,
    per_page: Math.min(limit, 50),
  });

  let selectedCommits = commits;
  if (commits.length > limit) {
    const step = Math.floor(commits.length / limit);
    selectedCommits = [];
    for (let i = 0; i < commits.length && selectedCommits.length < limit; i += step) {
      selectedCommits.push(commits[i]);
    }
    if (selectedCommits[selectedCommits.length - 1] !== commits[commits.length - 1]) {
      selectedCommits.push(commits[commits.length - 1]);
    }
  }

  const snapshots: CommitLanguageSnapshot[] = [];
  const allLangsSet = new Set<string>();

  for (const commit of selectedCommits) {
    try {
      const { data: tree } = await octokit.git.getTree({
        owner,
        repo,
        tree_sha: commit.sha,
        recursive: "1",
      });

      const langMap: Record<string, number> = {};
      let total = 0;

      for (const item of tree.tree) {
        if (item.type === "blob" && item.path && item.size) {
          const lang = getLanguageFromPath(item.path);
          if (lang) {
            langMap[lang] = (langMap[lang] || 0) + item.size;
            total += item.size;
            allLangsSet.add(lang);
          }
        }
      }

      const languagePercentages = Object.entries(langMap)
        .map(([name, bytes]) => ({
          name,
          value: total > 0 ? Math.round((bytes / total) * 10000) / 100 : 0,
          bytes,
        }))
        .sort((a, b) => b.value - a.value);

      snapshots.push({
        sha: commit.sha,
        shortSha: commit.sha.substring(0, 7),
        date: commit.commit.author?.date || commit.commit.committer?.date || "",
        message: commit.commit.message.split("\n")[0],
        languages: langMap,
        languagePercentages,
        totalBytes: total,
      });
    } catch {
      continue;
    }
  }

  snapshots.reverse();

  return {
    repoName: repo,
    snapshots,
    allLanguages: Array.from(allLangsSet),
  };
}

// --- Deep Single-Repo Analysis ---

export interface DeepContributor {
  login: string;
  avatar_url: string;
  html_url: string;
  contributions: number;
}

export interface DeepRelease {
  tag: string;
  name: string | null;
  publishedAt: string;
  url: string;
}

export interface DayCount {
  date: string; // YYYY-MM-DD
  count: number;
}

export interface RepoDeepAnalysis {
  owner: string;
  repo: string;
  fullName: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  defaultBranch: string;
  license: string | null;
  topics: string[];
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
  // headline metrics
  stars: number;
  forks: number;
  watchers: number;
  openIssues: number;
  openPRs: number;
  sizeKb: number;
  // languages
  languages: { name: string; value: number; bytes: number }[];
  totalBytes: number;
  // contributors + bus factor
  contributors: DeepContributor[];
  contributorCount: number;
  busFactor: number; // # of contributors that together own >50% of commits
  busFactorPct: number; // their combined share (0-100)
  // commit activity (derived from recent commits)
  commitActivity: DayCount[];
  recentCommits: number; // commits in the analysed window
  windowDays: number;
  commitsByWeekday: number[]; // length 7, Sun..Sat
  commitsByHour: number[]; // length 24
  lastCommitDate: string | null;
  // releases
  releases: DeepRelease[];
  releaseCount: number;
  // hygiene
  hasReadme: boolean;
  hasCI: boolean;
}


export async function fetchRepoDeepAnalysis(
  owner: string,
  repo: string,
  token?: string
): Promise<RepoDeepAnalysis> {
  const octokit = publicOctokit(token);

  const { data: r } = await octokit.repos.get({ owner, repo });

  // Run the independent calls in parallel; each guarded so one failure
  // doesn't sink the whole analysis.
  const [languages, contributorsResult, commits, releaseInfo, openPRs, hasReadme, hasCI] =
    await Promise.all([
      octokit.repos
        .listLanguages({ owner, repo })
        .then((res) => res.data)
        .catch(() => ({} as RepoLanguages)),
      octokit.repos
        .listContributors({ owner, repo, per_page: 100, anon: "0" })
        .then((res) => res.data)
        .catch(() => []),
      octokit.repos
        .listCommits({ owner, repo, per_page: 100 })
        .then((res) => res.data)
        .catch(() => []),
      octokit.repos
        .listReleases({ owner, repo, per_page: 100 })
        .then((res) => res.data)
        .catch(() => []),
      octokit.pulls
        .list({ owner, repo, state: "open", per_page: 1 })
        .then((res) => {
          const last = parseLastPage(res.headers.link);
          if (last != null) return last;
          return res.data.length;
        })
        .catch(() => 0),
      octokit.repos
        .getReadme({ owner, repo })
        .then(() => true)
        .catch(() => false),
      octokit.repos
        .getContent({ owner, repo, path: ".github/workflows" })
        .then((res) => Array.isArray(res.data) && res.data.length > 0)
        .catch(() => false),
    ]);

  // Languages → percentages
  const totalBytes = Object.values(languages).reduce((s, b) => s + b, 0);
  const languagePercentages = Object.entries(languages)
    .map(([name, bytes]) => ({
      name,
      value: totalBytes > 0 ? Math.round((bytes / totalBytes) * 10000) / 100 : 0,
      bytes,
    }))
    .sort((a, b) => b.value - a.value);

  // Contributors + bus factor
  const contributors: DeepContributor[] = contributorsResult
    .map((c) => ({
      login: c.login ?? "",
      avatar_url: c.avatar_url ?? "",
      html_url: c.html_url ?? "",
      contributions: c.contributions ?? 0,
    }))
    .filter((c) => c.login !== "")
    .sort((a, b) => b.contributions - a.contributions);

  const totalContributions = contributors.reduce(
    (s, c) => s + c.contributions,
    0
  );
  let busFactor = 0;
  let running = 0;
  for (const c of contributors) {
    running += c.contributions;
    busFactor++;
    if (totalContributions > 0 && running / totalContributions > 0.5) break;
  }
  const busFactorPct =
    totalContributions > 0
      ? Math.round((running / totalContributions) * 100)
      : 0;

  // Commit activity from the recent commit window
  const dayMap = new Map<string, number>();
  const commitsByWeekday = new Array(7).fill(0);
  const commitsByHour = new Array(24).fill(0);
  let oldestDate: number | null = null;
  let newestDate: number | null = null;

  for (const c of commits) {
    const iso = c.commit.author?.date || c.commit.committer?.date;
    if (!iso) continue;
    const d = new Date(iso);
    const ts = d.getTime();
    if (oldestDate === null || ts < oldestDate) oldestDate = ts;
    if (newestDate === null || ts > newestDate) newestDate = ts;
    const dayKey = iso.substring(0, 10);
    dayMap.set(dayKey, (dayMap.get(dayKey) ?? 0) + 1);
    commitsByWeekday[d.getUTCDay()]++;
    commitsByHour[d.getUTCHours()]++;
  }

  const commitActivity: DayCount[] = Array.from(dayMap.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const windowDays =
    oldestDate !== null && newestDate !== null
      ? Math.max(
        1,
        Math.round((newestDate - oldestDate) / (1000 * 60 * 60 * 24))
      )
      : 0;

  // Releases
  const releases: DeepRelease[] = releaseInfo
    .slice(0, 8)
    .map((rel) => ({
      tag: rel.tag_name,
      name: rel.name ?? null,
      publishedAt: rel.published_at ?? rel.created_at ?? "",
      url: rel.html_url,
    }));

  const openIssues = Math.max(0, (r.open_issues_count ?? 0) - openPRs);

  return {
    owner,
    repo,
    fullName: r.full_name,
    description: r.description,
    html_url: r.html_url,
    homepage: r.homepage || null,
    defaultBranch: r.default_branch,
    license: r.license?.name ?? null,
    topics: r.topics ?? [],
    isArchived: r.archived ?? false,
    createdAt: r.created_at ?? "",
    updatedAt: r.updated_at ?? "",
    pushedAt: r.pushed_at ?? "",
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    watchers: r.subscribers_count ?? r.watchers_count ?? 0,
    openIssues,
    openPRs,
    sizeKb: r.size ?? 0,
    languages: languagePercentages,
    totalBytes,
    contributors: contributors.slice(0, 20),
    contributorCount: contributors.length,
    busFactor,
    busFactorPct,
    commitActivity,
    recentCommits: commits.length,
    windowDays,
    commitsByWeekday,
    commitsByHour,
    lastCommitDate: newestDate !== null ? new Date(newestDate).toISOString() : null,
    releases,
    releaseCount: releaseInfo.length,
    hasReadme,
    hasCI,
  };
}

// --- Organization Analysis ---

export interface OrgProfile {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  description: string | null;
  public_repos: number;
  members_count?: number;
}

export interface OrgAnalysis {
  org: OrgProfile;
  repos: RepoInfo[];
  overallLanguages: { name: string; value: number; bytes: number }[];
  totalBytes: number;
  totalRepos: number;
}

export async function fetchOrgAnalysis(
  orgName: string,
  token?: string,
  onProgress?: (current: number, total: number, repoName: string) => void,
  customExtensions?: { ext: string; lang: string; color: string }[]
): Promise<OrgAnalysis> {
  const octokit = publicOctokit(token);

  const { data: orgData } = await octokit.orgs.get({ org: orgName });

  const org: OrgProfile = {
    login: orgData.login,
    name: orgData.name ?? null,
    avatar_url: orgData.avatar_url,
    html_url: orgData.html_url,
    description: orgData.description ?? null,
    public_repos: orgData.public_repos,
  };

  let page = 1;
  const perPage = 100;
  let allRepos: Awaited<ReturnType<typeof octokit.repos.listForOrg>>["data"] = [];

  while (true) {
    const { data: repos } = await octokit.repos.listForOrg({
      org: orgName,
      type: "public",
      per_page: perPage,
      page,
      sort: "pushed",
    });
    allRepos = allRepos.concat(repos);
    if (repos.length < perPage) break;
    page++;
  }

  const ownRepos = allRepos.filter((r) => !r.fork && r.private === false);

  const BATCH_SIZE = 10;
  const repoInfos: RepoInfo[] = [];

  for (let i = 0; i < ownRepos.length; i += BATCH_SIZE) {
    const batch = ownRepos.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (repo, batchIdx) => {
        if (onProgress) {
          onProgress(i + batchIdx + 1, ownRepos.length, repo.name);
        }
        const { data: languages } = await octokit.repos.listLanguages({
          owner: orgName,
          repo: repo.name,
        });

        if (customExtensions && customExtensions.length > 0 && repo.default_branch) {
          try {
            const { data: tree } = await octokit.git.getTree({
              owner: orgName,
              repo: repo.name,
              tree_sha: repo.default_branch,
              recursive: "true",
            });
            for (const ce of customExtensions) {
              const matchExt = ce.ext.toLowerCase();
              const matchingFiles = tree.tree.filter(
                (f) => f.type === "blob" && f.path && f.path.toLowerCase().endsWith(matchExt)
              );
              if (matchingFiles.length > 0) {
                const bytes = matchingFiles.reduce((acc, f) => acc + (f.size || 2000), 0);
                languages[ce.lang] = (languages[ce.lang] || 0) + bytes;
              }
            }
          } catch {
            // ignore error
          }
        }

        const totalBytes = Object.values(languages).reduce((sum, b) => sum + b, 0);
        const languagePercentages = Object.entries(languages)
          .map(([name, bytes]) => ({
            name,
            value: totalBytes > 0 ? Math.round((bytes / totalBytes) * 10000) / 100 : 0,
            bytes,
          }))
          .sort((a, b) => b.value - a.value);

        // Fetch commits for advanced metrics
        let commitDates: string[] = [];
        let totalCommits = 0;
        let commitsLastMonth = 0;
        let lastMaintenance: string | null = null;
        try {
          const res = await octokit.repos.listCommits({
            owner: orgName,
            repo: repo.name,
            per_page: 100,
          });
          const commits = res.data;
          const lastPage = parseLastPage(res.headers.link);
          totalCommits = lastPage ? lastPage * 100 : commits.length;

          const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
          const datesSet = new Set<string>();
          for (const c of commits) {
            const dateStr = c.commit.author?.date || c.commit.committer?.date;
            if (dateStr) {
              if (!lastMaintenance) lastMaintenance = dateStr;
              datesSet.add(dateStr.slice(0, 10)); // YYYY-MM-DD
              commitDates.push(dateStr);
              if (new Date(dateStr).getTime() >= thirtyDaysAgo) {
                commitsLastMonth++;
              }
            }
          }
          commitDates = Array.from(datesSet).sort();
        } catch {
          // ignore error if repo is empty or commits cannot be fetched
        }

        const createdAt = repo.created_at ? new Date(repo.created_at).getTime() : Date.now();
        const activityAt = lastMaintenance || repo.pushed_at || repo.created_at;
        const activityAtMs = activityAt ? new Date(activityAt).getTime() : createdAt;
        const totalDurationDays = Math.max(1, Math.round((activityAtMs - createdAt) / (1000 * 60 * 60 * 24)));
        const activeDays = commitDates.length;
        const developmentDensity = totalDurationDays > 0 ? activeDays / totalDurationDays : 0;

        const advancedMetrics: RepoAdvancedMetrics = {
          activeDays,
          totalDurationDays,
          developmentDensity,
          commitDates,
          projectScore: 0, // Will be calculated after all repos are fetched
          totalCommits,
          commitsLastMonth,
          lastMaintenance,
        };

        return {
          name: repo.name,
          description: repo.description,
          html_url: repo.html_url,
          stargazers_count: repo.stargazers_count ?? 0,
          forks_count: repo.forks_count ?? 0,
          size: repo.size ?? 0,
          created_at: repo.created_at ?? "",
          updated_at: repo.updated_at ?? "",
          pushed_at: repo.pushed_at ?? "",
          languages,
          languagePercentages,
          totalBytes,
          private: false,
          advancedMetrics,
        } satisfies RepoInfo;
      })
    );
    repoInfos.push(...results);
  }

  const overallMap: Record<string, number> = {};
  let totalBytes = 0;
  for (const repo of repoInfos) {
    for (const [lang, bytes] of Object.entries(repo.languages)) {
      overallMap[lang] = (overallMap[lang] || 0) + bytes;
      totalBytes += bytes;
    }
  }
  const overallLanguages = Object.entries(overallMap)
    .map(([name, bytes]) => ({
      name,
      value: totalBytes > 0 ? Math.round((bytes / totalBytes) * 10000) / 100 : 0,
      bytes,
    }))
    .sort((a, b) => b.value - a.value);

  // 4-Pillar Multi-Dimensional Prestige Scoring
  const maxActiveDays = Math.max(...repoInfos.map((r) => r.advancedMetrics?.activeDays || 0), 1);
  const maxCommits = Math.max(...repoInfos.map((r) => r.advancedMetrics?.totalCommits || 0), 1);
  const now = Date.now();

  for (const repo of repoInfos) {
    if (repo.advancedMetrics) {
      const activeDaysRatio = Math.min(1, repo.advancedMetrics.activeDays / Math.max(15, maxActiveDays));
      const commitsRatio = Math.min(1, repo.advancedMetrics.totalCommits / Math.max(20, maxCommits));
      const effortPts = Math.min(45, Math.round((activeDaysRatio * 30) + (commitsRatio * 15)));

      let polishPts = 0;
      if (repo.description && repo.description.trim().length > 3) polishPts += 8;
      if (repo.stargazers_count > 0) polishPts += Math.min(10, 5 + repo.stargazers_count * 2);
      if (repo.forks_count > 0) polishPts += Math.min(5, 3 + repo.forks_count);
      if (Object.keys(repo.languages).length > 1) polishPts += 4;
      if (repo.size > 500) polishPts += 3;
      polishPts = Math.min(25, polishPts);

      let focusPts = 20;
      if (repo.advancedMetrics.activeDays < 15 && repo.advancedMetrics.totalCommits < 50) {
        focusPts = Math.min(20, Math.round((repo.advancedMetrics.activeDays / Math.max(25, repo.advancedMetrics.totalDurationDays)) * 20));
      }

      const activityTimestamp = getRepoActivityTimestamp(repo);
      const daysSinceUpdate = activityTimestamp
        ? Math.max(0, Math.floor((now - activityTimestamp) / (1000 * 60 * 60 * 24)))
        : 365;
      let recencyPts = 0;
      if (daysSinceUpdate <= 7) recencyPts = 10;
      else if (daysSinceUpdate <= 30) recencyPts = 8;
      else if (daysSinceUpdate <= 90) recencyPts = 5;
      else if (daysSinceUpdate <= 180) recencyPts = 2;

      repo.advancedMetrics.scoreBreakdown = {
        effort: effortPts,
        polish: polishPts,
        focus: focusPts,
        recency: recencyPts,
      };

      repo.advancedMetrics.projectScore = effortPts + polishPts + focusPts + recencyPts;
    }
  }

  return {
    org,
    repos: repoInfos,
    overallLanguages,
    totalBytes,
    totalRepos: repoInfos.length,
  };
}

// --- Daily Activity & Line Change Analysis ---
// Line counts are what GitHub reports per commit (GraphQL only). Nothing here is
// converted to bytes or estimated: when a source carries no line stats, the
// fields stay empty and the UI says so.

export interface DailyCommitDetail {
  sha: string;
  shortSha: string;
  message: string;
  timestamp: string; // ISO date-time
  url: string;
  additions: number | null; // lines added; null when the source has no line stats
  deletions: number | null; // lines deleted; null when the source has no line stats
}

export interface DailyRepoCommitActivity {
  repoName: string;
  fullName: string;
  ownerLogin: string;
  ownerAvatar?: string;
  htmlUrl: string;
  isContributed: boolean;
  private: boolean;
  primaryLanguage?: string | null;
  totalRepoBytes: number;
  commitCount: number;
  additions: number;
  deletions: number;
  /** False when these commits came without line stats (REST fallback, client-side dates). */
  linesKnown: boolean;
  commits: DailyCommitDetail[];
}

export interface DailyRepoCreated {
  repoName: string;
  fullName: string;
  htmlUrl: string;
  description: string | null;
  createdAt: string; // ISO
  private: boolean;
  primaryLanguage?: string | null;
  totalBytes: number;
  stars: number;
}

export interface DailyActivityEntry {
  date: string; // YYYY-MM-DD
  reposCreated: DailyRepoCreated[];
  repoCommits: DailyRepoCommitActivity[];
  totalCommits: number;
  totalAdditions: number;
  totalDeletions: number;
}

export interface RepoActivitySummary {
  repoName: string;
  fullName: string;
  htmlUrl: string;
  isContributed: boolean;
  private: boolean;
  primaryLanguage?: string | null;
  createdAt: string;
  firstCommitDate: string | null;
  lastCommitDate: string | null;
  activeDays: number;
  totalCommits: number;
  totalAdditions: number;
  totalDeletions: number;
  /** How many of totalCommits have been read with line stats so far (GraphQL
   *  reads history page by page, capped per repository). */
  linesCommits: number;
  currentRepoBytes: number;
}

export interface UserDailyActivityResponse {
  username: string;
  days: DailyActivityEntry[];
  repoSummaries: RepoActivitySummary[];
  totals: {
    activeDays: number;
    reposCreated: number;
    totalCommits: number;
    totalAdditions: number;
    totalDeletions: number;
    linesCommits: number;
  };
  source: "graphql" | "rest" | "sample";
  /** True on every streamed snapshot but the last. */
  loading?: boolean;
  /** Repos (nameWithOwner, lower-cased) whose newest commits have not arrived yet. */
  pendingRepos?: string[];
}
