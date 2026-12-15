"use client";

import { useMemo, useRef, useState } from "react";
import {
  BookMarked,
  ChevronDown,
  CircleHelp,
  CircleDot,
  GitCommitHorizontal,
  GitFork,
  Maximize2,
  Star,
  X,
} from "lucide-react";
import { useLocale } from "../LocaleProvider";
import useFormat from "../useFormat";
import type { RepoInfo } from "@/lib/github";
import { SAMPLE_DATE } from "@/lib/sample-analysis";
import { formatBytes, getLanguageColor } from "@/lib/utils";

export function languageTotals(repos: RepoInfo[]) {
  const bytes = new Map<string, number>();
  let totalBytes = 0;
  for (const repo of repos) {
    for (const [lang, size] of Object.entries(repo.languages)) {
      bytes.set(lang, (bytes.get(lang) ?? 0) + size);
      totalBytes += size;
    }
  }
  const languages = Array.from(bytes, ([name, size]) => ({
    name,
    bytes: size,
    value: totalBytes ? (size * 100) / totalBytes : 0,
  })).sort((a, b) => b.bytes - a.bytes);
  return { languages, totalBytes };
}

type OverviewProps = ReturnType<typeof languageTotals> & { repos: RepoInfo[]; sample: boolean };

export default function Overview({ repos, languages, totalBytes, sample }: OverviewProps) {
  const { t, locale } = useLocale();
  const fmt = useFormat();
  const privateOnly = repos.length > 0 && repos.every(r => r.privateMetadata);
  const openItems = repos.map(r => r.privateMetadata?.openItems);
  const figures = [
    [BookMarked, locale === "tr" ? "Repo" : "Repos", repos.length, "#8d68d9"],
    privateOnly ? [
      CircleDot, t("private.open"),
      openItems.some(n => n == null) ? null : openItems.reduce<number>((sum, n) => sum + (n ?? 0), 0),
      "#f26454",
    ] as const : [
      GitCommitHorizontal,
      locale === "tr" ? "Commit" : "Commits",
      repos.reduce((a, r) => a + (r.advancedMetrics?.totalCommits ?? 0), 0),
      "#f26454",
    ] as const,
    [Star, t("metric.totalStars"), repos.reduce((a, r) => a + r.stargazers_count, 0), "#e59d15"],
    [GitFork, t("metric.totalForks"), repos.reduce((a, r) => a + r.forks_count, 0), "#0eaa94"],
  ] as const;

  return (
    <div className="overview">
      <section className="card pulse-panel">
        <dl className="figures">
          {figures.map(([Icon, label, n, color]) => (
            <div key={label}>
              <dt>
                <Icon size={17} color={color} strokeWidth={2.2} />
                {Icon === GitCommitHorizontal || Icon === BookMarked ? (
                  <>
                    <span className="hidden sm:inline">
                      {Icon === GitCommitHorizontal
                        ? t("metric.totalCommits")
                        : locale === "tr"
                          ? "Toplam repo"
                          : "Repositories"}
                    </span>
                    <span className="sm:hidden">{label}</span>
                  </>
                ) : (
                  label
                )}
              </dt>
              <dd title={n === null ? undefined : fmt.num(n)}>
                {n === null ? "—" : n < 1000000 ? fmt.num(n) : n.toLocaleString(fmt.tag, { notation: "compact" })}
              </dd>
            </div>
          ))}
        </dl>
        <Pulse repos={repos} sample={sample} lastPush={privateOnly} />
      </section>
      <Languages repos={repos} languages={languages} totalBytes={totalBytes} />
    </div>
  );
}

