"use client";

import { useMemo, useState } from "react";
import { Check, CircleHelp, Minus, HeartPulse, ShieldCheck, ShieldAlert, RefreshCw } from "lucide-react";
import { Bar, Switch } from "./ui/ReportParts";
import ActionCenter from "./analyze/ActionCenter";
import type { RepoInfo } from "@/lib/github";
import {
  healthActions, healthChecks as checks, healthReport, scoreRepo,
  type CheckResults, type HealthCheck, type HealthResult,
} from "@/lib/health";
import { tokenHeaders } from "@/lib/token";
import { codeFromResponse, toErrorCode, type ErrorCode } from "@/lib/errors";
import ErrorNotice from "./ui/ErrorNotice";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "./useFormat";

function previewHealth(repos: RepoInfo[]): HealthResult {
  const examples = ["111111", "111011", "101011", "111111", "111001", "101001"];
  return healthReport("octo-sample", repos.map(({ name }, i) => {
    const bits = examples[i % examples.length];
    const results = Object.fromEntries(checks.map((key, index) => [key, bits[index] === "1"]));
    return scoreRepo(name, results as CheckResults);
  }));
}

export default function HealthScore({ username, preview }: { username: string; preview?: RepoInfo[] }) {
  const { t } = useLocale();
  const fmt = useFormat();
  const [data, setData] = useState<HealthResult | null>(() => preview ? previewHealth(preview) : null);
  const [loading, setLoading] = useState(false);
  const [cached, setCached] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [gaps, setGaps] = useState(false);
  const [missing, setMissing] = useState<HealthCheck | null>(null);
  const [view, setView] = useState<"actions" | "checks">("actions");
  const actions = useMemo(() => data ? healthActions(data.repos) : [], [data]);
  const labels = checks.map((key) => t(key === "lowIssueRatio" ? "health.lowIssues" : `health.${key}`));

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ username });
      if (data) params.set("refresh", "1");
      const response = await fetch("/api/health-score?" + params, { headers: tokenHeaders() });
      const payload = await response.json();
      if (!response.ok) {
        setError(codeFromResponse(payload, response.status));
        return;
      }
      const result: HealthResult = payload;
      setCached(["HIT", "STALE"].includes(response.headers.get("X-Cache") ?? ""));
      setData(result);
      if (missing && !result.repos.some((r) => r.checks[missing] === false)) setMissing(null);
    } catch (err) {
      setError(toErrorCode(err));
    } finally {
      setLoading(false);
    }
  }

  function filterBy(check: HealthCheck | null) {
    setMissing(check);
    setGaps(false);
  }

  if (!data) return (
    <section className="card pad action-intro">
      <span className="mark"><HeartPulse size={26} /></span>
      <div>
        <h3 className="studio-title">{t("health.heading")} · {t("actions.title")}</h3>
        <p className="note mt-1">{t("health.intro")}</p>
        <div className="criteria">
          {labels.map((label) => <span key={label}><Check size={13} />{label}</span>)}
        </div>
      </div>
      {error ? <ErrorNotice code={error} onRetry={load} /> : (
        <button className="btn btn-primary" onClick={load} disabled={loading}>
          {t(loading ? "health.loading" : "health.run")}
        </button>
      )}
    </section>
  );
  if (!data.repos.length) return <p className="card pad">{t("health.noData")}</p>;

  const complete = data.repos.filter((r) => checks.every((key) => r.checks[key] === true)).length;
  const withGaps = data.repos.filter((r) => checks.some((key) => r.checks[key] === false)).length;
  const unknown = data.repos.reduce((count, r) => count + checks.filter((key) => r.checks[key] == null).length, 0);
  const rows = data.repos.filter((r) =>
    missing ? r.checks[missing] === false : !gaps || checks.some((key) => r.checks[key] === false),
  );
  const partial = unknown > 0;
  return (
    <>
      <div className="duo health-top">
        <section className="card pad grade-panel">
          <div className="gauge" style={{
            background: "conic-gradient(var(--line) " + data.overallScore + "%,var(--panel-strong) 0)",
          }}>
            <div>
              <b>{partial && "≥"}{data.overallScore}</b>
              <span className="note">/ 100</span>
            </div>
          </div>
          <div>
            <h3 className="studio-title">
              {t("health.heading")} · {t(partial ? "health.partial" : `health.${data.grade}`)}
            </h3>
            <p className="note mt-2">{t("health.scope")}</p>
            <div className="criteria">
              <span><ShieldCheck size={15} />{complete} {t("health.complete")}</span>
              <span><ShieldAlert size={15} />{withGaps} {t("health.gaps")}</span>
            </div>
          </div>
        </section>
        <section className="card pad flow-panel">
          <div className="panel-heading">
            <h3>{t("health.passed")}</h3>
            <span className="note">{data.repos.length} {t("metric.repoCount")}</span>
          </div>
          <div className="ranking check-bars">
            {checks.map((k, i) => {
              const passed = data.repos.filter((r) => r.checks[k] === true).length;
              const failed = data.repos.filter((r) => r.checks[k] === false).length;
              const verified = passed + failed;
              return (
                <button key={k} disabled={!failed} aria-pressed={missing === k}
                  title={failed ? t("health.filter") : labels[i]}
                  onClick={() => filterBy(missing === k ? null : k)}>
                  <span>{labels[i]}</span>
                  <Bar value={passed} max={verified} color={failed ? "var(--line)" : "var(--success)"} />
                  <b>{verified ? passed + " / " + verified : "—"}</b>
                </button>
              );
            })}
          </div>
        </section>
      </div>
      {error && <ErrorNotice code={error} inline onRetry={load} />}
      {partial && (
        <p className="health-warning" role="status">
          <CircleHelp size={17} />
          <span>
            {data.limited && <strong>{t("error.rate_limit.title")} · </strong>}
            {t("health.incomplete").replace("{count}", fmt.num(unknown))}
          </span>
        </p>
      )}
      <section className="card pad health-work" aria-busy={loading}>
        <div className="health-tools">
          <Switch<"actions" | "checks"> label={t("health.heading")} value={view} onChange={setView}
            options={[
              ["actions", t("actions.title") + " · " + fmt.num(actions.length)],
              ["checks", t("health.matrix")],
            ]}
          />
          {!preview && (
            <div className="health-recheck">
              {data.checkedAt && (
                <span className="note" role="status">
                  {t(cached ? "health.cached" : "health.checkedAt")} · {new Date(data.checkedAt).toLocaleString(fmt.tag, {
                    dateStyle: "short", timeStyle: "short",
                  })}
                </span>
              )}
              <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading} title={t("health.cachedFor")}>
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                {t("health.recheck")}
              </button>
            </div>
          )}
        </div>
        <div hidden={view !== "actions"}>
          <ActionCenter username={username} preview={!!preview} actions={actions} partial={partial}
            filter={missing} onFilter={filterBy} />
        </div>
        {view === "checks" && (
          <>
            <div className="panel-heading flex-wrap mb-4">
              <h3>{t("health.matrix")} <span className="counter">{rows.length}</span></h3>
              <div className="flex gap-2 items-center flex-wrap">
                {missing && (
                  <button className="btn btn-soft" onClick={() => filterBy(null)}>
                    {labels[checks.indexOf(missing)]} ×
                  </button>
                )}
                <button className="btn btn-ghost" aria-pressed={gaps}
                  onClick={() => { setGaps(!gaps); setMissing(null); }}>
                  {t("health.onlyGaps")}
                </button>
              </div>
            </div>
            <div className="overflow-auto">
              <table className="checks health-matrix">
                <thead>
                  <tr>
                    <th>{t("metric.repoCount")}</th>
                    {labels.map((label) => <th key={label}>{label}</th>)}
                    <th>{t("health.score")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.name}>
                      <th>
                        {preview ? r.name : (
                          <a href={"/repo/" + username + "/" + r.name} className="hover:text-accent-text">
                            {r.name}
                          </a>
                        )}
                      </th>
                      {checks.map((key, i) => (
                        <td key={key} data-label={labels[i]}>
                          {r.checks[key] == null ? (
                            <CircleHelp size={17} className="text-warning" aria-label={t("health.unknown")} />
                          ) : r.checks[key] ? (
                            <Check size={17} className="text-success" aria-label={t("health.pass")} />
                          ) : (
                            <Minus size={17} className="text-danger" aria-label={t("health.missing")} />
                          )}
                        </td>
                      ))}
                      <td><b>{checks.some((k) => r.checks[k] == null) && "≥"}{r.score} / 100</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && <p className="note py-4">{t(partial ? "actions.noConfirmed" : "actions.none")}</p>}
            <p className="note mt-3">{t("health.tip")}</p>
          </>
        )}
      </section>
    </>
  );
}
