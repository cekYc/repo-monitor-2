"use client";

import { useState } from "react";
import { Bar } from "./ui/ReportParts";
import { Check, Minus, HeartPulse, ShieldCheck, ShieldAlert } from "lucide-react";
import type { RepoInfo } from "@/lib/github";
import { tokenHeaders } from "@/lib/token";
import { codeFromResponse, toErrorCode, type ErrorCode } from "@/lib/errors";
import ErrorNotice from "./ui/ErrorNotice";
import { useLocale } from "@/components/LocaleProvider";

interface RepoHealth {
  name: string;
  score: number;
  checks: {
    hasReadme: boolean;
    hasLicense: boolean;
    hasDescription: boolean;
    hasCI: boolean;
    recentUpdate: boolean;
    lowIssueRatio: boolean;
  };
}

interface HealthResult {
  username: string;
  overallScore: number;
  grade: "excellent" | "good" | "fair" | "poor";
  repos: RepoHealth[];
}

const checks = [
  "hasReadme",
  "hasLicense",
  "hasDescription",
  "hasCI",
  "recentUpdate",
  "lowIssueRatio",
] as const;

function previewHealth(repos: RepoInfo[]): HealthResult {
  const examples = [
    [100, "111111"],
    [80, "111011"],
    [60, "101011"],
    [100, "111111"],
    [70, "111001"],
    [50, "101001"],
  ] as const;
  const rows = repos.map(({ name }, i) => {
    const [score, bits] = examples[i];
    return {
      name,
      score,
      checks: Object.fromEntries(
        checks.map((key, index) => [key, bits[index] === "1"]),
      ) as RepoHealth["checks"],
    };
  });
  return {
    username: "octo-sample",
    overallScore: 77,
    grade: "good",
    repos: rows.sort((a, b) => b.score - a.score),
  };
}

export default function HealthScore({ username, preview }: { username: string; preview?: RepoInfo[] }) {
  const { t, locale } = useLocale();
  const tr = locale === "tr";
  const [data, setData] = useState<HealthResult | null>(() => (preview ? previewHealth(preview) : null));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [gaps, setGaps] = useState(false);
  async function load() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/health-score?username=" + encodeURIComponent(username), {
        headers: tokenHeaders(),
      });
      const payload = await response.json();
      if (!response.ok) setError(codeFromResponse(payload, response.status));
      else setData(payload);
    } catch (err) {
      setError(toErrorCode(err));
    } finally {
      setLoading(false);
    }
  }
  const labels = checks.map((key) => t(key === "lowIssueRatio" ? "health.lowIssues" : `health.${key}`));
  const [missing, setMissing] = useState<number | null>(null);
  const rows =
    data?.repos.filter((r) =>
      missing !== null ? !r.checks[checks[missing]] : !gaps || checks.some((k) => !r.checks[k]),
    ) ?? [];
  const title = tr ? "Repo sağlığı" : "Repository health";
  const info = tr
    ? "Herkese açık, fork olmayan repolarda altı bakım kontrolü."
    : "Six maintenance checks across public, non-fork repositories.";
  if (!data)
    return (
      <section className="card pad action-intro">
        <span className="mark">
          <HeartPulse size={26} />
        </span>
        <div>
          <h3 className="studio-title">{title}</h3>
          <p className="note mt-1">{info}</p>
          <div className="criteria">
            {labels.map((label) => (
              <span key={label}>
                <Check size={13} />
                {label}
              </span>
            ))}
          </div>
        </div>
        {error ? (
          <ErrorNotice code={error} onRetry={load} />
        ) : (
          <button className="btn btn-primary" onClick={load} disabled={loading}>
            {loading ? t("health.loading") : tr ? "Kontrolleri çalıştır" : "Run checks"}
          </button>
        )}
      </section>
    );
  if (!data.repos.length) return <p className="card pad">{t("health.noData")}</p>;
  const complete = data.repos.filter((r) => checks.every((key) => r.checks[key])).length;
  return (
    <>
      <div className="duo health-top">
        <section className="card pad grade-panel">
          <div
            className="gauge"
            style={{
              background: "conic-gradient(var(--line) " + data.overallScore + "%,var(--panel-strong) 0)",
            }}
          >
            <div>
              <b>{data.overallScore}</b>
              <span className="note">/ 100</span>
            </div>
          </div>
          <div>
            <h3 className="studio-title">
              {title} · {t(`health.${data.grade}`)}
            </h3>
            <p className="note mt-2">{info}</p>
            <div className="criteria">
              <span>
                <ShieldCheck size={15} />
                {complete} {tr ? "tam" : "complete"}
              </span>
              <span>
                <ShieldAlert size={15} />
                {data.repos.length - complete} {tr ? "eksikli repo" : "with gaps"}
              </span>
            </div>
          </div>
        </section>
        <section className="card pad flow-panel">
          <div className="panel-heading">
            <h3>{tr ? "Kontrol sonuçları" : "Checks passed"}</h3>
            <span className="note">{data.repos.length} repo</span>
          </div>
          <div className="ranking check-bars">
            {checks.map((k, i) => {
              const n = data.repos.filter((r) => r.checks[k]).length;
              return (
                <button
                  key={k}
                  disabled={n === data.repos.length}
                  aria-pressed={missing === i}
                  title={
                    n === data.repos.length
                      ? labels[i]
                      : tr
                        ? "Eksiği olan repoları göster"
                        : "Show repositories with gaps"
                  }
                  onClick={() => {
                    setGaps(false);
                    setMissing(missing === i ? null : i);
                  }}
                >
                  <span>{labels[i]}</span>
                  <Bar
                    value={n}
                    max={data.repos.length}
                    color={n === data.repos.length ? "var(--success)" : "var(--line)"}
                  />
                  <b>
                    {n} / {data.repos.length}
                  </b>
                </button>
              );
            })}
          </div>
        </section>
      </div>
      <section className="card pad">
        <div className="panel-heading flex-wrap mb-4">
          <h3>
            {tr ? "Bakım kontrolleri" : "Maintenance checks"}{" "}
            <span className="counter">{rows.length}</span>
          </h3>
          <div className="flex gap-2 items-center flex-wrap">
            {missing !== null && (
              <button className="btn btn-soft" onClick={() => setMissing(null)}>
                {labels[missing]} ×
              </button>
            )}
            <button
              className="btn btn-ghost"
              aria-pressed={gaps}
              onClick={() => {
                setGaps(!gaps);
                setMissing(null);
              }}
            >
              {tr ? "Yalnızca eksikler" : "Only gaps"}
            </button>
          </div>
        </div>
        <div className="overflow-auto">
          <table className="checks health-matrix">
            <thead>
              <tr>
                <th>Repo</th>
                {labels.map((l) => (
                  <th key={l}>{l}</th>
                ))}
                <th>{tr ? "Puan" : "Score"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <th>
                    {preview ? (
                      r.name
                    ) : (
                      <a href={"/repo/" + username + "/" + r.name} className="hover:text-accent-text">
                        {r.name}
                      </a>
                    )}
                  </th>
                  {checks.map((key, i) => (
                    <td key={key} data-label={labels[i]}>
                      {r.checks[key] ? (
                        <Check size={17} className="text-success" aria-label={tr ? "Var" : "Pass"} />
                      ) : (
                        <Minus size={17} className="text-danger" aria-label={tr ? "Eksik" : "Missing"} />
                      )}
                    </td>
                  ))}
                  <td>
                    <b>{r.score} / 100</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className="note py-4">{tr ? "Eksik yok" : "All checks passed"}</p>}
        <p className="note mt-3">{t("health.tip")}</p>
      </section>
    </>
  );
}
