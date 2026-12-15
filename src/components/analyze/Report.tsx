"use client";

import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  Activity,
  ArrowUpRight,
  CalendarRange,
  ChartColumn,
  Download,
  FlaskConical,
  HeartPulse,
  History,
  PanelsTopLeft,
  LayoutGrid,
  LockKeyhole,
  RefreshCw,
  UserRound,
  Wrench,
} from "lucide-react";
import { useLocale } from "../LocaleProvider";
import useFormat from "../useFormat";
import WatchButton from "../WatchButton";
import Avatar from "../ui/Avatar";
import type { UserAnalysis } from "@/lib/github";
import { showcasePath } from "@/lib/showcase";
import Overview, { languageTotals } from "./Overview";
import RepoGrid, { type VisibilityFilter } from "./RepoGrid";
import { useOwnerRepos } from "./useOwnerRepos";
import SecondaryPanels from "./SecondaryPanels";
import WeeklyDigest from "./WeeklyDigest";

export type View = "overview" | "activity" | "quality" | "insights" | "persona" | "tools" | "resume" | "weekly";

import { downloadPng } from "@/lib/export-png";

export default function Report({ analysis, sample, analyzedAt, owner }: {
  analysis: UserAnalysis; sample: boolean; analyzedAt: number | null;
  owner?: string;
}) {
  const { t, locale } = useLocale();
  const tr = locale === "tr";
  const fmt = useFormat();
  const [view, setView] = useState<View>("overview");
  const [excluded, setExcluded] = useState(new Set<string>());
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { user } = analysis;
  const access = useOwnerRepos(owner);
  const [scope, setScope] = useState<VisibilityFilter>("all");
  const privateRepos = access.repos;
  const visibility = privateRepos.length ? scope : "all";
  const publicRepos = useMemo(() => {
    // A repository may have changed visibility since the public stream began.
    if (!privateRepos.length) return analysis.repos;
    const ids = new Set(privateRepos.map(r => r.id));
    const names = new Set(privateRepos.map(r => r.name.toLowerCase()));
    return analysis.repos.filter(r => !ids.has(r.id) && !names.has(r.name.toLowerCase()));
  }, [analysis, privateRepos]);
  const all = useMemo(() => publicRepos.concat(privateRepos), [publicRepos, privateRepos]);
  const repos = visibility === "private" ? privateRepos : visibility === "public" ? publicRepos : all;
  const publicActive = useMemo(() => publicRepos.filter(r => !excluded.has(r.name)), [publicRepos, excluded]);
  const publicOnly = useMemo(() => {
    if (analysis.repos === publicRepos) return analysis;
    const { languages, totalBytes } = languageTotals(publicRepos);
    return { ...analysis, repos: publicRepos, overallLanguages: languages, totalBytes, totalRepos: publicRepos.length };
  }, [analysis, publicRepos]);
  const workspace = (sample ? "sample" : analysis.analysisScope) + ":" + user.login.toLowerCase();
  const active = useMemo(() => repos.filter((r) => !excluded.has(r.name)), [repos, excluded]);
  const totals = useMemo(() => languageTotals(active), [active]);
  const languages = useMemo(() => languageTotals(repos).languages, [repos]);
  const publicExport = Boolean(owner);
  function toggle(name: string) {
    const next = new Set(excluded);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setExcluded(next);
  }
  async function save() {
    // The owner's PNG has its own public-only tree. Never clone the mixed view.
    flushSync(() => setExporting(true));
    setError(false);
    try {
      if (!ref.current) return;
      await downloadPng(ref.current, user.login + "-repo-monitor");
    } catch {
      setError(true);
    } finally {
      setExporting(false);
    }
  }

  const tabs = [
    ["overview", LayoutGrid, tr ? "Genel bakış" : "Overview"],
    ["activity", Activity, t("panels.activity")],
    ["quality", HeartPulse, tr ? "Sağlık" : "Health"],
    ["insights", ChartColumn, t("panels.insights")],
    ["persona", UserRound, t("panels.persona")],
    ["tools", Wrench, t("panels.tools")],
    ["weekly", CalendarRange, t("weekly.title")],
    ["resume", History, t("resume.title")],
  ] as const;

  return (
    <div className={sample ? "report preview" : "report live"}>
      <div ref={publicExport ? undefined : ref} className="report-summary">
        <header className="profile">
          <div className="person">
            <Avatar src={user.avatar_url} label={user.login} size={52} />
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                {sample ? (
                  <h2 className="truncate">{user.name}</h2>
                ) : (
                  <h1 className="t-title">{user.name || user.login}</h1>
                )}
                {sample ? (
                  <span className="demo">
                    <FlaskConical size={13} />
                    {tr ? "Örnek veri" : "Sample data"}
                  </span>
                ) : (
                  <a
                    href={user.html_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-muted"
                    aria-label={t("action.openOnGithub")}
                  >
                    <ArrowUpRight size={18} />
                  </a>
                )}
              </div>
              <div className="byline">
                <span className="truncate">@{user.login}</span>
                <span>
                  <b>{fmt.num(user.followers)}</b> {tr ? "takipçi" : "followers"}
                </span>
                <span>
                  <b>{fmt.num(user.following)}</b> {tr ? "takip" : "following"}
                </span>
              </div>
              {user.bio && <p className="text-muted t-small mt-1">{user.bio}</p>}
            </div>
          </div>
          <div className="profile-actions" data-no-export>
            {!sample && <WatchButton type="user" label={user.login} avatarUrl={user.avatar_url} />}
            {view === "overview" && (
              <a href={sample ? "/p" : showcasePath(user.login)} className="btn btn-soft"
                aria-label={t("showcase.open")} title={t("showcase.open")}>
                <PanelsTopLeft size={16} /><span>{t("showcase.short")}</span>
              </a>
            )}
            {view === "overview" && (
              <button
                disabled={exporting}
                onClick={save}
                className="btn btn-ghost"
                title={t(publicExport ? "owner.export" : "stats.export")}
                aria-label={t(publicExport ? "owner.export" : "stats.export")}
              >
                <Download size={16} />
                <span>{exporting ? t("stats.exporting") : publicExport ? t("owner.export") : tr ? "Dışa aktar" : "Export"}</span>
              </button>
            )}
          </div>
        </header>
        <div className="view-tabs" data-no-export>
          {tabs.map(([id, Icon, title]) =>
            sample && (id === "persona" || id === "tools") ? null : (
              <button key={id} className={id === "resume" || id === "weekly" ? id + "-tab" : undefined}
                aria-pressed={view === id} onClick={() => setView(id)}>
                <Icon size={16} />
                {title}
              </button>
            ),
          )}
        </div>
        {owner && view === "overview" && (
          <div className="owner-strip" data-no-export>
            {privateRepos.length > 0 && (
              <div className="owner-switch" role="group" aria-label={t("repos.visibility.label")}>
                {(["all", "public", "private"] as const).map(value => (
                  <button key={value} aria-pressed={visibility === value} onClick={() => setScope(value)}>
                    {t(`repos.visibility.${value}`)}
                    <b>{fmt.num(value === "all" ? all.length : value === "public" ? publicRepos.length : privateRepos.length)}</b>
                  </button>
                ))}
              </div>
            )}
            <div className="owner-status" role="status">
              <LockKeyhole size={14} />
              <span>{t(access.message ?? (privateRepos.length ? "owner.coverage" : "private.zero"))} {access.progress}</span>
              {access.message !== "owner.loading" && (
                <>
                  <a href="/private">{t("private.manage")}</a>
                  <button className="tool" onClick={access.retry} title={t("private.recheck")} aria-label={t("private.recheck")}>
                    <RefreshCw size={14} />
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        {privateRepos.length > 0 && view !== "overview" && (
          <p className="note mb-3" data-no-export>{t(view === "insights" ? "owner.coverage" : "owner.publicTab")}</p>
        )}
        {error && (
          <p role="alert" className="text-danger">
            {t("error.generic")}
          </p>
        )}
        <div hidden={view !== "overview"}>
          <Overview repos={active} {...totals} sample={sample} />
        </div>
      </div>
      {publicExport && exporting && (
        <div className="export-list" ref={ref} aria-hidden inert>
          <h2>@{user.login} · {t("repos.visibility.public")}</h2>
          <Overview repos={publicActive} {...languageTotals(publicActive)} sample={false} />
        </div>
      )}
      <div hidden={view !== "overview" && view !== "activity"}>
        <RepoGrid
          key={workspace + ":" + visibility + ":" + Boolean(privateRepos.length)}
          workspace={workspace}
          repos={repos}
          languages={languages}
          ownerView={Boolean(owner)}
          activityRepos={publicRepos}
          owner={user.login}
          excluded={excluded}
          onToggleExclude={toggle}
          onClearExclusions={() => setExcluded(new Set())}
          daily={view === "activity"}
          isSample={sample}
        />
      </div>
      {view === "weekly" && (
        <WeeklyDigest key={workspace} owner={user.login} repos={publicActive} sample={sample}
          excluded={publicRepos.length - publicActive.length} analyzedAt={analyzedAt} />
      )}
      <SecondaryPanels view={view} analysis={publicOnly} insightRepos={all}
        included={all.filter(r => !excluded.has(r.name))} sample={sample} />
    </div>
  );
}
