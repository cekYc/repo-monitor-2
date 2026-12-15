"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useCommitHistory } from "../useCommitHistory";
import SegmentBar from "@/components/SegmentBar";
import WatchButton from "@/components/WatchButton";
import {
  ArrowUpRight,
  BookMarked,
  ChevronDown,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  GitFork,
  Lock,
  Star,
} from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "@/components/useFormat";
import { formatBytes, getLanguageColor } from "@/lib/utils";
import { getRepoActivityDate } from "@/lib/repo-activity";
import type { RepoInfo } from "@/lib/github";

/** One repository. Collapsed it answers "how big, how active, what language";
 *  expanded it carries the full language list, the commit timeline and the link
 *  into the deep dive. */
export default function RepoCard({
  repo,
  owner,
  isExcluded,
  onToggleExclude,
  selectionMode,
  selected,
  sample,
  collectionButton,
  onToggleSelect,
}: {
  repo: RepoInfo;
  owner: string;
  isExcluded: boolean;
  onToggleExclude: (name: string) => void;
  selectionMode?: boolean;
  selected?: boolean;
  sample: boolean;
  collectionButton?: ReactNode;
  onToggleSelect?: (name: string) => void;
}) {
  const { t, locale } = useLocale();
  const fmt = useFormat();
  const [expanded, setExpanded] = useState(false);
  const metrics = repo.advancedMetrics;
  const meta = repo.privateMetadata;
  const disk = meta?.diskBytes === null ? "—" : formatBytes(repo.size * 1024);
  const code = meta?.languages === null ? "—" : formatBytes(repo.totalBytes);
  const hasLanguages = repo.languagePercentages.length > 0;
  const activityDate = getRepoActivityDate(repo);

  const repoOwner = repo.ownerLogin || owner;
  const history = useCommitHistory(repoOwner, repo.name);
  const repoFullName = repo.fullName || repo.name;
  const contributionLabel = repo.isContributed
    ? t("repo.contributionShare")
    : t("repo.contributionShareTitle");

  const primary = repo.languagePercentages[0];
  const share = repo.userContribution;
  const score = metrics?.projectScore;
  const tr = locale === "tr";
  const excludeLabel = isExcluded ? t("repo.include") : t("repo.exclude");
  const fullName = repoOwner + "/" + repo.name;
  return (
    <article className={isExcluded ? "repo-row excluded" : "repo-row"}>
      <div className="repo-cols">
        <div className="row-name">
          {selectionMode ? (
            <input
              type="checkbox"
              disabled={repo.private}
              checked={selected}
              onChange={() => onToggleSelect?.(repoFullName)}
              aria-label={repoFullName}
            />
          ) : collectionButton ?? (!repo.private && <BookMarked size={16} />)}
          {repo.private && <Lock size={16} aria-label={t("repo.private")} />}
          <button
            className="truncate"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            title={repoFullName}
          >
            {repoFullName}
          </button>
        </div>
        <span className="row-lang">
          {primary ? (
            <>
              <i style={{ background: getLanguageColor(primary.name) }} />
              <span className="truncate">{primary.name}</span>
            </>
          ) : (
            meta?.primary ?? "—"
          )}
        </span>
        <span className="row-number">
          <GitCommitHorizontal size={14} />
          {metrics ? fmt.num(metrics.totalCommits) : "—"}
        </span>
        <span className="row-number">
          <Star size={14} />
          {fmt.num(repo.stargazers_count)}
        </span>
        <span className="row-size" title={repo.isContributed ? t("repo.contributionShare") : t("private.explain")}>
          {repo.isContributed && share
            ? "≈" + formatBytes(share.contributedBytes)
            : code}
          {!repo.isContributed && <small>{t("owner.disk")} {disk}</small>}
        </span>
        <span className="score">
          {score === undefined ? (
            "—"
          ) : (
            <>
              <span>
                <i
                  style={{
                    width: score + "%",
                    background: score >= 75 ? "var(--success)" : score >= 50 ? "#eba744" : "var(--line)",
                  }}
                />
              </span>
              {score}
            </>
          )}
        </span>
        <span className="row-date">{activityDate ? fmt.date(activityDate) : "—"}</span>
        <div className="row-actions" data-no-export>
          {!repo.isContributed && (
            <button
              onClick={() => onToggleExclude(repo.name)}
              title={excludeLabel}
              aria-label={excludeLabel}
              className="tool"
            >
              {isExcluded ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          )}
          <button
            className="tool"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            title={t("repo.details")}
            aria-label={t("repo.details") + " " + repoFullName}
          >
            <ChevronDown size={17} />
          </button>
        </div>
      </div>
      {expanded && (
        <div className="repo-expand">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="min-w-0 space-y-3">
              {repo.description && <p className="text-fg">{repo.description}</p>}
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span className="inline-flex gap-1 items-center">
                  <GitFork size={14} />
                  {fmt.num(repo.forks_count)} {t("metric.forks")}
                </span>
                <span>{t("private.code")} <b>{code}</b></span>
                <span>{t("private.disk")} <b>{disk}</b></span>
                {repo.fork && <span>{t("private.fork")}</span>}
                {repo.archived && <span>{t("private.archived")}</span>}
                {metrics && (
                  <span>
                    {fmt.num(metrics.commitsLastMonth)} commit · {t("metric.lastMonth")}
                  </span>
                )}
              </div>
              {meta && <>
                <dl className="repo-metadata">
                  {([
                    [t("private.open"), meta.openItems === null ? "—" : fmt.num(meta.openItems)],
                    [t("private.branch"), meta.branch],
                    [t("private.license"), meta.license],
                    [t("private.created"), meta.created && fmt.date(meta.created)],
                    [t("private.updated"), meta.updated && fmt.date(meta.updated)],
                    [t("private.lastPush"), meta.pushed && fmt.date(meta.pushed)],
                  ] as const).map(([label, value]) => (
                    <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>
                  ))}
                </dl>
                {meta.topics.length > 0 && <p>{meta.topics.map(topic => "#" + topic).join(" · ")}</p>}
              </>}
              {share && (
                <div>
                  <b>{contributionLabel}</b>
                  <p>
                    ≈ {formatBytes(share.contributedBytes)} / {formatBytes(repo.totalBytes)} (
                    {share.ratio.toLocaleString(fmt.tag, { style: "percent", maximumFractionDigits: 2 })}
                    ){share.commits ? " · " + fmt.num(share.commits) + " commit" : ""}
                    {share.contributedLines
                      ? " · ~" + fmt.num(share.contributedLines) + " " + t("repo.lines")
                      : ""}
                  </p>
                  <small>{t("repo.shareEstimate")}</small>
                </div>
              )}
            </div>
            <div className="min-w-0">
              {!hasLanguages ? (
                t(meta?.languages === null ? "private.missing" : "repo.noLangs")
              ) : (
                <>
                  <SegmentBar segments={repo.languagePercentages} height={10} />
                  <div className="mt-3 grid sm:grid-cols-2 gap-x-5 gap-y-2">
                    {repo.languagePercentages.map((l, i) => (
                      <span key={l.name} className="row-lang">
                        <i style={{ background: getLanguageColor(l.name, i) }} />
                        <span className="truncate" title={l.name}>
                          {l.name}
                        </span>
                        <small className="ml-auto whitespace-nowrap">{formatBytes(l.bytes)}</small>
                        <b>{l.value}%</b>
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
          {(!sample || repo.isContributed) && (
            <div className="flex gap-2 flex-wrap mt-5">
              {!repo.private && <><Link className="btn btn-primary btn-sm" href={`/repo/${fullName}`}>
                {t("repo.deepDive")}
                <ArrowUpRight size={14} />
              </Link>
              {history.trigger}
              <WatchButton type="repo" label={fullName} size="sm" /></>}
              <a className="btn btn-ghost btn-sm" href={repo.html_url} target="_blank" rel="noreferrer">
                GitHub <ArrowUpRight size={14} />
              </a>
            </div>
          )}
          {!repo.private && history.content}
          {sample && !repo.isContributed && (
            <p className="mt-3 text-faint">
              {tr
                ? "Commit geçmişi ve ayrıntılı analiz için gerçek bir GitHub reposu ara."
                : "Look up a GitHub repository for commit history and a detailed report."}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
