"use client";

import { useState } from "react";
import { History } from "lucide-react";
import CommitHistory from "./CommitHistory";
import { useLocale } from "./LocaleProvider";
import ErrorNotice from "./ui/ErrorNotice";
import { codeFromResponse, toErrorCode, type ErrorCode } from "@/lib/errors";
import { tokenHeaders } from "@/lib/token";
import type { RepoCommitHistory } from "@/lib/github";

// Both consumers are keyed by repository. Keep the last result while toggling
// the chart, since each fresh snapshot can cost another GitHub tree request.
export function useCommitHistory(owner: string, repo: string) {
  const { t } = useLocale();
  const [history, setHistory] = useState<RepoCommitHistory | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);

  async function load() {
    if (busy) return;
    if (history) return setOpen(!open);
    setBusy(true);
    setError(null);
    try {
      const search = new URLSearchParams({ owner, repo });
      const response = await fetch("/api/commit-history?" + search, { headers: tokenHeaders() });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload) setError(codeFromResponse(payload, response.status));
      else {
        setHistory(payload);
        setOpen(true);
      }
    } catch (err) {
      setError(toErrorCode(err));
    } finally {
      setBusy(false);
    }
  }

  return {
    trigger: (
      <button className="btn btn-soft btn-sm" onClick={load} disabled={busy} aria-expanded={open}>
        <History size={15} />
        {busy
          ? t("progress.loading")
          : open
            ? t("repo.commitHistory.hide")
            : t("repo.commitHistory.load")}
      </button>
    ),
    content: error ? (
      <ErrorNotice code={error} onRetry={load} inline className="mt-4" />
    ) : open && history ? (
      <div className="mt-5">
        <CommitHistory history={history} />
      </div>
    ) : null,
  };
}
