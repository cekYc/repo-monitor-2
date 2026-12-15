"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AnalyzeSkeleton from "@/components/analyze/AnalyzeSkeleton";
import Report from "./Report";
import ErrorNotice from "@/components/ui/ErrorNotice";
import { useLocale } from "@/components/LocaleProvider";
import { useSession } from "@/components/SessionProvider";
import {
  clearAnalysis,
  getCustomExtensionsRaw,
  readAny,
  readFresh,
  writeAnalysis,
} from "@/lib/analysis-cache";
import { codeFromResponse, isErrorCode, toErrorCode, type ErrorCode } from "@/lib/errors";
import { addRecentSearch, getLastUser } from "@/lib/recent";
import { buildSampleAnalysis } from "@/lib/sample-analysis";
import { RefreshCw } from "lucide-react";
import type { UserAnalysis } from "@/lib/github";

type Source = "live" | "cache" | "sample";

interface Progress {
  current: number;
  total: number;
  repoName: string;
}

/** The Analyze screen — the app's main surface.
 *
 *  Opening rules, in order:
 *    1. `?user=` present  → analyze it
 *    2. signed in         → analyze the visitor's own profile
 *    3. seen someone before → reopen that profile
 *    4. nothing at all    → render the full layout filled with sample data
 *
 *  A rate-limited request falls back to the last cached result plus a banner
 *  carrying the sign-in / quota action. No path ends in an empty screen. */
