"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { useLocale } from "@/components/LocaleProvider";
import { formatBytes } from "@/lib/utils";
import type { RepoDeepAnalysis } from "@/lib/github";
import type { TranslationKey } from "@/lib/i18n";
import WatchButton from "@/components/WatchButton";
import { Languages } from "./analyze/Overview";
import {
  Star,
  GitFork,
  Eye,
  Users,
  BookMarked,
  GitBranch,
  CircleDot,
  GitPullRequest,
  Tag,
  Database,
} from "lucide-react";
import { useCommitHistory } from "./useCommitHistory";
import useFormat from "./useFormat";

interface RepoDeepDiveProps {
  data: RepoDeepAnalysis;
}

export default function RepoDeepDive({ data }: RepoDeepDiveProps) {
  const { t, locale } = useLocale();
  const fmt = useFormat();
  const history = useCommitHistory(data.owner, data.repo);

  const dowLabels = [0, 1, 2, 3, 4, 5, 6].map((d) => t(`deep.dow.${d}` as TranslationKey));

  const weekdayData = data.commitsByWeekday.map((count, i) => ({
    label: dowLabels[i],
    count,
  }));
  const hourData = data.commitsByHour.map((count, i) => ({
    label: String(i).padStart(2, "0"),
    count,
  }));
  const dailyData = data.commitActivity.map((d) => ({
    label: d.date.substring(5), // MM-DD
    count: d.count,
  }));

  const maxContrib = data.contributors[0]?.contributions ?? 1;
  const busFactorLow = data.busFactor > 0 && data.busFactor <= 2;

  const tooltipStyle = {
    borderRadius: "12px",
    border: "1px solid var(--hairline)",
    background: "var(--surface)",
    color: "var(--fg)",
    boxShadow: "0 4px 20px rgba(0,0,0,0.15)",
    fontSize: "12px",
  } as const;

  const stats = [
    [Star, t("metric.stars"), fmt.num(data.stars)],
    [GitFork, t("metric.forks"), fmt.num(data.forks)],
    [Eye, t("metric.watchers"), fmt.num(data.watchers)],
    [Users, t("metric.contributorCount"), fmt.num(data.contributorCount)],
    [CircleDot, t("metric.openIssues"), fmt.num(data.openIssues)],
    [GitPullRequest, t("metric.openPRs"), fmt.num(data.openPRs)],
    [Tag, t("metric.releaseCount"), fmt.num(data.releaseCount)],
    [Database, locale === "tr" ? "Repo boyutu" : "Repo size", formatBytes(data.sizeKb * 1024)],
  ] as const;
  return (
    <div className="detail space-y-5">
      <header className="flex flex-wrap items-center gap-5 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex gap-2 items-center text-muted t-small">
            <GitBranch size={15} />
            {data.defaultBranch}
            {data.isArchived && <span>{t("deep.archived")}</span>}
          </div>
          <h1 className="text-3xl break-all mt-2">{data.repo}</h1>
          {data.description && (
            <p className="mt-2 max-w-2xl text-muted break-words">{data.description}</p>
          )}
          <div className="flex gap-2 mt-3 flex-wrap">
            {data.topics.slice(0, 10).map((topic) => (
              <span key={topic} className="demo">
                {topic}
              </span>
            ))}
          </div>
        </div>
        <WatchButton type="repo" label={data.fullName} />
      </header>
      <dl className="card figures repo-stats">
        {stats.map(([Icon, label, value]) => (
          <div key={label}>
            <dt>
              <Icon size={16} className="text-accent-text" />
              {label}
            </dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        {/* Commit cadence */}
        <div className="bg-surface rounded-2xl border border-hairline p-6">
          <div className="flex items-baseline justify-between flex-wrap gap-2 mb-4">
            <h3 className="t-title">{t("deep.commitCadence")}</h3>
            <span className="text-xs text-faint">
              {data.recentCommits} {t("deep.commitsAnalyzed")}
              {data.windowDays > 0 && ` · ${data.windowDays} ${t("deep.days")}`}
            </span>
          </div>

          {/* Recent daily activity */}
          {dailyData.length > 1 && (
            <div className="mb-6">
              <p className="text-xs text-muted mb-2">{t("deep.recentActivity")}</p>
              <ResponsiveContainer width="100%" height={120}>
                <BarChart data={dailyData}>
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 9, fill: "var(--faint)" }}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: "var(--faint)" }}
                    width={24}
                  />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--panel)" }} />
                  <Bar
                    dataKey="count"
                    name="Commit"
                    maxBarSize={48}
                    fill="var(--line)"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <p className="text-xs text-muted mb-2">{t("deep.byWeekday")}</p>
              <ResponsiveContainer width="100%" height={140}>
                <BarChart data={weekdayData}>
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--faint)" }} />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: "var(--faint)" }}
                    width={24}
                  />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--panel)" }} />
                  <Bar dataKey="count" name="Commit" maxBarSize={48} radius={[3, 3, 0, 0]}>
                    {weekdayData.map((d, i) => (
                      <Cell key={i} fill={i === 0 || i === 6 ? "#f3a15a" : "#f16651"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div>
              <p className="text-xs text-muted mb-2">{t("deep.byHour")}</p>
              <ResponsiveContainer width="100%" height={140}>
                <BarChart data={hourData}>
                  <XAxis dataKey="label" tick={{ fontSize: 8, fill: "var(--faint)" }} interval={2} />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: "var(--faint)" }}
                    width={24}
                  />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--panel)" }} />
                  <Bar
                    dataKey="count"
                    name="Commit"
                    maxBarSize={48}
                    fill="#35afa8"
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <Languages repos={[]} languages={data.languages} totalBytes={data.totalBytes} />
      </div>
      <section className="card p-5">
        {history.trigger}
        {history.content}
      </section>
      <div className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
        <section className="card p-6">
          <h3 className="t-title flex gap-2 items-center">
            <BookMarked size={19} />
            {t("deep.busFactor")}
          </h3>
          <strong className="block mt-4 text-4xl">
            {data.busFactor}{" "}
            <small className="text-sm text-muted">
              ({data.busFactorPct}% {t("deep.ofCommits")})
            </small>
          </strong>
          <p className="text-muted mt-3">{t("deep.busFactorDesc")}</p>
          {data.busFactor > 0 && (
            <p className={busFactorLow ? "text-warning mt-4" : "text-success mt-4"}>
              {busFactorLow ? t("deep.busFactorWarn") : t("deep.busFactorGood")}
            </p>
          )}
        </section>
        {/* Contributors */}
        <div className="bg-surface rounded-2xl border border-hairline p-6">
          <h3 className="font-semibold text-fg mb-4">
            {t("deep.contributors")}
            <span className="text-xs font-normal text-faint ml-2">{data.contributorCount}</span>
          </h3>
          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {data.contributors.map((c) => (
              <a
                key={c.login}
                href={c.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 group"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.avatar_url} alt={c.login} className="w-7 h-7 rounded-full shrink-0" />
                <span className="text-sm font-medium text-fg w-32 truncate group-hover:text-accent-text">
                  {c.login}
                </span>
                <div className="flex-1 bg-panel rounded-full h-2.5">
                  <div
                    className="h-2.5 rounded-full bg-accent"
                    style={{ width: `${(c.contributions / maxContrib) * 100}%` }}
                  />
                </div>
                <span className="font-mono text-xs text-muted w-12 text-right">
                  {c.contributions.toLocaleString()}
                </span>
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Releases + Hygiene */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-surface rounded-2xl border border-hairline p-6">
          <div className="flex items-baseline justify-between mb-4">
            <h3 className="font-semibold text-fg">{t("deep.releases")}</h3>
            <span className="text-xs text-faint">
              {data.releaseCount} {t("deep.totalReleases")}
            </span>
          </div>
          {data.releases.length > 0 ? (
            <ol className="relative border-l border-hairline-strong ml-2 space-y-4">
              {data.releases.map((r) => (
                <li key={r.tag} className="ml-4">
                  <div className="absolute w-2.5 h-2.5 bg-accent rounded-full -left-[5px] mt-1.5" />
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-semibold text-accent-text hover:underline"
                  >
                    {r.tag}
                  </a>
                  {r.name && r.name !== r.tag && (
                    <span className="text-sm text-muted ml-2">{r.name}</span>
                  )}
                  {r.publishedAt && (
                    <div className="text-xs text-faint mt-0.5">{fmt.date(r.publishedAt)}</div>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-faint italic">{t("deep.noReleases")}</p>
          )}
        </div>

        <div className="bg-surface rounded-2xl border border-hairline p-6">
          <h3 className="font-semibold text-fg mb-4">{t("deep.hygiene")}</h3>
          <div className="space-y-3">
            <HygieneRow label={t("deep.readme")} ok={data.hasReadme} />
            <HygieneRow label={t("deep.ci")} ok={data.hasCI} />
            <HygieneRow
              label={t("deep.license")}
              ok={!!data.license}
              detail={data.license ?? undefined}
            />
          </div>
          <div className="grid grid-cols-2 gap-3 mt-5 pt-4 border-t border-hairline text-sm">
            <div>
              <div className="text-xs text-faint">{t("deep.created")}</div>
              <div className="text-fg">{data.createdAt ? fmt.date(data.createdAt) : "—"}</div>
            </div>
            <div>
              <div className="text-xs text-faint">{t("deep.lastCommit")}</div>
              <div className="text-fg">{data.lastCommitDate ? fmt.date(data.lastCommitDate) : "—"}</div>
            </div>
          </div>
          {data.homepage && /^https?:\/\//i.test(data.homepage) && (
            <a
              href={data.homepage}
              target="_blank"
              rel="noopener noreferrer"
              className="block mt-3 text-sm text-accent-text hover:underline truncate"
            >
              {data.homepage}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function HygieneRow({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-fg">{label}</span>
      <span className={`text-sm font-medium ${ok ? "text-emerald-500" : "text-faint"}`}>
        {ok ? `✓ ${detail ?? ""}`.trim() : "✗"}
      </span>
    </div>
  );
}
