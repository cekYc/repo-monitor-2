"use client";

import { useMemo, useState, useRef, useCallback } from "react";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "./useFormat";
import type { RepoInfo } from "@/lib/github";
import { getRepoActivityDate, getRepoActivityTimestamp } from "@/lib/repo-activity";

interface RepoTimelineProps {
  repos: RepoInfo[];
  onPick: (name: string) => void;
}

interface Row {
  name: string;
  created: number;
  updated: number;
  sameDay: boolean;
  commitDates: number[];
  metrics: RepoInfo["advancedMetrics"];
}

const ROW_H = 28;
const LABEL_W = 128;
const TICK_COUNT = 7;

function tickAlignClass(index: number, count: number): string {
  if (index === 0) return "translate-x-0";
  if (index === count - 1) return "-translate-x-full";
  return "-translate-x-1/2";
}

export default function RepoTimeline({ repos, onPick }: RepoTimelineProps) {
  const { t } = useLocale();
  const { date: formatDate } = useFormat();
  const [hovered, setHovered] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleExport = useCallback(async () => {
    if (!containerRef.current) return;
    setExporting(true);
    try {
      const { downloadPng } = await import("@/lib/export-png");

      const scrollDiv = containerRef.current.querySelector("[data-scroll-container]") as HTMLElement;
      const originalMaxHeight = scrollDiv.style.maxHeight;
      const originalOverflow = scrollDiv.style.overflowY;

      scrollDiv.style.maxHeight = "none";
      scrollDiv.style.overflowY = "visible";

      try {
        await downloadPng(containerRef.current, "timeline-" + Date.now());
      } finally {
        scrollDiv.style.maxHeight = originalMaxHeight;
        scrollDiv.style.overflowY = originalOverflow;
      }
    } catch (err) {
      console.error("Timeline export failed:", err);
    } finally {
      setExporting(false);
    }
  }, []);

  const rows: Row[] = useMemo(() => {
    return repos
      .filter((r) => r.created_at && getRepoActivityDate(r))
      .map((r) => {
        const activityDate = getRepoActivityDate(r);
        return {
          name: r.name,
          created: new Date(r.created_at).getTime(),
          updated: getRepoActivityTimestamp(r),
          sameDay: r.created_at.slice(0, 10) === activityDate.slice(0, 10),
          commitDates: (r.advancedMetrics?.commitsByDate
            ? Object.keys(r.advancedMetrics.commitsByDate)
            : r.advancedMetrics?.commitDates || []
          ).map((d) => new Date(d).getTime()),
          metrics: r.advancedMetrics,
        };
      })
      .sort((a, b) => a.created - b.created);
  }, [repos]);

  const { min, max } = useMemo(() => {
    if (rows.length === 0) return { min: 0, max: 1 };
    let mn = Infinity;
    let mx = -Infinity;
    for (const r of rows) {
      if (r.created < mn) mn = r.created;
      if (r.updated > mx) mx = r.updated;
    }
    if (mn === mx) mx = mn + 1000 * 60 * 60 * 24;
    return { min: mn, max: mx };
  }, [rows]);

  const pct = (ts: number) => ((ts - min) / (max - min)) * 100;

  const ticks = useMemo(
    () => Array.from({ length: TICK_COUNT }, (_, i) => min + ((max - min) * i) / (TICK_COUNT - 1)),
    [min, max],
  );

  if (rows.length === 0) return null;

  return (
    <div className="pad repo-periods" ref={containerRef}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-fg">
          {t("timeline.title")}
          <span className="text-xs text-faint tnum ml-2">{rows.length}</span>
        </h2>
        <button
          data-no-export
          onClick={handleExport}
          disabled={exporting}
          className="btn btn-ghost btn-sm shrink-0"
        >
          {exporting ? t("timeline.exporting") : t("timeline.export")}
        </button>
      </div>

      {/* Axis */}
      <div className="flex items-center gap-3 mb-1">
        <span className="shrink-0 period-name" style={{ width: LABEL_W }} />
        <div className="relative flex-1 h-5 border-b border-hairline">
          {ticks.map((tk, i) => (
            <span
              key={i}
              className={`timeline-label absolute -top-0.5 text-[11px] text-faint tnum whitespace-nowrap ${tickAlignClass(i, TICK_COUNT)}`}
              style={{ left: `${pct(tk)}%` }}
            >
              {formatDate(new Date(tk).toISOString())}
            </span>
          ))}
        </div>
      </div>

      {/* Rows with Grid Lines */}
      <div className="relative mt-2">
        {/* Background Grid */}
        <div className="absolute inset-0 pointer-events-none flex gap-3">
          <span className="shrink-0 period-name" style={{ width: LABEL_W }} />
          <div className="relative flex-1 opacity-40">
            {ticks.map((tk, i) => (
              <div
                key={i}
                className="absolute inset-y-0 border-l border-hairline border-dashed"
                style={{ left: `${pct(tk)}%` }}
              />
            ))}
          </div>
        </div>

        <div className="max-h-96 overflow-y-auto pr-1 relative z-10" data-scroll-container>
          {rows.map((r) => {
            const left = pct(r.created);
            const right = pct(r.updated);
            return (
              <div
                key={r.name}
                className={`flex items-center gap-3 rounded-lg px-1 -mx-1 transition-colors ${
                  hovered === r.name ? "bg-panel" : ""
                }`}
                style={{ height: ROW_H }}
                onMouseEnter={() => setHovered(r.name)}
                onMouseLeave={() => setHovered(null)}
              >
                <button
                  className="shrink-0 period-name text-xs font-semibold hover:text-accent-text text-left truncate"
                  style={{ width: LABEL_W }}
                  title={t("daily.table.filterByRepo")}
                  onClick={() => onPick(r.name)}
                >
                  {r.name}
                </button>
                <div className="relative flex-1 h-full">
                  <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-hairline" />
                  {r.sameDay && r.commitDates.length === 0 ? (
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-accent"
                      style={{ left: `${left}%` }}
                      title={`${r.name} · ${formatDate(new Date(r.created).toISOString())}`}
                    />
                  ) : (
                    <>
                      <div
                        className="absolute top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-accent-line"
                        style={{ left: `${left}%`, width: `${Math.max(right - left, 0.5)}%` }}
                      />
                      {r.commitDates.map((ts, idx) => (
                        <div
                          key={idx}
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-2.5 rounded-[1px] bg-accent"
                          style={{ left: `${pct(ts)}%` }}
                        />
                      ))}
                      <div
                        className="absolute top-0 bottom-0 z-10 cursor-help"
                        style={{ left: `${left}%`, width: `${Math.max(right - left, 0.5)}%` }}
                        title={
                          r.metrics
                            ? `${r.name}\n${t("timeline.totalDuration")}: ${r.metrics.totalDurationDays} ${t("timeline.days")}\n${t("timeline.activeDays")}: ${r.metrics.activeDays} ${t("timeline.days")}\n${t("timeline.lastMaintenance")}: ${r.metrics.lastMaintenance ? formatDate(r.metrics.lastMaintenance) : "-"}\n${t("timeline.density")}: %${Math.round(r.metrics.developmentDensity * 100)}\n${t("timeline.projectScore")}: ${Math.round(r.metrics.projectScore)} / 100`
                            : `${r.name}\n${t("repo.createdAt")}: ${formatDate(new Date(r.created).toISOString())}\n${t("repo.updatedAt")}: ${formatDate(new Date(r.updated).toISOString())}`
                        }
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 mt-3 pt-3 border-t border-hairline text-xs text-faint">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-1 h-2.5 rounded-[1px] bg-accent inline-block" />
          {t("timeline.activeDays")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1.5 rounded-full bg-accent-line inline-block" />
          {t("timeline.totalDuration")}
        </span>
        <span className="text-faint">{t("timeline.noChange")}</span>
      </div>
    </div>
  );
}
