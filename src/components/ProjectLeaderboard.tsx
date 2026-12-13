"use client";

import { useMemo, useState, useRef, useCallback } from "react";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "./useFormat";
import { downloadPng } from "@/lib/export-png";
import { ChevronDown } from "lucide-react";
import type { RepoInfo } from "@/lib/github";

interface ProjectLeaderboardProps {
  repos: RepoInfo[];
}

type TierKey = "S" | "A" | "B" | "C" | "ALL";
type SortField = "score" | "name" | "density" | "activeDays";

function getTier(score: number): "S" | "A" | "B" | "C" {
  if (score >= 80) return "S";
  if (score >= 60) return "A";
  if (score >= 40) return "B";
  return "C";
}

export default function ProjectLeaderboard({ repos }: ProjectLeaderboardProps) {
  const { t, locale } = useLocale();
  const fmt = useFormat();
  const [exporting, setExporting] = useState(false);
  const [selectedTier, setSelectedTier] = useState<TierKey>("ALL");
  const [sortField, setSortField] = useState<SortField>("score");
  const [sortAsc, setSortAsc] = useState(false);
  const [expandedRepo, setExpandedRepo] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const filteredAndSortedRepos = useMemo(() => {
    return repos
      .filter((r) => r.advancedMetrics !== undefined)
      .filter((r) => {
        if (selectedTier === "ALL") return true;
        return getTier(Math.round(r.advancedMetrics!.projectScore)) === selectedTier;
      })
      .sort((a, b) => {
        const mA = a.advancedMetrics!;
        const mB = b.advancedMetrics!;
        let valA = 0;
        let valB = 0;

        if (sortField === "score") {
          valA = mA.projectScore;
          valB = mB.projectScore;
        } else if (sortField === "density") {
          valA = mA.developmentDensity;
          valB = mB.developmentDensity;
        } else if (sortField === "activeDays") {
          valA = mA.activeDays;
          valB = mB.activeDays;
        } else if (sortField === "name") {
          return sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
        }

        return sortAsc ? valA - valB : valB - valA;
      });
  }, [repos, selectedTier, sortField, sortAsc]);

  const handleExport = useCallback(async () => {
    if (!containerRef.current) return;
    setExporting(true);
    try {
      await downloadPng(containerRef.current, "repo-monitor-ranking");
    } catch (err) {
      console.error("Leaderboard export failed:", err);
    } finally {
      setExporting(false);
    }
  }, []);

  if (repos.length === 0) return null;

  return (
    <div className="card p-4 md:p-6" ref={containerRef}>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5 pb-4 border-b border-hairline">
        <div>
          <h2 className="text-base font-bold text-fg flex items-center gap-2">
            {t("leaderboard.title")}
            <span className="text-xs font-semibold text-accent bg-accent-soft px-2 py-0.5 rounded-full tnum">
              {filteredAndSortedRepos.length} / {repos.length}
            </span>
          </h2>
          <p className="text-xs text-muted mt-1 max-w-xl">{t("leaderboard.desc")}</p>
        </div>

        {/* Filters & Export */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-panel p-1 rounded-xl border border-hairline gap-1">
            {(["ALL", "S", "A", "B", "C"] as TierKey[]).map((tier) => (
              <button
                key={tier}
                onClick={() => setSelectedTier(tier)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  selectedTier === tier
                    ? "bg-surface text-fg shadow-sm border border-hairline"
                    : "text-muted hover:text-fg"
                }`}
              >
                {tier === "ALL" ? t("repos.visibility.all") : tier}
              </button>
            ))}
          </div>
          <button
            data-no-export
            onClick={handleExport}
            disabled={exporting}
            className="btn btn-ghost btn-sm shrink-0"
          >
            {exporting ? t("timeline.exporting") : t("timeline.export")}
          </button>
        </div>
      </div>

      <div className="overflow-auto">
        <table className="checks">
          <thead>
            <tr>
              <th>#</th>
              {(["name", "score", "density", "activeDays"] as const).map((field) => (
                <th
                  key={field}
                  aria-sort={sortField === field ? (sortAsc ? "ascending" : "descending") : "none"}
                >
                  <button onClick={() => toggleSort(field)}>
                    {t(field === "name" ? "leaderboard.repo" : `leaderboard.${field}`)}
                    {sortField === field && (sortAsc ? " ↑" : " ↓")}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          {filteredAndSortedRepos.map((repo, idx) => {
            const m = repo.advancedMetrics!;
            const tier = getTier(m.projectScore);
            const open = expandedRepo === repo.name;
            const breakdown = m.scoreBreakdown;
            return (
              <tbody key={repo.name}>
                <tr>
                  <td>{idx + 1}</td>
                  <th className="text-left">
                    <button
                      className="flex items-center gap-2 text-left"
                      aria-expanded={open}
                      onClick={() => setExpandedRepo(open ? null : repo.name)}
                    >
                      <ChevronDown size={14} className={open ? "rotate-180" : ""} />
                      {repo.name}
                    </button>
                  </th>
                  <td>
                    <span className="demo inline-flex" title={t(`leaderboard.tier${tier}`)}>
                      {tier} · {m.projectScore}
                    </span>
                  </td>
                  <td>{m.developmentDensity.toLocaleString(fmt.tag, { style: "percent" })}</td>
                  <td>
                    {m.activeDays} / {m.totalDurationDays}
                  </td>
                </tr>
                {open && (
                  <tr>
                    <td colSpan={5} className="bg-panel text-left">
                      <p>{repo.description}</p>
                      <p className="t-small mt-2">
                        {m.totalCommits} commit · {repo.stargazers_count} {t("metric.stars")}
                        {m.lastMaintenance &&
                          " · " + t("leaderboard.lastUpdate") + " " + fmt.date(m.lastMaintenance)}
                      </p>
                      {breakdown && (
                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
                          {(
                            [
                              ["effort", 45],
                              ["polish", 25],
                              ["focus", 20],
                              ["recency", 10],
                            ] as const
                          ).map(([key, max]) => (
                            <div key={key}>
                              <dt>{t(`leaderboard.${key}`)}</dt>
                              <dd className="font-bold">
                                {breakdown[key]} / {max}
                              </dd>
                              <div className="h-1.5 mt-2 rounded-full bg-surface">
                                <div
                                  className="rounded-full h-full bg-accent"
                                  style={{ width: (breakdown[key] * 100) / max + "%" }}
                                />
                              </div>
                            </div>
                          ))}
                        </dl>
                      )}
                      {!repo.html_url.includes("/octo-sample/") && (
                        <a
                          className="text-accent-text"
                          href={repo.html_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {locale === "tr" ? "GitHub’da aç" : "Open on GitHub"} ↗
                        </a>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>
      </div>
      {!filteredAndSortedRepos.length && <p className="text-muted p-3 t-small">{t("repos.noMatch")}</p>}
    </div>
  );
}
