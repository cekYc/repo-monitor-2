"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight, Check, CircleDot, GitBranch, GitCommitHorizontal,
  GitPullRequest, LoaderCircle, Lock, Play, RefreshCw, Search,
} from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "@/components/useFormat";
import { Switch } from "@/components/ui/ReportParts";
import type { RepoInfo } from "@/lib/github";
import { incomplete, lastCommit, nextStep, recentProjects, type ResumeScan } from "@/lib/resume";
import { tokenHeaders } from "@/lib/token";
import type { TranslationKey } from "@/lib/i18n";

const BATCH = 5;
const PAGE = 10;
type Filter = "all" | "work";

function examples(repos: RepoInfo[], t: (key: TranslationKey) => string) {
  const entries = new Map<string, ResumeScan>();
  for (const repo of repos) {
    const demo: ResumeScan = {
      checkedAt: 0, defaultBranch: "main", limited: false, moreBranches: false,
      moreWork: false, pulls: [], issues: [], branches: [],
    };
    if (repo.name === "rust-diffs") {
      demo.pulls = [{ number: 38, title: t("resume.demoPull") }];
      demo.issues = [{ number: 29, title: t("resume.demoIssue") }];
      demo.branches = ["perf/parser", "docs"];
    } else if (repo.name === "atlas-ui") {
      demo.issues = [{ number: 104, title: t("resume.demoFocus") }];
    } else if (repo.name === "pulse-collector") {
      demo.branches = ["fix/retry-window"];
    }
    entries.set(repo.name, demo);
  }
  return entries;
}

export default function ResumeProjects({ owner, repos, sample }: {
  owner: string; repos: RepoInfo[]; sample: boolean;
}) {
  const { t } = useLocale();
  const projects = useMemo(() => recentProjects(repos), [repos]);
  const [results, setResults] = useState(new Map<string, ResumeScan>());
  const scans = useMemo(() => sample ? examples(projects, t) : results, [projects, sample, t, results]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(PAGE);
  const [current, setCurrent] = useState("");
  const [notice, setNotice] = useState<TranslationKey | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const matching = projects.filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()));
  const work = matching.filter((r) => {
    const scan = scans.get(r.name);
    return scan && nextStep(scan);
  });
  const rows = filter === "work" ? work : matching;
  const pending = matching.filter((r) => !scans.has(r.name)).slice(0, BATCH);
  const batch = pending.length ? pending : matching.slice(0, BATCH);

  async function run(targets: RepoInfo[]) {
    if (controller.current || sample) return;
    const end = matching.indexOf(targets[targets.length - 1]) + 1;
    setShown((n) => Math.max(n, end));
    const request = new AbortController();
    controller.current = request;
    setNotice(null);
    try {
      for (const repo of targets) {
        if (request.signal.aborted) break;
        setCurrent(repo.name);
        const res = await fetch("/api/resume", {
          method: "POST",
          headers: { ...tokenHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ owner, repo: repo.name, defaultBranch: repo.defaultBranch }),
          signal: request.signal,
        });
        if (res.status === 401 || res.status === 429) {
          setNotice(res.status === 401 ? "error.bad_credentials.title" : "resume.quota");
          break;
        }
        if (!res.ok) {
          setNotice("resume.failed");
          break;
        }
        const scan: ResumeScan = await res.json();
        if (request.signal.aborted) break;
        setResults((before) => new Map(before).set(repo.name, scan));
        if (scan.limited) {
          setNotice("resume.quota");
          break;
        }
      }
    } catch {
      if (!request.signal.aborted) setNotice("resume.failed");
    } finally {
      controller.current = null;
      setCurrent("");
    }
  }

  return (
    <section className="resume card">
      <header className="resume-header">
        <div>
          <h2>{t("resume.title")}</h2>
          <p>{t("resume.intro")}</p>
        </div>
        {!sample && !!projects.length && (
          current ? (
            <button className="btn btn-ghost" onClick={() => controller.current?.abort()}>{t("resume.stop")}</button>
          ) : (
            <button className="btn btn-primary" disabled={!batch.length} onClick={() => void run(batch)}>
              {pending.length ? <Play size={15} /> : <RefreshCw size={15} />}
              {pending.length ? t(batch.length === 1 ? "resume.one" : "resume.check").replace("{n}", String(batch.length))
                : t("resume.recheck") + " · " + batch.length}
            </button>
          )
        )}
      </header>
      <div className="resume-controls">
        <Switch<Filter> label={t("resume.show")} value={filter}
          options={[["all", t("resume.all") + " · " + matching.length], ["work", t("resume.work") + " · " + work.length]]}
          onChange={(value) => { setFilter(value); setShown(PAGE); }} />
        <label className="repo-search">
          <Search size={15} />
          <input type="search" value={query} aria-label={t("resume.search")} placeholder={t("resume.search")}
            onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} />
        </label>
      </div>
      <div className="resume-status note" role="status">
        {current ? (
          <><LoaderCircle size={15} className="animate-spin" />{t("resume.checking")} · {current}</>
        ) : (
          <>{t("resume.checked")} {matching.filter((r) => scans.has(r.name)).length}/{matching.length}
            <span>{sample ? t("resume.preview") : t("resume.cache")}</span></>
        )}
      </div>
      {notice && <p className="resume-warning" role="alert">{t(notice)}</p>}
      <div className="resume-list">
        {rows.slice(0, shown).map((repo) => (
          <Project key={repo.name} repo={repo} owner={owner} scan={scans.get(repo.name)}
            sample={sample} busy={!!current} checking={current === repo.name} check={() => void run([repo])} />
        ))}
        {!rows.length && <p className="p-6 text-center text-muted">{t(
          !projects.length ? "resume.empty" : !matching.length ? "repos.noMatch" : "resume.noWork"
        )}</p>}
      </div>
      {rows.length > shown && (
        <button className="btn btn-ghost m-4" onClick={() => setShown(shown + PAGE)}>{t("resume.more")}</button>
      )}
      <details className="resume-rules">
        <summary>{t("resume.rules")}</summary>
        <p>{t("resume.order")}</p>
        <p>{t("resume.coverage")}</p>
      </details>
    </section>
  );
}

