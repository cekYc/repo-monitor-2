"use client";

import { useEffect, useState } from "react";
import type { RepoInfo } from "@/lib/github";
import type { TranslationKey } from "@/lib/i18n";
import { sumLanguages, type PrivateRepo, type PrivateReport } from "@/lib/private-report";

function asRepo(meta: PrivateRepo): RepoInfo {
  const languages = meta.languages ?? [];
  const totalBytes = sumLanguages(languages);
  return {
    id: meta.id, name: meta.fullName.split("/")[1], private: true, privateMetadata: meta,
    description: meta.description ?? null, html_url: "https://github.com/" + meta.fullName,
    defaultBranch: meta.branch ?? undefined, archived: meta.archived, fork: meta.fork,
    created_at: meta.created ?? "", updated_at: meta.updated ?? "", pushed_at: meta.pushed ?? undefined,
    stargazers_count: meta.stars, forks_count: meta.forks, size: (meta.diskBytes ?? 0) / 1024,
    languages: Object.fromEntries(languages.map(l => [l.name, l.bytes])),
    languagePercentages: languages.map(({ name, bytes }) => ({
      name, bytes, value: totalBytes ? Math.round(bytes * 10000 / totalBytes) / 100 : 0,
    })),
    totalBytes,
  };
}

type Status = { login: string; repos: RepoInfo[]; message?: TranslationKey; progress?: string };
const empty: RepoInfo[] = [];

// Keep this separate from the shared public analysis, including its browser cache.
// Never display a partial private inventory while subsequent grants are unverified.
async function readAll(login: string, signal: AbortSignal, progress: (text: string) => void): Promise<Status> {
  const repos: RepoInfo[] = [];
  const ids = new Set<number>();
  const names = new Set<string>();
  let inventory: string | undefined;
  for (;;) {
    const params = new URLSearchParams({ profile: login, offset: String(repos.length) });
    const res = await fetch("/api/private?" + params, { signal, cache: "no-store" });
    if (!res.ok) return { login, repos: empty, message: res.status === 429 ? "private.limit" :
      res.status === 403 || res.status === 401 ? "private.denied" : "owner.failed" };
    const page: PrivateReport & { login: string } = await res.json();
    signal.throwIfAborted();
    if (page.login.toLowerCase() !== login || !page.inventory ||
        (inventory && inventory !== page.inventory)) throw new Error("Inventory changed");
    inventory = page.inventory;
    if (!page.connected) return { login, repos: empty, message: "private.notInstalled" };
    for (const repo of page.repos) {
      const name = repo.fullName.toLowerCase();
      if (!name.startsWith(login + "/") || ids.has(repo.id) || names.has(name)) {
        throw new Error("Invalid repository");
      }
      ids.add(repo.id);
      names.add(name);
      repos.push(asRepo(repo));
    }
    if (!page.more && repos.length === page.total) return { login, repos };
    if (!page.more || !page.repos.length || repos.length >= page.total) throw new Error("Invalid page");
    progress(repos.length + " / " + page.total);
  }
}

export function useOwnerRepos(login: string | undefined) {
  const [status, setStatus] = useState<Status>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!login) return;
    let request: AbortController | undefined;
    const hide = () => {
      request?.abort();
      request = undefined;
      setStatus(undefined);
    };
    const load = async () => {
      if (document.hidden || request) return;
      request = new AbortController();
      const { signal } = request;
      const loading = (progress?: string) => setStatus({ login, repos: empty, message: "owner.loading", progress });
      loading();
      try {
        const result = await readAll(login, signal, loading);
        if (!signal.aborted) setStatus(result);
      } catch {
        if (!signal.aborted) setStatus({ login, repos: empty, message: "owner.failed" });
      } finally {
        if (!signal.aborted) request = undefined;
      }
    };
    const visibility = () => document.hidden ? hide() : void load();
    const restore = (e: PageTransitionEvent) => { if (e.persisted) void load(); };
    void load();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      request?.abort();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, [login, attempt]);

  const current = login && status?.login === login ? status : undefined;
  return {
    repos: current?.repos ?? empty,
    message: current ? current.message : "owner.loading" as const,
    progress: current?.progress,
    retry: () => setAttempt(a => a + 1),
  };
}
