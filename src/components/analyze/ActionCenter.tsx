"use client";

import { useState } from "react";
import {
  ArrowUpRight, CheckCheck, CircleDot, Clock3, FileText, Filter, GitBranch,
  Scale, Search, TextAlignStart, X,
} from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import { healthChecks, healthWeights, type HealthCheck, type healthActions } from "@/lib/health";

const destinations = {
  hasReadme: [FileText, "coral", ""],
  hasLicense: [Scale, "violet", ""],
  hasDescription: [TextAlignStart, "mint", ""],
  hasCI: [GitBranch, "mint", "/actions"],
  recentUpdate: [Clock3, "gold", "/commits"],
  lowIssueRatio: [CircleDot, "violet", "/issues"],
} as const;

const GROUP_LIMIT = 4;

interface Props {
  username: string;
  actions: ReturnType<typeof healthActions>;
  filter: HealthCheck | null;
  onFilter: (key: HealthCheck | null) => void;
  preview: boolean;
  partial: boolean;
}

export default function ActionCenter({ username, actions, filter, onFilter, preview, partial }: Props) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const matching = actions.filter(({ repo, key }) =>
    (!filter || filter === key) && repo.toLowerCase().includes(search),
  );
  const filtered = actions.length > 0 && !!(filter || search);
  // Keep the priority order, but explain the same fix only once per group.
  const groups = new Map<HealthCheck, string[]>();
  for (const { key, repo } of matching) {
    const group = groups.get(key);
    if (group) group.push(repo);
    else groups.set(key, [repo]);
  }

  return (
    <div className="action-center">
      {!!actions.length && (
        <div className="action-filters">
          <span className="note">{t("actions.priority")}</span>
          <label>
            <Filter size={14} aria-hidden />
            <select
              aria-label={t("actions.all")}
              value={filter ?? ""}
              onChange={(event) => {
                onFilter((event.target.value || null) as HealthCheck | null);
              }}
            >
              <option value="">{t("actions.all")}</option>
              {healthChecks.map((key) => {
                const count = actions.filter((task) => task.key === key).length;
                return (
                  <option value={key} disabled={!count} key={key}>
                    {t(`actions.${key}`)} ({count})
                  </option>
                );
              })}
            </select>
          </label>
          <label>
            <Search size={15} aria-hidden />
            <input
              type="search" aria-label={t("actions.search")} placeholder={t("actions.search")}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
            />
          </label>
        </div>
      )}
      {filtered && (
        <div className="action-reset">
          <button className="btn btn-soft btn-sm" onClick={() => {
            onFilter(null);
            setQuery("");
          }}>
            <X size={14} />{t("actions.reset")}
          </button>
          <span role="status">{matching.length} / {actions.length}</span>
        </div>
      )}
      {matching.length ? (
        <ol aria-label={t("actions.title")}>
          {Array.from(groups, ([key, repos]) => (
            <ActionGroup
              key={key + ":" + search}
              check={key} username={username} repos={repos} preview={preview}
            />
          ))}
        </ol>
      ) : (
        <p className="actions-empty" role="status">
          {filtered ? <Search size={18} /> : <CheckCheck size={19} />}
          {t(filtered ? "actions.noMatch" : partial ? "actions.noConfirmed" : "actions.none")}
        </p>
      )}
    </div>
  );
}

function ActionGroup({ check, username, repos, preview }: {
  check: HealthCheck;
  username: string;
  repos: string[];
  preview: boolean;
}) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const [Icon, tone, path] = destinations[check];
  const label = t(`actions.${check}`);
  const single = repos.length === 1;
  const link = (repo: string) => ({
    href: "https://github.com/" + encodeURIComponent(username) + "/" + encodeURIComponent(repo) + path,
    target: "_blank",
    rel: "noopener noreferrer",
    "aria-label": t("action.openOnGithub") + " · " + repo + " · " + label,
    title: t("action.openOnGithub"),
  });

  return (
    <li>
      <span className={"mark " + tone}><Icon size={18} aria-hidden /></span>
      <div className="action-copy">
        <div>
          <strong>{label}</strong>
          {single ? <span className="action-repo">{repos[0]}</span> : (
            <span className="counter">{repos.length}</span>
          )}
        </div>
        <p>{t(`actions.${check}.why`)}</p>
        {!single && (
          <div className="action-projects">
            {(expanded ? repos : repos.slice(0, GROUP_LIMIT)).map((repo) => preview ? (
              <span className="action-repo" key={repo}>{repo}</span>
            ) : (
              <a className="action-repo" key={repo} {...link(repo)}>
                {repo}<ArrowUpRight size={13} aria-hidden />
              </a>
            ))}
            {repos.length > GROUP_LIMIT && (
              <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? t("actions.less") : t("actions.more") + " (" + (repos.length - GROUP_LIMIT) + ")"}
              </button>
            )}
          </div>
        )}
      </div>
      <span className="action-points">
        {t(single ? "actions.points" : "actions.each").replace("{points}", String(healthWeights[check]))}
      </span>
      {single && !preview && (
        <a className="tool" {...link(repos[0])}><ArrowUpRight size={17} /></a>
      )}
    </li>
  );
}
