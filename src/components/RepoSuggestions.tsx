"use client";
import { tokenHeaders } from "@/lib/token";

import { useState, useEffect, useCallback } from "react";
import { useLocale } from "@/components/LocaleProvider";

interface Suggestion {
  name: string;
  description: string | null;
  html_url: string;
  stargazers_count: number;
  language: string | null;
  forks_count: number;
}

interface RepoSuggestionsProps {
  topLanguages: string[];
}

export default function RepoSuggestions({ topLanguages }: RepoSuggestionsProps) {
  const { t } = useLocale();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const fetchSuggestions = useCallback(async () => {
    if (topLanguages.length === 0) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        languages: topLanguages.slice(0, 3).join(","),
      });
      const res = await fetch(`/api/suggestions?${params}`, { headers: tokenHeaders() });
      if (res.ok) {
        const data = await res.json();
        setSuggestions(data.suggestions || []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, [topLanguages]);

  useEffect(() => {
    if (!loaded && !loading && topLanguages.length > 0) {
      const timeout = setTimeout(fetchSuggestions, 0);
      return () => clearTimeout(timeout);
    }
  }, [fetchSuggestions, loaded, loading, topLanguages.length]);
  return (
    <>
      <p className="t-small text-muted">{t("suggestions.description")}</p>
      {loading || (!loaded && topLanguages.length > 0) ? (
        <p className="note">{t("suggestions.loading")}</p>
      ) : !suggestions.length ? (
        <p className="note">{t("suggestions.empty")}</p>
      ) : (
        <div>
          {suggestions.map((repo) => (
            <a
              className="suggestion"
              href={repo.html_url}
              target="_blank"
              rel="noreferrer"
              key={repo.html_url}
            >
              <div className="min-w-0">
                <b>{repo.name}</b>
                <p className="note">{repo.description}</p>
              </div>
              <span className="note">{repo.language}</span>
              <span>★ {repo.stargazers_count.toLocaleString()}</span>
              <span>{repo.forks_count} forks</span>
            </a>
          ))}
        </div>
      )}
    </>
  );
}