function Pulse({ repos, sample, lastPush }: Pick<OverviewProps, "repos" | "sample"> & { lastPush: boolean }) {
  const { locale, t } = useLocale();
  const fmt = useFormat();
  const tr = locale === "tr";
  const [range, setRange] = useState(30);
  const [cursor, setCursor] = useState<number | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const end = sample ? SAMPLE_DATE : today;
  // Old caches have only distinct dates, so label that series as active repos.
  const distinct = repos.some(
    (r) => !r.advancedMetrics?.commitsByDate && r.advancedMetrics?.commitDates.length,
  );
  const title = lastPush ? t("owner.pushes") : distinct
    ? tr
      ? "Aktif repolar"
      : "Active repositories"
    : tr
      ? "Commit aktivitesi"
      : "Commit activity";
  const points = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { advancedMetrics: m, pushed_at } of repos) {
      if (lastPush && pushed_at) {
        const day = pushed_at.slice(0, 10);
        counts.set(day, (counts.get(day) ?? 0) + 1);
        continue;
      }
      if (!m) continue;
      if (distinct) {
        for (const day of new Set(m.commitDates.map((d) => d.slice(0, 10))))
          counts.set(day, (counts.get(day) ?? 0) + 1);
      } else {
        for (const [day, n] of Object.entries(m.commitsByDate ?? {}))
          counts.set(day, (counts.get(day) ?? 0) + n);
      }
    }
    const date = new Intl.DateTimeFormat(fmt.tag, { day: "numeric", month: "short", timeZone: "UTC" });
    return Array.from({ length: range }, (_, i) => {
      const at = new Date(Date.parse(end) - (range - i - 1) * 86400000);
      return { label: date.format(at), count: counts.get(at.toISOString().slice(0, 10)) ?? 0 };
    });
  }, [range, end, repos, fmt, distinct, lastPush]);
  const step = Math.max(1, Math.ceil(Math.max(...points.map((p) => p.count)) / 3));
  const x = (i: number) => (100 * i) / (range - 1);
  const y = (i: number) => 100 - (100 * points[i].count) / (step * 3);
  const line = points
    .map((_, i) => {
      if (!i) return `M0 ${y(0)}`;
      const mid = (x(i - 1) + x(i)) / 2;
      return `C${mid} ${y(i - 1)}, ${mid} ${y(i)}, ${x(i)} ${y(i)}`;
    })
    .join(" ");
  const index = Math.min(cursor ?? range - 1, range - 1);
  return (
    <>
      <div className="panel-heading">
        <h3>
          {title}
          {!sample && (
            <span tabIndex={0} className="hint" aria-label={tr ? "Kapsam" : "Coverage"}>
              <CircleHelp size={14} />
              <span>
                {lastPush ? t("owner.pushHint") : tr
                  ? "Her reponun en yeni 100 commit’i incelenir. Uzun geçmişlerde toplam commit sayısı tahminidir."
                  : "Based on up to 100 recent commits per repo. All-time totals for long histories are estimates."}
              </span>
            </span>
          )}
        </h3>
        <label className="range">
          <select
            aria-label={tr ? "Tarih aralığı" : "Date range"}
            value={range}
            onChange={(e) => {
              setRange(Number(e.target.value));
              setCursor(null);
            }}
          >
            {(sample ? [7, 14, 30] : [7, 14, 30, 90]).map((n) => (
              <option key={n} value={n}>
                {tr ? `Son ${n} gün` : `Last ${n} days`}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <div
        className="plot"
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-valuemin={1}
        aria-valuemax={range}
        aria-valuenow={index + 1}
        aria-valuetext={points[index].label + " · " + points[index].count}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setCursor(Math.max(0, index - 1));
          if (e.key === "ArrowRight") setCursor(Math.min(range - 1, index + 1));
          if (e.key === "Escape") setCursor(null);
        }}
        onFocus={() => setCursor((i) => i ?? range - 1)}
        onBlur={() => setCursor(null)}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          setCursor(
            Math.max(0, Math.min(range - 1, Math.round(((e.clientX - b.left) / b.width) * (range - 1)))),
          );
        }}
        onPointerLeave={() => setCursor(null)}
      >
        {[3, 2, 1, 0].map((n) => (
          <div className="guide" key={n} style={{ top: ((3 - n) * 100) / 3 + "%" }}>
            <span>{n * step}</span>
          </div>
        ))}
        {points.every((p) => !p.count) && (
          <span className="plot-empty">
            {tr ? "Bu aralıkta kayıt yok" : "No activity recorded in this range"}
          </span>
        )}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="sun" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".32" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".025" />
            </linearGradient>
          </defs>
          <path d={line + " V100 H0 Z"} fill="url(#sun)" />
          <path
            d={line}
            stroke="currentColor"
            vectorEffect="non-scaling-stroke"
            strokeWidth="2.6"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
        <i className="plot-dot" style={{ left: x(index) + "%", top: y(index) + "%" }} />
        {cursor !== null && (
          <div className="plot-focus" style={{ left: x(index) + "%" }}>
            <span style={{ transform: "translateX(-" + x(index) + "%)" }}>
              {points[index].label} · {points[index].count}
            </span>
          </div>
        )}
        <div className="axis">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>{points[Math.round((i * (range - 1)) / 6)].label}</span>
          ))}
        </div>
      </div>
    </>
  );
}

