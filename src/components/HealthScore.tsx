"use client";

import { useState } from "react";
import { Check, Minus, HeartPulse } from "lucide-react";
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
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center gap-4">
        {data ? (
          <strong className="health-grade">
            {data.overallScore}
            <small>/100</small>
          </strong>
        ) : (
          <HeartPulse className="text-accent" size={36} />
        )}
        <div className="flex-1 min-w-48">
          <h3 className="t-title">
            {tr ? "Repo sağlığı" : "Repository health"}
            {data && " · " + t(`health.${data.grade}`)}
          </h3>
          <p className="t-small text-muted mt-1">
            {tr
              ? "Herkese açık, fork olmayan repolarda altı bakım kontrolü."
              : "Six maintenance checks across public, non-fork repositories."}
          </p>
        </div>
        {data ? (
          <button className="btn btn-ghost" onClick={() => setGaps(!gaps)} aria-pressed={gaps}>
            {tr ? "Yalnızca eksikler" : "Only gaps"}
          </button>
        ) : (
          !error && (
            <button className="btn btn-primary" onClick={load} disabled={loading}>
              {loading ? t("health.loading") : tr ? "Kontrolleri çalıştır" : "Run checks"}
            </button>
          )
        )}
      </div>
      {error && <ErrorNotice code={error} onRetry={load} />}
      {data && (
        <div className="mt-5 overflow-auto">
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
              {data.repos
                .filter((r) => !gaps || r.score < 100)
                .map((r) => (
                  <tr key={r.name}>
                    <th>{r.name}</th>
                    {checks.map((key, i) => (
                      <td key={key} data-label={labels[i]}>
                        {r.checks[key] ? (
                          <Check size={17} className="text-success" aria-label={tr ? "Var" : "Pass"} />
                        ) : (
                          <Minus
                            size={17}
                            className="text-danger"
                            aria-label={tr ? "Eksik" : "Missing"}
                          />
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
          {data.repos.length === 0 ? (
            <p>{t("health.noData")}</p>
          ) : (
            gaps &&
            data.repos.every((r) => r.score === 100) && <p>{tr ? "Eksik yok" : "All checks passed"}</p>
          )}
          <p className="t-small text-muted mt-4">{t("health.tip")}</p>
        </div>
      )}
    </section>
  );
}
