"use client";

import { useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  BookPlus,
  GitCommitHorizontal,
  ArrowUpRight,
  ChevronDown,
  Search,
  SlidersHorizontal,
  LockKeyhole,
  ArrowDownUp,
  ChartNoAxesCombined,
} from "lucide-react";
import { Bar, Figures } from "../ui/ReportParts";
import Link from "next/link";
import RepoTimeline from "../RepoTimeline";
import ContributionHeatmap from "../ContributionHeatmap";
import ActivityTrendChart from "@/components/analyze/ActivityTrendChart";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "@/components/useFormat";
import { formatBytes, getLanguageColor } from "@/lib/utils";
import type {
  DailyActivityEntry,
  DailyRepoCommitActivity,
  DailyRepoCreated,
  RepoActivitySummary,
  RepoInfo,
  UserDailyActivityResponse,
} from "@/lib/github";

type ViewMode = "timeline" | "repos" | "calendar";
type ActivityFilter = "all" | "created" | "commits";
type DaySort = "dateDesc" | "dateAsc" | "linesDesc" | "commitsDesc";

const INITIAL_DAYS_SHOWN = 20;

/** Merge client-side analyzed repos into the API daily activity response so
 *  every owned repo creation date and commit date is present. Commit days that
 *  only the client knows about carry no line stats: the client knows when the
 *  commits happened, not how large they were, so nothing is estimated. */