export default function AnalyzeScreen() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = useSession();

  const userParam = searchParams.get("user")?.trim() ?? "";

  const [analysis, setAnalysis] = useState<UserAnalysis | null>(null);
  const [source, setSource] = useState<Source>("sample");
  const [analyzedAt, setAnalyzedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const ranFor = useRef<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const sample = useMemo(() => buildSampleAnalysis(), []);

  const run = useCallback(
    async (username: string, force = false) => {
      ranFor.current = username.toLowerCase();
      setLoading(true);
      setErrorCode(null);
      setProgress(null);
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;

      const isOwnProfile = session.user?.login.toLowerCase() === username.toLowerCase();

      if (force) clearAnalysis(username);

      // Owner analyses can include private repos, so their results are never
      // served from the shared browser cache.
      if (!force && !isOwnProfile) {
        const hit = readFresh(username);
        if (hit) {
          setAnalysis(hit.data);
          setSource("cache");
          setAnalyzedAt(hit.timestamp);
          setLoading(false);
          addRecentSearch(username, hit.data.user.avatar_url);
          return;
        }
      }

      try {
        const params = new URLSearchParams({ username });
        const extensions = getCustomExtensionsRaw();
        if (extensions) params.set("extensions", extensions);

        const res = await fetch(`/api/analyze-stream?${params}`, {
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const payload = await res.json().catch(() => null);
          throw Object.assign(new Error("analyze"), {
            appCode: codeFromResponse(payload, res.status),
          });
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        let received = false;
        for (;;) {
          const { done, value } = await reader.read();
          if (controller.signal.aborted) return;
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";

          for (const chunk of chunks) {
            const trimmed = chunk.trim();
            if (!trimmed) continue;
            let event = "";
            let raw = "";
            for (const line of trimmed.split("\n")) {
              if (line.startsWith("event: ")) event = line.slice(7).trim();
              else if (line.startsWith("data: ")) raw += line.slice(6);
            }
            if (!raw) continue;

            let payload: unknown;
            try {
              payload = JSON.parse(raw);
            } catch {
              continue;
            }

            if (event === "progress") {
              setProgress(payload as Progress);
            } else if (event === "complete") {
              received = true;
              const data = payload as UserAnalysis;
              if (!isOwnProfile) writeAnalysis(username, data);
              setAnalysis(data);
              setSource("live");
              setAnalyzedAt(Date.now());
              addRecentSearch(username, data.user?.avatar_url);
            } else if (event === "error") {
              const code = (payload as { code?: string }).code ?? "";
              throw Object.assign(new Error("analyze"), {
                appCode: isErrorCode(code) ? code : "unknown",
              });
            }
          }
        }
        if (!received) throw new Error("Incomplete response");
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        const code = (err as { appCode?: ErrorCode }).appCode ?? toErrorCode(err);
        setErrorCode(code);
        // Quota exhausted: show the most recent numbers we already hold rather
        // than replacing the screen with an error.
        const fallback = isOwnProfile ? null : readAny(username);
        if (fallback) {
          setAnalysis(fallback.data);
          setSource("cache");
          setAnalyzedAt(fallback.timestamp);
        } else {
          setAnalysis(null);
          setSource("sample");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setProgress(null);
        }
      }
    },
    [session.user],
  );

  useEffect(
    () => () => {
      request.current?.abort();
      ranFor.current = null;
    },
    [],
  );

  // Resolve what to show on this visit.
  useEffect(() => {
    if (session.loading) return;
    if (userParam) {
      if (ranFor.current !== userParam.toLowerCase()) run(userParam);
      return;
    }
    if (searchParams.has("auth_error")) return;
    const fallback = session.user?.login ?? getLastUser();
    if (fallback) {
      router.replace(`/?user=${encodeURIComponent(fallback)}`);
      return;
    }
    request.current?.abort();
    setLoading(false);
    ranFor.current = null;
    setAnalysis(null);
    setSource("sample");
  }, [userParam, searchParams, session.loading, session.user, run, router]);

  const refreshing = analysis && analysis.user.login.toLowerCase() === userParam.toLowerCase();
  if ((loading && !refreshing) || (userParam && !errorCode && !analysis)) {
    return (
      <div className="space-y-4">
        <ProgressBar progress={progress} label={t("progress.analyzing")} />
        <AnalyzeSkeleton />
      </div>
    );
  }

  const owner = refreshing && analysis.analysisScope === "owner" && !session.loading &&
    session.user?.hasMetadata && session.user.login.toLowerCase() === userParam.toLowerCase()
    ? userParam.toLowerCase() : undefined;
  return (
    <>
      {searchParams.has("auth_error") && (
        <p role="alert" className="notice text-danger">
          {locale === "tr"
            ? "GitHub oturumu açılamadı. Hesap menüsünden tekrar dene."
            : "GitHub sign-in failed. Try again from the account menu."}
        </p>
      )}
      {errorCode && (
        <ErrorNotice
          code={errorCode}
          inline={Boolean(analysis)}
          onRetry={userParam ? () => run(userParam, true) : undefined}
        />
      )}
      {source === "cache" && analyzedAt && (
        <div className="notice">
          <span>
            {locale === "tr" ? "Kayıtlı analiz" : "Cached report"} ·{" "}
            {new Date(analyzedAt).toLocaleString(locale)}
          </span>
          <button
            disabled={loading}
            onClick={() => run(userParam, true)}
            className="btn btn-ghost btn-sm"
          >
            <RefreshCw size={14} />
            {t("cache.refresh")}
          </button>
        </div>
      )}
      {loading && <ProgressBar progress={progress} label={t("progress.analyzing")} />}
      <Report key={owner ? "owner:" + owner : analysis?.user.login ?? "preview"}
        owner={owner} analysis={analysis ?? sample} sample={!analysis}
        analyzedAt={analyzedAt} />
    </>
  );
}

function ProgressBar({ progress, label }: { progress: Progress | null; label: string }) {
  const pct = progress ? Math.round((progress.current / Math.max(progress.total, 1)) * 100) : null;
  return (
    <div className="card p-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="t-caption text-fg font-medium">
          {label}
          {progress && (
            <span className="text-faint tnum">
              {" "}
              {progress.current}/{progress.total}
            </span>
          )}
        </span>
        {progress && <span className="t-caption text-faint tnum">{pct}%</span>}
      </div>
      <div className="mt-2 h-1 rounded-full bg-panel overflow-hidden">
        <div
          className={`h-full rounded-full bg-accent ${pct === null ? "w-1/4 animate-pulse" : "transition-all"}`}
          style={pct === null ? undefined : { width: `${pct}%` }}
        />
      </div>
      {progress?.repoName && (
        <p className="t-caption text-faint font-mono truncate mt-1.5">{progress.repoName}</p>
      )}
    </div>
  );
}