function Project({ repo, owner, scan, sample, busy, checking, check }: {
  repo: RepoInfo; owner: string; scan?: ResumeScan; sample: boolean;
  busy: boolean; checking: boolean; check: () => void;
}) {
  const { t } = useLocale();
  const fmt = useFormat();
  const step = scan && nextStep(scan);
  const date = lastCommit(repo);
  const base = "https://github.com/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo.name);
  function destination(path: string, body: ReactNode) {
    return sample ? <span>{body}</span> : <a href={base + path} target="_blank" rel="noreferrer">{body}</a>;
  }
  const Icon = step?.kind === "pull" ? GitPullRequest : step?.kind === "issue" ? CircleDot
    : step ? GitBranch : scan && !incomplete(scan) ? Check : GitCommitHorizontal;
  const refresh = scan ? t("resume.recheck") : t("resume.single");
  function count(items: unknown[] | null, truncated: boolean) {
    if (!items || (truncated && !items.length)) return "—";
    return (truncated ? "≥" : "") + fmt.num(items.length);
  }
  return (
    <article className="resume-row" data-kind={step?.kind}>
      <div className="resume-project">
        <span className="resume-symbol"><Icon size={19} /></span>
        <div>
          <h3>{repo.private && <Lock size={13} aria-label={t("repo.private")} />}{repo.name}</h3>
          <p>{t("resume.commit")} · {date ? fmt.date(date) : t("resume.unknown")}</p>
        </div>
      </div>
      <div className="resume-next">
        {step ? (
          <>
            {destination(step.path, <><strong>{t(`resume.${step.kind}`)}</strong>{!sample && <ArrowUpRight size={15} />}</>)}
            <p>{step.label}</p>
          </>
        ) : (
          <p>{t(!scan ? "resume.unchecked" : incomplete(scan)
            ? "resume.unverified" : "resume.clear")}</p>
        )}
        {scan && (
          <div className="resume-evidence">
            {destination("/pulls", <><GitPullRequest size={13} />{t("resume.pulls")} {count(scan.pulls, scan.moreWork)}</>)}
            {destination("/issues", <><CircleDot size={13} />{t("resume.issues")} {count(scan.issues, scan.moreWork)}</>)}
            {destination("/branches", <><GitBranch size={13} />{t("resume.branches")} {count(scan.branches, scan.moreBranches)}</>)}
            {incomplete(scan) && <span className="text-warning">{t("resume.partial")}</span>}
          </div>
        )}
      </div>
      {!sample && (
        <div className="resume-refresh">
          {scan && <time dateTime={new Date(scan.checkedAt).toISOString()} title={fmt.date(scan.checkedAt)}>
            {new Date(scan.checkedAt).toLocaleTimeString(fmt.tag, { hour: "2-digit", minute: "2-digit" })}
          </time>}
          <button className={scan ? "tool" : "btn btn-ghost btn-sm"} disabled={busy}
            title={refresh} aria-label={refresh + " · " + repo.name} onClick={check}>
            {checking ? <LoaderCircle size={15} className="animate-spin" /> : scan ? <RefreshCw size={15} /> : refresh}
          </button>
        </div>
      )}
    </article>
  );
}