function mergeWithClientRepos(
  apiData: UserDailyActivityResponse | null,
  ownedRepos: RepoInfo[],
  contributedRepos: RepoInfo[] | null,
  owner: string,
): UserDailyActivityResponse {
  const dayMap = new Map<string, DailyActivityEntry>();
  const summaryMap = new Map<string, RepoActivitySummary>();
  // Repos whose commits are still streaming in get no client-side stand-in:
  // their real commits are on the way.
  const pendingRepos = new Set(apiData?.pendingRepos ?? []);

  const ensureDay = (date: string): DailyActivityEntry => {
    let d = dayMap.get(date);
    if (!d) {
      d = {
        date,
        reposCreated: [],
        repoCommits: [],
        totalCommits: 0,
        totalAdditions: 0,
        totalDeletions: 0,
      };
      dayMap.set(date, d);
    }
    return d;
  };

  // Merge all owned repos & contributed repos from client state
  const allClientRepos = [
    ...ownedRepos.map((r) => ({ repo: r, isContributed: false })),
    ...(contributedRepos ?? []).map((r) => ({ repo: r, isContributed: true })),
  ];

  // Build lookup maps for creation dates and accurate source code bytes
  const createdDateByRepo = new Map<string, string>();
  const accurateBytesByRepo = new Map<string, number>();

  if (apiData) {
    for (const s of apiData.repoSummaries) {
      if (s.createdAt) {
        createdDateByRepo.set(s.fullName.toLowerCase(), s.createdAt.slice(0, 10));
        createdDateByRepo.set(s.repoName.toLowerCase(), s.createdAt.slice(0, 10));
      }
    }
  }

  for (const { repo } of allClientRepos) {
    const repoOwner = repo.ownerLogin || owner;
    const fullName = (repo.fullName || `${repoOwner}/${repo.name}`).toLowerCase();
    const shortName = repo.name.toLowerCase();
    if (repo.created_at) {
      const cDay = repo.created_at.slice(0, 10);
      createdDateByRepo.set(fullName, cDay);
      createdDateByRepo.set(shortName, cDay);
    }
    if (repo.totalBytes > 0) {
      accurateBytesByRepo.set(fullName, repo.totalBytes);
      accurateBytesByRepo.set(shortName, repo.totalBytes);
    }
  }

  if (apiData) {
    for (const d of apiData.days) {
      const validCommits = d.repoCommits
        .filter((rc) => {
          const cDay =
            createdDateByRepo.get(rc.fullName.toLowerCase()) ||
            createdDateByRepo.get(rc.repoName.toLowerCase());
          return !cDay || d.date >= cDay;
        })
        .map((rc) => {
          const exactBytes =
            accurateBytesByRepo.get(rc.fullName.toLowerCase()) ??
            accurateBytesByRepo.get(rc.repoName.toLowerCase());
          return {
            ...rc,
            totalRepoBytes: exactBytes ?? rc.totalRepoBytes,
            commits: [...rc.commits],
          };
        });

      const updatedCreated = d.reposCreated.map((rc) => {
        const exactBytes =
          accurateBytesByRepo.get(rc.fullName.toLowerCase()) ??
          accurateBytesByRepo.get(rc.repoName.toLowerCase());
        return exactBytes !== undefined ? { ...rc, totalBytes: exactBytes } : { ...rc };
      });

      if (updatedCreated.length > 0 || validCommits.length > 0) {
        dayMap.set(d.date, {
          ...d,
          reposCreated: updatedCreated,
          repoCommits: validCommits,
        });
      }
    }
    for (const s of apiData.repoSummaries) {
      summaryMap.set(s.fullName.toLowerCase(), { ...s });
    }
  }

  for (const { repo, isContributed } of allClientRepos) {
    const repoOwner = repo.ownerLogin || owner;
    const fullName = repo.fullName || `${repoOwner}/${repo.name}`;
    const fullKey = fullName.toLowerCase();
    const primaryLanguage = repo.languagePercentages?.[0]?.name ?? null;
    const totalBytes = repo.totalBytes > 0 ? repo.totalBytes : (repo.size || 0) * 1024;
    const repoCreatedDay = repo.created_at ? repo.created_at.slice(0, 10) : "";

    // 1. Ensure creation date is recorded for owned repos
    if (!isContributed && repoCreatedDay) {
      const dayEntry = ensureDay(repoCreatedDay);
      const exists = dayEntry.reposCreated.some(
        (rc) =>
          rc.fullName.toLowerCase() === fullKey || rc.repoName.toLowerCase() === repo.name.toLowerCase(),
      );
      if (!exists) {
        dayEntry.reposCreated.push({
          repoName: repo.name,
          fullName,
          htmlUrl: repo.html_url,
          description: repo.description,
          createdAt: repo.created_at,
          private: repo.private,
          primaryLanguage,
          totalBytes,
          stars: repo.stargazers_count,
        });
      } else {
        // Prefer exact client language analysis bytes over diskUsage
        dayEntry.reposCreated = dayEntry.reposCreated.map((rc) =>
          rc.fullName.toLowerCase() === fullKey || rc.repoName.toLowerCase() === repo.name.toLowerCase()
            ? { ...rc, totalBytes, primaryLanguage: rc.primaryLanguage || primaryLanguage }
            : rc,
        );
      }
    }

    // 2. Add commit days from advancedMetrics if the API had no commits for this repo
    const rawCommitDates = repo.advancedMetrics?.commitDates ?? [];
    const commitDates = rawCommitDates.filter(
      (d) => !repoCreatedDay || d.slice(0, 10) >= repoCreatedDay,
    );
    const totalCommits = repo.userContribution?.commits ?? repo.advancedMetrics?.totalCommits ?? 0;

    const hasApiCommitsForRepo = Array.from(dayMap.values()).some((d) =>
      d.repoCommits.some(
        (rc) =>
          rc.fullName.toLowerCase() === fullKey ||
          (!isContributed && rc.repoName.toLowerCase() === repo.name.toLowerCase()),
      ),
    );

    if (!hasApiCommitsForRepo && !pendingRepos.has(fullKey) && commitDates.length > 0) {
      // commitDates holds one entry per active day, so the per-day count is a
      // lower bound. An empty `commits` list marks it as such for the UI.
      const countsByDay = new Map<string, number>();
      for (const rawDate of commitDates) {
        const dKey = rawDate.slice(0, 10);
        countsByDay.set(dKey, (countsByDay.get(dKey) ?? 0) + 1);
      }

      for (const [dKey, count] of countsByDay.entries()) {
        ensureDay(dKey).repoCommits.push({
          repoName: repo.name,
          fullName,
          ownerLogin: repoOwner,
          ownerAvatar: repo.ownerAvatar,
          htmlUrl: repo.html_url,
          isContributed,
          private: repo.private,
          primaryLanguage,
          totalRepoBytes: totalBytes,
          commitCount: count,
          additions: 0,
          deletions: 0,
          linesKnown: false,
          commits: [],
        });
      }
    }

    // 3. Ensure repo summary exists and uses accurate client bytes
    const existingSummary = summaryMap.get(fullKey);
    if (existingSummary) {
      existingSummary.currentRepoBytes = totalBytes;
      existingSummary.primaryLanguage = existingSummary.primaryLanguage || primaryLanguage;
      if (
        repoCreatedDay &&
        existingSummary.firstCommitDate &&
        existingSummary.firstCommitDate < repoCreatedDay
      ) {
        existingSummary.firstCommitDate = repoCreatedDay;
      }
      if (totalCommits > existingSummary.totalCommits) {
        existingSummary.totalCommits = totalCommits;
      }
      if (
        repo.advancedMetrics?.activeDays &&
        repo.advancedMetrics.activeDays > existingSummary.activeDays
      ) {
        existingSummary.activeDays = repo.advancedMetrics.activeDays;
      }
    } else {
      const sortedDates = commitDates.map((d) => d.slice(0, 10)).sort();
      summaryMap.set(fullKey, {
        repoName: repo.name,
        fullName,
        htmlUrl: repo.html_url,
        isContributed,
        private: repo.private,
        primaryLanguage,
        createdAt: repo.created_at,
        firstCommitDate: sortedDates[0] ?? (repoCreatedDay || null),
        lastCommitDate:
          sortedDates[sortedDates.length - 1] ?? (repo.pushed_at ? repo.pushed_at.slice(0, 10) : null),
        activeDays: Math.max(new Set(sortedDates).size, repo.advancedMetrics?.activeDays ?? 0),
        totalCommits: Math.max(totalCommits, commitDates.length),
        totalAdditions: 0,
        totalDeletions: 0,
        linesCommits: 0,
        currentRepoBytes: totalBytes,
      });
    }
  }

  // Re-compute day totals and filter out any empty days
  const days = Array.from(dayMap.values())
    .filter((d) => d.reposCreated.length > 0 || d.repoCommits.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const day of days) {
    day.repoCommits.sort(
      (a, b) => b.additions + b.deletions - (a.additions + a.deletions) || b.commitCount - a.commitCount,
    );
    day.totalCommits = day.repoCommits.reduce((s, r) => s + r.commitCount, 0);
    day.totalAdditions = day.repoCommits.reduce((s, r) => s + r.additions, 0);
    day.totalDeletions = day.repoCommits.reduce((s, r) => s + r.deletions, 0);
  }

  const repoSummaries = Array.from(summaryMap.values()).sort(
    (a, b) => b.totalCommits - a.totalCommits || b.currentRepoBytes - a.currentRepoBytes,
  );

  return {
    username: owner,
    days,
    repoSummaries,
    totals: {
      activeDays: days.length,
      reposCreated: days.reduce((s, d) => s + d.reposCreated.length, 0),
      totalCommits: repoSummaries.reduce((s, r) => s + r.totalCommits, 0),
      totalAdditions: repoSummaries.reduce((s, r) => s + r.totalAdditions, 0),
      totalDeletions: repoSummaries.reduce((s, r) => s + r.totalDeletions, 0),
      linesCommits: repoSummaries.reduce((s, r) => s + r.linesCommits, 0),
    },
    source: apiData?.source ?? "rest",
    loading: apiData?.loading ?? false,
    pendingRepos: apiData?.pendingRepos ?? [],
  };
}

