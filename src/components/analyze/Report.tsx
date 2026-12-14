"use client";

import { useMemo, useRef, useState } from "react";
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
import RepoGrid from "./RepoGrid";
import SecondaryPanels from "./SecondaryPanels";
import WeeklyDigest from "./WeeklyDigest";

export type View = "overview" | "activity" | "quality" | "insights" | "persona" | "tools" | "resume" | "weekly";

import { downloadPng } from "@/lib/export-png";

export default function Report({ analysis, sample, analyzedAt }: {
  analysis: UserAnalysis; sample: boolean; analyzedAt: number | null;
}) {
  const { t, locale } = useLocale();
  const tr = locale === "tr";
  const fmt = useFormat();
  const [view, setView] = useState<View>("overview");
  const [excluded, setExcluded] = useState(new Set<string>());
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { user, repos } = analysis;
  const workspace = (sample ? "sample" : analysis.analysisScope) + ":" + user.login.toLowerCase();
  const active = useMemo(() => repos.filter((r) => !excluded.has(r.name)), [repos, excluded]);
  const totals = useMemo(() => languageTotals(active), [active]);
  function toggle(name: string) {
    const next = new Set(excluded);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setExcluded(next);
  }
  async function save() {
    if (!ref.current) return;
    setExporting(true);
    setError(false);
    try {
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
      <div ref={ref} className="report-summary">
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
                title={t("stats.export")}
                aria-label={t("stats.export")}
              >
                <Download size={16} />
                <span>{exporting ? t("stats.exporting") : tr ? "Dışa aktar" : "Export"}</span>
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
        {error && (
          <p role="alert" className="text-danger">
            {t("error.generic")}
          </p>
        )}
        <div hidden={view !== "overview"}>
          <Overview repos={active} {...totals} sample={sample} />
        </div>
      </div>
      <div hidden={view !== "overview" && view !== "activity"}>
        <RepoGrid
          key={workspace}
          workspace={workspace}
          repos={repos}
          languages={analysis.overallLanguages}
          owner={user.login}
          excluded={excluded}
          onToggleExclude={toggle}
          onClearExclusions={() => setExcluded(new Set())}
          daily={view === "activity"}
          isSample={sample}
        />
      </div>
      {view === "weekly" && (
        <WeeklyDigest key={workspace} owner={user.login} repos={active} sample={sample}
          excluded={repos.length - active.length} analyzedAt={analyzedAt} />
      )}
      <SecondaryPanels view={view} analysis={analysis} included={active} sample={sample} />
    </div>
  );
}
