"use client";

import { useMemo, useState } from "react";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "@/components/useFormat";
import { formatBytes, getLanguageColor } from "@/lib/utils";
import { getRepoActivityDate, getRepoActivityTimestamp } from "@/lib/repo-activity";
import type { RepoInfo } from "@/lib/github";

import {
  Activity,
  GitCommitHorizontal,
  HardDrive,
  Languages,
  ArrowUpRight,
  Star,
  BookMarked,
  CalendarPlus,
  CalendarDays,
  Code,
  Clock3,
  Minimize2,
  type LucideIcon,
} from "lucide-react";
import { Bar, Figures, Switch } from "../ui/ReportParts";
export default function InsightsPanel({ repos, sample }: { repos: RepoInfo[]; sample: boolean }) {
  const { t, locale } = useLocale();
  const tr = locale === "tr";
  const fmt = useFormat();
  const [metric, setMetric] = useState<"monthly" | "bytes" | "stars">("monthly");
  const insights = useMemo(() => {
    if (repos.length === 0) return null;
    const bySize = repos.filter(r => r.privateMetadata?.languages !== null)
      .sort((a, b) => b.totalBytes - a.totalBytes);
    const byDate = [...repos].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    const dominant: Record<string, number> = {};
    for (const r of repos) {
      const top = r.languagePercentages[0]?.name ?? r.privateMetadata?.primary;
      if (top) dominant[top] = (dominant[top] ?? 0) + 1;
    }
    return {
      languages: Object.entries(dominant).sort((a, b) => b[1] - a[1]),
      measured: bySize,
      biggest: bySize[0],
      smallest: bySize[bySize.length - 1],
      mostStarred: [...repos].sort((a, b) => b.stargazers_count - a.stargazers_count)[0],
      mostLangs: [...repos].sort(
        (a, b) => b.languagePercentages.length - a.languagePercentages.length,
      )[0],
      newest: byDate[0],
      oldest: byDate[byDate.length - 1],
      recent: [...repos].sort((a, b) => getRepoActivityTimestamp(b) - getRepoActivityTimestamp(a))[0],
    };
  }, [repos]);

  if (!insights) return <p className="card pad text-muted">{t("repos.notFound")}</p>;
  const count = (r: RepoInfo) => r.advancedMetrics?.commitsLastMonth ?? 0;
  const value = (r: RepoInfo) =>
    metric === "bytes" ? r.totalBytes : metric === "stars" ? r.stargazers_count : count(r);
  const measured = insights.measured;
  const hasCommits = repos.some(r => r.advancedMetrics);
  const ranked = (metric === "bytes" ? measured : repos).filter(r => metric !== "monthly" || r.advancedMetrics)
    .sort((a, b) => value(b) - value(a)).slice(0, 5);
  const records: [LucideIcon, string, RepoInfo, string][] = [
    [
      Star,
      t("insights.mostStarred"),
      insights.mostStarred,
      fmt.num(insights.mostStarred.stargazers_count) + " ★",
    ],
    [
      Code,
      t("insights.mostLangs"),
      insights.mostLangs,
      insights.mostLangs.languagePercentages.length + " " + t("insights.differentLangs"),
    ],
    [Clock3, t("insights.lastUpdated"), insights.recent, fmt.date(getRepoActivityDate(insights.recent))],
    [CalendarPlus, t("insights.newestRepo"), insights.newest, fmt.date(insights.newest.created_at)],
    [CalendarDays, t("insights.oldestRepo"), insights.oldest, fmt.date(insights.oldest.created_at)],
  ];
  if (measured.length) {
    records.unshift(
      [HardDrive, t("insights.biggestRepo"), insights.biggest, formatBytes(insights.biggest.totalBytes)],
      [Minimize2, t("insights.smallestRepo"), insights.smallest, formatBytes(insights.smallest.totalBytes)],
    );
  }
  const link = (r: RepoInfo) =>
    sample ? undefined : r.private ? r.html_url : "/repo/" + (r.fullName || r.html_url.split("/").slice(-2).join("/"));
  return (
    <>
      <div className="duo">
        <section className="card pad flow-panel">
          <Figures
            items={[
              [Activity, tr ? "Aktif repo" : "Active repos", hasCommits ? repos.filter(count).length : "—", "#926be9"],
              [
                GitCommitHorizontal,
                "Commit",
                hasCommits ? fmt.num(repos.reduce((a, r) => a + count(r), 0)) : "—",
                "var(--line)",
              ],
              [
                HardDrive,
                tr ? "Ort. boyut" : "Avg. size",
                measured.length ? formatBytes(Math.round(measured.reduce((a, r) => a + r.totalBytes, 0) / measured.length)) : "—",
                "#dda128",
              ],
              [
                Languages,
                tr ? "Ort. dil" : "Avg. langs",
                measured.length ? (
                  measured.reduce((a, r) => a + r.languagePercentages.length, 0) / measured.length
                ).toLocaleString(fmt.tag, { maximumFractionDigits: 1 }) : "—",
                "var(--success)",
              ],
            ]}
          />
          <div className="panel-heading flex-wrap">
            <h3>{tr ? "Öne çıkan projeler" : "Top projects"}</h3>
            <Switch
              label={t("repos.sortLabel")}
              value={metric}
              onChange={setMetric}
              options={[
                ["monthly", "Commit"],
                ["bytes", t("stats.table.size")],
                ["stars", t("metric.stars")],
              ]}
            />
          </div>
          <div className="ranking wide-bars">
            {ranked.map((r) => (
              <a key={r.name} href={link(r)} rel="noreferrer">
                <span className="truncate">{r.name}</span>
                <Bar value={value(r)} max={value(ranked[0])} />
                <b>{metric === "bytes" ? formatBytes(value(r)) : fmt.num(value(r))}</b>
              </a>
            ))}
          </div>
          <p className="note">
            {tr
              ? "Aktif repo ve commit sayıları son 30 günü kapsar."
              : "Active repository and commit counts cover the past 30 days."}
          </p>
        </section>
        <section className="card pad flow-panel">
          <h3>{tr ? "Projelerin ana dilleri" : "Primary languages"}</h3>
          <div className="ranking">
            {insights.languages.slice(0, 6).map(([name, n], i) => (
              <div key={name}>
                <span className="truncate">{name}</span>
                <Bar value={n} max={repos.length} color={getLanguageColor(name, i)} />
                <b>{n} repo</b>
              </div>
            ))}
            {!insights.languages.length && <span className="note">{t("visibility.noCode")}</span>}
          </div>
          <div className="code-total">
            <span className="flex items-center gap-2">
              <BookMarked size={15} />
              {tr ? "İncelenen repo" : "Repositories analyzed"}
            </span>
            <b>{repos.length}</b>
          </div>
        </section>
      </div>
      <section className="card pad">
        <h3 className="studio-title mb-4">{tr ? "Repolardan öne çıkanlar" : "Project highlights"}</h3>
        <div className="records">
          {records.map(([Icon, label, r, detail]) => (
            <a key={label} href={link(r)} rel="noreferrer">
              <span>
                <Icon size={15} />
                {label}
              </span>
              <strong className="truncate">{r.name}</strong>
              <span>
                {detail}
                {!sample && <ArrowUpRight size={14} />}
              </span>
            </a>
          ))}
        </div>
      </section>
    </>
  );
}