export default function DailyActivityTab({
  apiData,
  retry,
  loading,
  ownedRepos,
  contributedRepos,
  owner,
}: {
  apiData: UserDailyActivityResponse | null;
  retry: () => void;
  loading: boolean;
  ownedRepos: RepoInfo[];
  contributedRepos: RepoInfo[] | null;
  owner: string;
}) {
  const { t, locale } = useLocale();
  const fmt = useFormat();

  const [view, setView] = useState<ViewMode>("timeline");
  const [selectedRepo, setSelectedRepo] = useState<string>("");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [daySort, setDaySort] = useState<DaySort>("dateDesc");
  const [searchQuery, setSearchQuery] = useState("");
  const [showAllDays, setShowAllDays] = useState(false);
  const [filters, setFilters] = useState(false);
  const tr = locale === "tr";

  const merged = useMemo(
    () => mergeWithClientRepos(apiData, ownedRepos, contributedRepos, owner),
    [apiData, ownedRepos, contributedRepos, owner],
  );

  const repoOptions = useMemo(() => {
    return merged.repoSummaries.map((r) => ({
      value: r.fullName,
      label: r.isContributed ? r.fullName : r.repoName,
    }));
  }, [merged.repoSummaries]);

  const filteredDays = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const out: DailyActivityEntry[] = [];
    for (const day of merged.days) {
      let reposCreated = day.reposCreated;
      let repoCommits = day.repoCommits;

      if (selectedRepo) {
        const target = selectedRepo.toLowerCase();
        reposCreated = reposCreated.filter(
          (r) => r.fullName.toLowerCase() === target || r.repoName.toLowerCase() === target,
        );
        repoCommits = repoCommits.filter(
          (r) => r.fullName.toLowerCase() === target || r.repoName.toLowerCase() === target,
        );
      }

      if (q) {
        reposCreated = reposCreated.filter(
          (r) =>
            r.repoName.toLowerCase().includes(q) ||
            r.fullName.toLowerCase().includes(q) ||
            (r.description?.toLowerCase().includes(q) ?? false) ||
            day.date.includes(q),
        );
        repoCommits = repoCommits.filter(
          (r) =>
            r.repoName.toLowerCase().includes(q) ||
            r.fullName.toLowerCase().includes(q) ||
            r.commits.some((c) => c.message.toLowerCase().includes(q)) ||
            day.date.includes(q),
        );
      }

      if (activityFilter === "created" && reposCreated.length === 0) continue;
      if (activityFilter === "commits" && repoCommits.length === 0) continue;
      if (reposCreated.length === 0 && repoCommits.length === 0) continue;

      out.push({
        date: day.date,
        reposCreated,
        repoCommits,
        totalCommits: repoCommits.reduce((s, r) => s + r.commitCount, 0),
        totalAdditions: repoCommits.reduce((s, r) => s + r.additions, 0),
        totalDeletions: repoCommits.reduce((s, r) => s + r.deletions, 0),
      });
    }

    switch (daySort) {
      case "dateDesc":
        return out.sort((a, b) => b.date.localeCompare(a.date));
      case "dateAsc":
        return out.sort((a, b) => a.date.localeCompare(b.date));
      case "linesDesc":
        return out.sort(
          (a, b) => b.totalAdditions + b.totalDeletions - (a.totalAdditions + a.totalDeletions),
        );
      case "commitsDesc":
        return out.sort((a, b) => b.totalCommits - a.totalCommits);
    }
  }, [merged.days, selectedRepo, searchQuery, activityFilter, daySort]);

  const filteredRepoSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return merged.repoSummaries.filter((r) => {
      if (selectedRepo && r.fullName.toLowerCase() !== selectedRepo.toLowerCase()) {
        return false;
      }
      if (q) {
        return (
          r.repoName.toLowerCase().includes(q) ||
          r.fullName.toLowerCase().includes(q) ||
          (r.primaryLanguage?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });
  }, [merged.repoSummaries, selectedRepo, searchQuery]);

  const log = useRef<HTMLElement>(null);
  const [span, setSpan] = useState(30);
  const [calendarVisited, setCalendarVisited] = useState(false);
  const calendar = view === "calendar";
  const chartDays = view === "repos" ? merged.days : filteredDays;
  const latest = chartDays.reduce((max, d) => (d.totalCommits && d.date > max ? d.date : max), "");
  const series = useMemo(
    () =>
      span
        ? chartDays.filter((d) => Date.parse(latest) - Date.parse(d.date) < span * 86400000)
        : chartDays,
    [chartDays, latest, span],
  );
  const filtered = !!(searchQuery || selectedRepo || activityFilter !== "all");
  const reset = () => {
    setActivityFilter("all");
    setSelectedRepo("");
    setSearchQuery("");
    setShowAllDays(false);
  };
  const pick = (repo: string) => {
    reset();
    setView("timeline");
    setSelectedRepo(repo);
    setFilters(false);
    log.current?.scrollIntoView({ block: "start" });
  };
  const timeline = view === "timeline";
  const sample = merged.source === "sample";
  const showLink = (name: string) => !sample || !name.startsWith("octo-sample/");
  if (loading && !apiData)
    return (
      <div className="card pad animate-pulse min-h-52" role="status">
        {t("daily.loading")}
      </div>
    );
  const { totals } = merged;
  const hasLines = totals.linesCommits > 0;
  const netLines = totals.totalAdditions - totals.totalDeletions;
  const pendingRepos = new Set(merged.pendingRepos ?? []);
  const linesCaption = merged.loading
    ? t("daily.lines.loading")
        .replace("{n}", fmt.num(totals.linesCommits))
        .replace("{m}", fmt.num(totals.totalCommits))
    : hasLines
      ? t("daily.lines.coverage")
          .replace("{n}", fmt.num(totals.linesCommits))
          .replace("{m}", fmt.num(totals.totalCommits))
      : merged.source === "rest"
        ? t("daily.lines.signIn")
        : t("daily.lines.none");

  const visibleDays = showAllDays ? filteredDays : filteredDays.slice(0, INITIAL_DAYS_SHOWN);

  const number = (n: number) =>
    Math.abs(n) > 99999
      ? n.toLocaleString(fmt.tag, { notation: "compact", maximumFractionDigits: 1 })
      : fmt.num(n);
  return (
    <div className="activity-view">
      {!apiData && (
        <div className="panel-heading mb-3 note" role="status">
          {tr
            ? "Günlük ayrıntılar alınamadı. Profildeki tarihler gösteriliyor."
            : "Daily details unavailable. Showing dates from this profile."}
          <button className="btn btn-ghost btn-sm" onClick={retry}>
            {t("action.retry")}
          </button>
        </div>
      )}
      <div className="duo">
        <section className="card pad flow-panel">
          <Figures
            items={[
              [CalendarDays, tr ? "Aktif gün" : "Active days", number(totals.activeDays), "#956be1"],
              [GitCommitHorizontal, "Commit", number(totals.totalCommits), "var(--line)"],
              [BookPlus, tr ? "Açılan repo" : "New repos", number(totals.reposCreated), "#dea01f"],
              [
                ChartNoAxesCombined,
                tr ? "Net satır" : "Net lines",
                hasLines ? (
                  <span title={fmt.num(netLines)}>
                    {netLines > 0 ? "+" : ""}
                    {number(netLines)}
                  </span>
                ) : (
                  "—"
                ),
                "var(--success)",
              ],
            ]}
          />
          <ActivityTrendChart days={series} span={span} setSpan={setSpan} />
          <div className="activity-foot">
            {hasLines && <Changes plus={totals.totalAdditions} minus={totals.totalDeletions} />}
            <span className="note" role="status">
              {linesCaption}
            </span>
          </div>
        </section>
        <section className="card pad flow-panel">
          <div className="panel-heading flex-wrap">
            <h3>{tr ? "Repo başına commit" : "Commits by repository"}</h3>
            <span className="note">
              {merged.repoSummaries.length} repo
              {merged.repoSummaries.some((r) => r.isContributed) &&
                (tr ? " · Katkılar dahil" : " · Includes contributions")}
            </span>
          </div>
          <div className="ranking">
            {merged.repoSummaries.slice(0, 5).map((r, i) => (
              <button
                key={r.fullName}
                aria-pressed={selectedRepo === r.fullName}
                onClick={() => pick(selectedRepo === r.fullName ? "" : r.fullName)}
                title={t("daily.table.filterByRepo")}
              >
                <span className="truncate">{r.isContributed ? r.fullName : r.repoName}</span>
                <Bar
                  value={r.totalCommits}
                  max={merged.repoSummaries[0].totalCommits}
                  color={r.primaryLanguage ? getLanguageColor(r.primaryLanguage, i) : "var(--line)"}
                />
                <b>{fmt.num(r.totalCommits)}</b>
              </button>
            ))}
          </div>
          <button
            className="see-all"
            onClick={() => {
              reset();
              setView("repos");
              log.current?.scrollIntoView({ block: "start" });
            }}
          >
            {tr ? "Repo özetlerini gör" : "View repository summaries"}
            <ArrowUpRight size={15} />
          </button>
        </section>
      </div>
      <section ref={log} className="card library activity-list">
        <header className="list-header">
          <div className="list-switch">
            <button aria-pressed={timeline} onClick={() => setView("timeline")}>
              {tr ? "Günlük akış" : "Daily log"}
              <span className="counter">{filteredDays.length}</span>
            </button>
            <button
              aria-pressed={view === "repos"}
              onClick={() => {
                setView("repos");
                setActivityFilter("all");
              }}
            >
              {tr ? "Repolar" : "Repositories"}
              <span className="counter">{filteredRepoSummaries.length}</span>
            </button>
            <button
              aria-pressed={calendar}
              onClick={() => {
                reset();
                setView("calendar");
                setCalendarVisited(true);
              }}
            >
              {tr ? "Takvim" : "Calendar"}
            </button>
          </div>
          {!calendar && (
            <div className="list-controls">
              <label className="repo-search">
                <Search size={15} />
                <input
                  type="search"
                  aria-label={t("repos.filter.label")}
                  placeholder={
                    timeline
                      ? tr
                        ? "Repo, tarih, commit"
                        : "Repo, date, commit"
                      : tr
                        ? "Repo veya dil"
                        : "Repo or language"
                  }
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowAllDays(false);
                  }}
                />
              </label>
              <button
                className="btn btn-ghost"
                aria-expanded={filters}
                onClick={() => setFilters(!filters)}
              >
                <SlidersHorizontal size={15} />
                {tr ? "Filtrele" : "Filter"}
                {filtered && " •"}
              </button>
              {timeline && (
                <label className="order pl-3 gap-2">
                  <ArrowDownUp size={14} />
                  <select
                    aria-label={t("repos.sortLabel")}
                    value={daySort}
                    onChange={(e) => setDaySort(e.target.value as DaySort)}
                  >
                    {(["dateDesc", "dateAsc", "linesDesc", "commitsDesc"] as const).map((key) => (
                      <option key={key} value={key}>
                        {t(`daily.sort.${key}`)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </header>
        {calendarVisited && (
          <div hidden={!calendar} className="calendar-panel">
            {!sample && <ContributionHeatmap username={owner} />}
            <RepoTimeline
              repos={ownedRepos}
              onPick={(name) =>
                pick(
                  merged.repoSummaries.find((r) => r.repoName === name && !r.isContributed)?.fullName ??
                    name,
                )
              }
            />
          </div>
        )}
        {!calendar && (
          <>
            {(filters || filtered) && (
              <div className="control-row">
                {filters ? (
                  <>
                    <select
                      className="field max-w-full"
                      aria-label={t("daily.filter.allRepos")}
                      value={selectedRepo}
                      onChange={(e) => setSelectedRepo(e.target.value)}
                    >
                      <option value="">{t("daily.filter.allRepos")}</option>
                      {repoOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    {timeline && (
                      <select
                        className="field max-w-full"
                        aria-label={t("daily.filter.allTypes")}
                        value={activityFilter}
                        onChange={(e) => setActivityFilter(e.target.value as ActivityFilter)}
                      >
                        <option value="all">{t("daily.filter.allTypes")}</option>
                        <option value="created">{t("daily.filter.createdOnly")}</option>
                        <option value="commits">{t("daily.filter.commitsOnly")}</option>
                      </select>
                    )}
                  </>
                ) : (
                  <span className="truncate">
                    {[
                      selectedRepo,
                      activityFilter === "created"
                        ? t("daily.filter.createdOnly")
                        : activityFilter === "commits"
                          ? t("daily.filter.commitsOnly")
                          : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
                <button className="text-accent-text" onClick={reset}>
                  {t("action.clearFilters")}
                </button>
              </div>
            )}
            {!(timeline ? filteredDays : filteredRepoSummaries).length && (
              <p className="pad text-muted">{t("daily.empty.title")}</p>
            )}
            {timeline ? (
              <>
                {visibleDays.map((day) => (
                  <section key={day.date} className="log-day">
                    <header>
                      <time dateTime={day.date}>{fmt.date(day.date + "T12:00:00Z")}</time>
                      <span className="note">
                        {new Date(day.date).toLocaleDateString(fmt.tag, {
                          weekday: "long",
                          timeZone: "UTC",
                        })}
                      </span>
                      {day.totalCommits > 0 && (
                        <span className="note">
                          {fmt.num(day.totalCommits)}
                          {day.repoCommits.some((c) => !c.commits.length && !c.linesKnown) && "+"} commit
                        </span>
                      )}
                      {day.repoCommits.length > 1 && day.repoCommits.some((c) => c.linesKnown) && (
                        <Changes plus={day.totalAdditions} minus={day.totalDeletions} />
                      )}
                    </header>
                    <div>
                      {eventsFor(day).map(({ created, activity, repo }) => (
                        <LogRow
                          key={repo.fullName}
                          repo={repo}
                          created={created}
                          activity={activity}
                          link={showLink(repo.fullName)}
                          sample={sample}
                        />
                      ))}
                    </div>
                  </section>
                ))}
                {filteredDays.length > INITIAL_DAYS_SHOWN && (
                  <button
                    className="see-all justify-center w-full pb-4"
                    onClick={() => setShowAllDays(!showAllDays)}
                  >
                    {showAllDays
                      ? t("action.showLess")
                      : t("action.showAll") + " (" + filteredDays.length + ")"}
                  </button>
                )}
              </>
            ) : (
              <div>
                {filteredRepoSummaries.map((r) => (
                  <div key={r.fullName} className="summary-line">
                    <button
                      className="truncate text-left font-semibold hover:text-accent-text"
                      title={t("daily.table.filterByRepo")}
                      onClick={() => pick(r.fullName)}
                    >
                      {r.private && <LockKeyhole size={14} className="inline mr-1" />}
                      {r.isContributed ? r.fullName : r.repoName}
                      <small className="note block">
                        {r.primaryLanguage} · {formatBytes(r.currentRepoBytes)}
                      </small>
                    </button>
                    <span>
                      <small>{t("daily.table.createdDate")}</small>
                      {r.createdAt ? fmt.date(r.createdAt) : "—"}
                    </span>
                    <span>
                      <small>{t("daily.table.activeSpan")}</small>
                      {r.firstCommitDate ? fmt.date(r.firstCommitDate) : "—"} →{" "}
                      {r.lastCommitDate ? fmt.date(r.lastCommitDate) : "—"}
                    </span>
                    <span>
                      <small>{t("daily.table.activeDays")}</small>
                      {fmt.num(r.activeDays)}
                    </span>
                    <span>
                      <small>Commit</small>
                      {fmt.num(r.totalCommits)}
                    </span>
                    <span>
                      <small>
                        {r.linesCommits
                          ? t("daily.lines.lastN").replace("{n}", fmt.num(r.linesCommits))
                          : t("daily.table.lines")}
                      </small>
                      {r.linesCommits ? (
                        <Changes plus={r.totalAdditions} minus={r.totalDeletions} />
                      ) : pendingRepos.has(r.fullName.toLowerCase()) ? (
                        t("daily.lines.pending")
                      ) : (
                        "—"
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

type LogEvent = {
  repo: DailyRepoCreated | DailyRepoCommitActivity;
  created?: DailyRepoCreated;
  activity?: DailyRepoCommitActivity;
};
function eventsFor(day: DailyActivityEntry) {
  const rows = new Map<string, LogEvent>();
  for (const repo of day.reposCreated) rows.set(repo.fullName.toLowerCase(), { created: repo, repo });
  for (const repo of day.repoCommits) {
    const key = repo.fullName.toLowerCase();
    rows.set(key, { ...rows.get(key), repo, activity: repo });
  }
  return Array.from(rows.values());
}
function Changes({ plus, minus }: { plus: number; minus: number }) {
  const fmt = useFormat();
  return (
    <span className="changes">
      <b>+{fmt.num(plus)}</b>
      <b>−{fmt.num(minus)}</b>
    </span>
  );
}
function LogRow({
  repo,
  created,
  activity: c,
  link,
  sample,
}: LogEvent & { link: boolean; sample: boolean }) {
  const { t, locale } = useLocale();
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  const name = c?.isContributed ? repo.fullName : repo.repoName;
  const size = created?.totalBytes ?? c?.totalRepoBytes ?? 0;
  return (
    <article className="log-event">
      <div className="event-main">
        <span className={created ? "mark violet" : "mark"}>
          {created ? <BookPlus size={17} /> : <GitCommitHorizontal size={18} />}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <a
              href={link ? repo.htmlUrl : undefined}
              target="_blank"
              rel="noreferrer"
              className="font-semibold wrap-anywhere"
            >
              {name}
            </a>
            {repo.private && <LockKeyhole size={13} aria-label={t("repo.private")} />}
            {created && <span className="demo">{t("daily.badge.repoCreated")}</span>}
            {c?.isContributed && <span className="note">{t("daily.badge.contributed")}</span>}
          </div>
          <div className="note flex gap-2 items-center flex-wrap">
            {repo.primaryLanguage && (
              <span className="row-lang gap-1">
                <i style={{ background: getLanguageColor(repo.primaryLanguage, 0) }} />
                {repo.primaryLanguage}
              </span>
            )}
            {size > 0 && <span title={t("daily.repo.currentSize")}>{formatBytes(size)}</span>}
            {created && <>★ {fmt.num(created.stars)}</>}
          </div>
          {created?.description && <p className="note mt-1">{created.description}</p>}
        </div>
        <div className="event-stats">
          {c &&
            (c.linesKnown ? (
              <Changes plus={c.additions} minus={c.deletions} />
            ) : (
              <span className="note" title={t("daily.lines.none")} aria-label={t("daily.lines.none")}>
                —
              </span>
            ))}
          {c &&
            (c.commits.length ? (
              <button
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                title={open ? t("daily.repo.hideCommits") : t("daily.repo.showCommits")}
              >
                {fmt.num(c.commitCount)} commit <ChevronDown size={14} />
              </button>
            ) : (
              <span title={c.linesKnown ? undefined : t("daily.repo.countLowerBound")}>
                {fmt.num(c.commitCount)}
                {!c.linesKnown && "+"} commit
              </span>
            ))}
        </div>
        {link && (
          <Link
            className="tool"
            aria-label={t("repo.deepDive") + " " + name}
            href={"/repo/" + repo.fullName}
          >
            <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
      {open &&
        c?.commits.map((commit) => (
          <div key={commit.sha} className="commit-detail">
            <time>
              {new Date(commit.timestamp).toLocaleTimeString(locale, {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
            <a
              href={sample ? undefined : commit.url}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-accent-text"
            >
              {commit.shortSha}
            </a>
            <span>{commit.message}</span>
            {commit.additions !== null && commit.deletions !== null && (
              <Changes plus={commit.additions} minus={commit.deletions} />
            )}
          </div>
        ))}
    </article>
  );
}