export function Languages({ repos, languages, totalBytes }: Omit<OverviewProps, "sample">) {
  const { t, locale } = useLocale();
  const fmt = useFormat();
  const tr = locale === "tr";
  const [scope, setScope] = useState("all");
  const [hover, setHover] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const filtered =
    scope === "all"
      ? languages
      : languageTotals(repos.filter((r) => r.private === (scope === "private"))).languages;
  const parts =
    languages.length > 6
      ? [
          ...languages.slice(0, 5),
          {
            name: t("stats.other"),
            value: languages.slice(5).reduce((a, b) => a + b.value, 0),
            bytes: languages.slice(5).reduce((a, b) => a + b.bytes, 0),
          },
        ]
      : languages;
  const percent = (n: number) =>
    (n / 100).toLocaleString(fmt.tag, { style: "percent", maximumFractionDigits: 1 });
  const color = (i: number) =>
    parts[i].name === t("stats.other") ? "#bdb8c8" : getLanguageColor(parts[i].name, i);
  const current = hover !== null ? parts[hover] : null;
  const title = tr ? "Dil dağılımı" : "Language breakdown";
  const measured = repos.filter(r => r.privateMetadata?.diskBytes !== null);
  const diskBytes = measured.reduce((sum, r) => sum + r.size * 1024, 0);
  const missingCode = repos.filter(r => r.privateMetadata?.languages === null).length;
  return (
    <section className="card language-panel">
      <div className="panel-heading">
        <h3>{title}</h3>
        <button
          className="tool"
          onClick={() => {
            setScope("all");
            dialog.current?.showModal();
          }}
          data-no-export
          aria-label={t("stats.distribution.title")}
          title={t("stats.distribution.title")}
        >
          <Maximize2 size={16} />
        </button>
      </div>
      <div className="mix">
        <div className="ring-chart">
          <svg viewBox="0 0 120 120" aria-hidden>
            {!totalBytes && (
              <circle cx="60" cy="60" r="49" fill="none" stroke="var(--panel)" strokeWidth="19" />
            )}
            {parts.map((l, i) => (
              <circle
                key={l.name}
                cx="60"
                cy="60"
                r="49"
                fill="none"
                pathLength="100"
                stroke={color(i)}
                strokeWidth={i === hover ? 21 : 18}
                opacity={current && i !== hover ? 0.45 : 1}
                strokeDasharray={Math.max(0, l.value - (parts.length > 1 ? 0.6 : 0)) + " 100"}
                strokeDashoffset={-parts.slice(0, i).reduce((a, b) => a + b.value, 0)}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
            ))}
          </svg>
          <div>
            <b>{current ? percent(current.value) : languages.length}</b>
            <span>{current ? formatBytes(current.bytes) : tr ? "dil" : "languages"}</span>
          </div>
        </div>
        <div className="legend">
          {parts.map((l, i) => (
            <button
              key={l.name}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              onClick={() => dialog.current?.showModal()}
            >
              <i style={{ background: color(i) }} />
              <span className="truncate" title={l.name}>
                {l.name}
              </span>
              <b>{percent(l.value)}</b>
            </button>
          ))}
          {!parts.length && <p className="t-small text-muted">{t("repo.noLangs")}</p>}
        </div>
      </div>
      <div className="code-total repo-sizes" title={t("private.explain")}>
        <div><span>{t("compare.totalCode")}</span>
          <b>{missingCode && missingCode === repos.length ? "—" : formatBytes(totalBytes)}</b>
        </div>
        {repos.length > 0 && <div>
          <span>{t("private.disk")}</span>
          <b>{measured.length ? formatBytes(diskBytes) : "—"}</b>
        </div>}
      </div>
      {missingCode > 0 && <p className="note mt-2">{t("private.missing")}</p>}
      {measured.length < repos.length && <p className="note mt-2">{t("owner.diskMissing")}</p>}
      <dialog
        ref={dialog}
        className="sheet"
        aria-label={title}
        data-no-export
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="p-5">
          <div className="panel-heading">
            <h3>{title}</h3>
            <button
              className="tool"
              onClick={() => dialog.current?.close()}
              aria-label={tr ? "Kapat" : "Close"}
            >
              <X size={18} />
            </button>
          </div>
          {repos.length > 0 && (
            <select
              className="field my-4"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              aria-label={t("repos.visibility.label")}
            >
              <option value="all">{t("repos.visibility.all")}</option>
              <option value="public">{t("repos.visibility.public")}</option>
              <option value="private">{t("repos.visibility.private")}</option>
            </select>
          )}
          {filtered.map((l, i) => (
            <div className="breakdown" key={l.name}>
              <b>{l.name}</b>
              <span>{formatBytes(l.bytes)}</span>
              <span>{percent(l.value)}</span>
              <div>
                <div style={{ width: l.value + "%", background: getLanguageColor(l.name, i) }} />
              </div>
            </div>
          ))}
          {!filtered.length && <p className="t-small">{t("repos.notFound")}</p>}
        </div>
      </dialog>
    </section>
  );
}
