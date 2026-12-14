import type { RepoInfo } from "./github";
import { computeDiff, type Snapshot } from "./watchlist";

export const DAY_MS = 86_400_000;
export const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);

export interface DayCount {
  date: string;
  count: number;
  partial: boolean;
  created: number;
}

function sum(days: DayCount[]) {
  return {
    count: days.reduce((total, d) => total + d.count, 0),
    partial: days.some((d) => d.partial),
    created: days.reduce((total, d) => total + d.created, 0),
    activeDays: days.filter((d) => d.count > 0).length,
  };
}

function period(days: DayCount[]) {
  const current = sum(days.slice(7));
  const previous = sum(days.slice(0, 7));
  return {
    current, previous, days: days.slice(7), priorDays: days.slice(0, 7),
    delta: current.partial || previous.partial ? null : current.count - previous.count,
  };
}

/** Calendar days match the UTC date keys produced by the profile analysis.
 * Never shift a quiet week back to the latest activity or fill a cache gap. */
export function buildWeeklyDigest(repos: RepoInfo[], end: string, asOf: string) {
  const last = Date.parse(end);
  const days: DayCount[] = Array.from({ length: 14 }, (_, index) => {
    const date = utcDay(last - (13 - index) * DAY_MS);
    return { date, count: 0, partial: date > asOf, created: 0 };
  });

  const projects = repos.filter((repo) => !repo.isContributed).map((repo) => {
    const created = repo.created_at?.slice(0, 10);
    const metrics = repo.advancedMetrics;
    const counts = metrics?.commitsByDate;
    const dates = new Set((metrics?.commitDates ?? []).map((date) => date.slice(0, 10)));
    const oldest = counts && Object.keys(counts).sort()[0];
    // Older reports have distinct active days only. They establish a lower
    // bound of one commit per such day, never an exact commit count.
    const capped = metrics?.commitSampleTruncated ?? ((metrics?.totalCommits ?? 0) >= 100);
    const values = days.map((day) => {
      const { date } = day;
      const before = created && date < created;
      const value = counts?.[date];
      const count = before || date > asOf ? 0
        : typeof value === "number" && value > 0 ? value : dates.has(date) ? 1 : 0;
      const partial = date > asOf || (!before && (!counts ||
        (capped && (!oldest || date <= oldest)) || (dates.has(date) && !value)));
      const added = Number(date === created && date <= asOf);
      day.count += count;
      day.created += added;
      day.partial ||= partial;
      return { date, count, partial, created: added };
    });
    return { repo, ...period(values) };
  });

  return {
    ...period(days),
    projects: projects.filter(({ current }) => current.count || current.created)
      .sort((a, b) => b.current.count - a.current.count || a.repo.name.localeCompare(b.repo.name)),
    start: days[7].date, end,
  };
}

export type WeeklyDigestData = ReturnType<typeof buildWeeklyDigest>;

/** Compare only the actual interval covered by checks within the window. */
export function watchedChange(history: Snapshot[], id: string, start: string, now: number) {
  const from = Date.parse(start);
  const matches = history.filter((s) => s.type === "repo" && s.watchId === id &&
    s.timestamp >= from && s.timestamp <= now).sort((a, b) => a.timestamp - b.timestamp);
  const first = matches[0];
  const last = matches.at(-1);
  if (!last || first.timestamp === last.timestamp) return null;
  const diff = computeDiff(first, last);
  return { from: first.timestamp, to: last.timestamp, metrics: diff.metrics, release: diff.newReleaseTag };
}
