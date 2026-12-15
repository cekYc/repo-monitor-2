"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import EmptyState from "@/components/ui/EmptyState";
import DailyActivityTab from "@/components/analyze/DailyActivityTab";
import RepoCard from "@/components/analyze/RepoCard";
import { CollectionBar, CollectionButton } from "./ProjectCollections";
import { useCollections } from "./useCollections";
import { repoKey } from "@/lib/collections";
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { downloadPng } from "@/lib/export-png";
import { useLocale } from "@/components/LocaleProvider";
import { getRepoActivityTimestamp } from "@/lib/repo-activity";
import { buildSampleContributedRepos, buildSampleDailyActivity } from "@/lib/sample-analysis";
import type { RepoInfo, UserDailyActivityResponse } from "@/lib/github";
import type { TranslationKey } from "@/lib/i18n";

export type SortKey =
  | "updated"
  | "commits"
  | "commitsLastMonth"
  | "score"
  | "stars"
  | "forks"
  | "size"
  | "disk"
  | "languages"
  | "created"
  | "name";

export type SortDirection = "desc" | "asc";
export type VisibilityFilter = "all" | "public" | "private";
type RepoTab = "owned" | "contributed";
const PAGE_SIZE = 10;

const SORTS: { id: SortKey; labelKey: TranslationKey }[] = [
  { id: "updated", labelKey: "repos.sort.updated" },
  { id: "commits", labelKey: "repos.sort.commits" },
  { id: "commitsLastMonth", labelKey: "repos.sort.commitsLastMonth" },
  { id: "score", labelKey: "repos.sort.score" },
  { id: "stars", labelKey: "repos.sort.stars" },
  { id: "forks", labelKey: "repos.sort.forks" },
  { id: "size", labelKey: "repos.sort.size" },
  { id: "disk", labelKey: "private.disk" },
  { id: "languages", labelKey: "repos.sort.languages" },
  { id: "created", labelKey: "repos.sort.created" },
  { id: "name", labelKey: "repos.sort.name" },
];

function sortRepos(repos: RepoInfo[], key: SortKey, direction: SortDirection): RepoInfo[] {
  const out = [...repos];
  const mul = direction === "desc" ? 1 : -1;
  // Unknown measurements stay at the bottom in either direction.
  const numeric = (value: (repo: RepoInfo) => number | undefined) => out.sort((a, b) => {
    const x = value(a), y = value(b);
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined);
    return mul * (y - x);
  });

  switch (key) {
    case "updated":
      return out.sort((a, b) => mul * (getRepoActivityTimestamp(b) - getRepoActivityTimestamp(a)));
    case "commits":
      return numeric(r => r.advancedMetrics?.totalCommits);
    case "commitsLastMonth":
      return numeric(r => r.advancedMetrics?.commitsLastMonth);
    case "score":
      return numeric(r => r.advancedMetrics?.projectScore);
    case "stars":
      return out.sort((a, b) => mul * (b.stargazers_count - a.stargazers_count));
    case "forks":
      return out.sort((a, b) => mul * (b.forks_count - a.forks_count));
    case "size":
      return numeric(r => r.privateMetadata?.languages === null ? undefined :
        r.isContributed ? r.userContribution?.contributedBytes ?? r.totalBytes : r.totalBytes);
    case "disk":
      return numeric(r => r.privateMetadata?.diskBytes === null ? undefined : r.size);
    case "languages":
      return numeric(r => r.privateMetadata?.languages === null ? undefined : r.languagePercentages.length);
    case "created":
      return out.sort(
        (a, b) => mul * (new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      );
    case "name":
      return out.sort((a, b) => {
        const nameA = a.fullName || a.name;
        const nameB = b.fullName || b.name;
        return direction === "asc" ? nameA.localeCompare(nameB) : nameB.localeCompare(nameA);
      });
  }
}

export default function RepoGrid({
  workspace,
  ownerView,
  activityRepos,
  repos,
  languages,
  owner,
  excluded,
  onToggleExclude,
  onClearExclusions,
  daily,
  isSample = false,
}: {
  workspace: string;
  ownerView: boolean;
  activityRepos: RepoInfo[];
  repos: RepoInfo[];
  languages: { name: string; value: number }[];
  owner: string;
  excluded: Set<string>;
  onToggleExclude: (name: string) => void;
  onClearExclusions: () => void;
  daily: boolean;
  isSample?: boolean;
}) {
  const { t, locale } = useLocale();
  const tr = locale === "tr";
  const [page, setPage] = useState(0);
  const [filters, setFilters] = useState(false);
  const [error, setError] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<RepoTab>("owned");
  const [contributedRepos, setContributedRepos] = useState<RepoInfo[] | null>(null);
  const [contributedLoading, setContributedLoading] = useState(false);
  const fetchedOwner = useRef<string | null>(null);

  const [dailyData, setDailyData] = useState<UserDailyActivityResponse | null>(null);
  const [dailyLoading, setDailyLoading] = useState(false);
  const fetchedDailyOwner = useRef<string | null>(null);
  const dailyAbort = useRef<AbortController | null>(null);

  const [query, setQuery] = useState("");
  const [visibility, setVisibility] = useState<VisibilityFilter>("all");
  const [lang, setLang] = useState("");
  const [sort, setSort] = useState<SortKey>("updated");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const library = useRef<HTMLElement>(null);
  const collections = useCollections(workspace, repos, () => setPage(0));

  const fetchContributed = useCallback(
    async (targetOwner: string) => {
      if (!targetOwner) return;
      if (isSample) {
        setContributedRepos(buildSampleContributedRepos());
        fetchedOwner.current = targetOwner.toLowerCase();
        return;
      }
      setFailed(false);
      setContributedLoading(true);
      try {
        const res = await fetch(`/api/contributed-repos?username=${encodeURIComponent(targetOwner)}`);
        if (!res.ok) throw new Error("Failed to fetch contributed repositories");
        const data = await res.json();
        setContributedRepos(data.repos ?? []);
        fetchedOwner.current = targetOwner.toLowerCase();
      } catch {
        setFailed(true);
      } finally {
        setContributedLoading(false);
      }
    },
    [isSample],
  );

  /** The daily endpoint streams snapshots (SSE): the repo list first, then line
   *  stats as they arrive. Each snapshot replaces the previous one; the loading
   *  flag only covers the wait for the first. */
  const fetchDaily = useCallback(
    async (targetOwner: string) => {
      if (!targetOwner) return;
      if (isSample) {
        setDailyData(buildSampleDailyActivity());
        setContributedRepos((r) => r ?? buildSampleContributedRepos());
        fetchedOwner.current = targetOwner.toLowerCase();
        fetchedDailyOwner.current = targetOwner.toLowerCase();
        return;
      }
      dailyAbort.current?.abort();
      const controller = new AbortController();
      dailyAbort.current = controller;
      setDailyLoading(true);
      let received = false;
      try {
        const res = await fetch(`/api/daily-activity?username=${encodeURIComponent(targetOwner)}`, {
          signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error("Failed to fetch daily activity");

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";

          for (const chunk of chunks) {
            let event = "";
            let raw = "";
            for (const line of chunk.trim().split("\n")) {
              if (line.startsWith("event: ")) event = line.slice(7).trim();
              else if (line.startsWith("data: ")) raw += line.slice(6);
            }
            if (event !== "snapshot" || !raw) continue;

            let snapshot: UserDailyActivityResponse;
            try {
              snapshot = JSON.parse(raw) as UserDailyActivityResponse;
            } catch {
              continue;
            }
            setDailyData(snapshot);
            if (!received) {
              received = true;
              fetchedDailyOwner.current = targetOwner.toLowerCase();
              setDailyLoading(false);
            }
          }
        }
      } catch {
        if (controller.signal.aborted) return;
        if (!received) setDailyData(null);
      } finally {
        if (dailyAbort.current === controller) {
          dailyAbort.current = null;
          setDailyLoading(false);
        }
      }
    },
    [isSample],
  );

  // Stop a running daily stream when the grid goes away
  useEffect(() => () => dailyAbort.current?.abort(), []);

  // The report is keyed by owner. Keep list filters and ongoing streams when
  // switching views, and don't fetch the daily feed until it is requested.
  useEffect(() => {
    if (daily && !dailyAbort.current && !fetchedDailyOwner.current) {
      void fetchDaily(owner);
    }
  }, [daily, owner, fetchDaily]);

  const clearFilters = () => {
    collections.choose("all");
    setQuery("");
    setLang("");
    setVisibility("all");
  };
  const switchTab = (next: RepoTab) => {
    if (tab === next) return;
    setTab(next);
    clearFilters();
    setSelected(new Set());
    setSelectionMode(false);
    if (next === "contributed" && !fetchedOwner.current && !contributedLoading)
      void fetchContributed(owner);
  };

  const activeRepos = useMemo(
    () => (tab === "owned" ? repos : (contributedRepos ?? [])),
    [tab, repos, contributedRepos],
  );
  const options = useMemo(
    () =>
      tab === "owned"
        ? languages.map((l) => l.name)
        : [...new Set(activeRepos.flatMap((r) => Object.keys(r.languages)))].sort(),
    [activeRepos, languages, tab],
  );

  const scopedRepos = tab === "owned" ? collections.filtered : activeRepos;
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortRepos(
      scopedRepos.filter(
        (r) =>
          (visibility === "all" || r.private === (visibility === "private")) &&
          (!lang || r.languagePercentages.some((l) => l.name === lang)) &&
          (!q || [r.name, r.description, r.fullName].some((v) => v?.toLowerCase().includes(q))),
      ),
      sort,
      sortDir,
    );
  }, [scopedRepos, visibility, lang, query, sort, sortDir]);

  const filtering = Boolean(query.trim() || lang || visibility !== "all");
  const pages = Math.ceil(visible.length / PAGE_SIZE);
  const index = Math.max(0, Math.min(page, pages - 1));
  const toggleSelect = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(next);
  };
  const exportSelected = async () => {
    if (!gridRef.current) return;
    setExporting(true);
    setError(false);
    try {
      await downloadPng(gridRef.current, `repos-${owner}-${tab}-${selected.size}`);
    } catch {
      setError(true);
    } finally {
      setExporting(false);
    }
  };
  if (daily)
    return (
      <DailyActivityTab
        apiData={dailyData}
        retry={() => void fetchDaily(owner)}
        loading={dailyLoading}
        ownedRepos={activityRepos}
        contributedRepos={contributedRepos}
        owner={owner}
      />
    );
  function changePage(next: number) {
    setPage(next);
    library.current?.scrollIntoView({ block: "start" });
  }
  const rows = visible.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE);
  const head = (
    <div className="repo-cols list-heading">
      <span>{tr ? "Repo adı" : "Repository"}</span>
      <span>{t("stats.language")}</span>
      <span>Commit</span>
      <span>{t("metric.stars")}</span>
      <span>{tab === "owned" ? t("owner.sizes") : t("stats.table.size")}</span>
      <span>{tr ? "Proje puanı" : "Project score"}</span>
      <span>{t("repos.sort.updated")}</span>
    </div>
  );
  return (
    <section ref={library} className="library card">
      <header className="list-header">
        <div className="list-switch">
          <button aria-pressed={tab === "owned"} onClick={() => switchTab("owned")}>
            {t("repos.title")}
            <span className="counter">{repos.length}</span>
          </button>
          <button aria-pressed={tab === "contributed"} onClick={() => switchTab("contributed")}>
            {tr ? "Katkılar" : "Contributed"}
            {contributedRepos && <span className="counter">{contributedRepos.length}</span>}
          </button>
        </div>
        <div className="list-controls">
          <label className="repo-search">
            <Search size={15} />
            <input
              type="search"
              aria-label={t("repos.filter.label")}
              placeholder={tr ? "Repo ara" : "Find a repo"}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <button className="btn btn-ghost" aria-expanded={filters} onClick={() => setFilters(!filters)}>
            <SlidersHorizontal size={15} />
            {tr ? "Filtrele" : "Filters"}
            {(lang || visibility !== "all") && " •"}
          </button>
          <div className="order">
            <button
              className="tool"
              onClick={() => {
                setSortDir(sortDir === "desc" ? "asc" : "desc");
                setPage(0);
              }}
              title={sortDir === "desc" ? t("repos.sort.desc") : t("repos.sort.asc")}
              aria-label={sortDir === "desc" ? t("repos.sort.desc") : t("repos.sort.asc")}
            >
              {sortDir === "desc" ? <ArrowDownWideNarrow size={16} /> : <ArrowUpNarrowWide size={16} />}
            </button>
            <select
              value={sort}
              aria-label={t("repos.sortLabel")}
              onChange={(e) => {
                setSort(e.target.value as SortKey);
                setPage(0);
              }}
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {t(s.labelKey)}
                </option>
              ))}
            </select>
          </div>
          <button
            className="btn btn-ghost"
            title={t("repos.export.start")}
            aria-label={t("repos.export.start")}
            aria-pressed={selectionMode}
            onClick={() => {
              setSelected(new Set());
              setSelectionMode(!selectionMode);
            }}
          >
            <Download size={15} />
          </button>
        </div>
      </header>
      {tab === "owned" && <CollectionBar model={collections} repos={repos} />}
      {filters && (
        <div className="control-row">
          <select
            aria-label={t("repos.allLangs")}
            className="field w-auto"
            value={lang}
            onChange={(e) => {
              setLang(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t("repos.allLangs")}</option>
            {options.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          {(!ownerView || tab !== "owned") && <select
            aria-label={t("repos.visibility.label")}
            className="field w-auto"
            value={visibility}
            onChange={(e) => {
              setVisibility(e.target.value as VisibilityFilter);
              setPage(0);
            }}
          >
            <option value="all">{t("repos.visibility.all")}</option>
            <option value="public">{t("repos.visibility.public")}</option>
            <option value="private">{t("repos.visibility.private")}</option>
          </select>}
          <button onClick={clearFilters} className="btn btn-ghost">
            {t("action.clearFilters")}
          </button>
          <span>{tab === "owned" ? t(ownerView ? "owner.forks" : "repos.forksExcluded") : t("repos.contributedHint")}</span>
        </div>
      )}
      {tab === "owned" && excluded.size > 0 && (
        <div className="control-row text-warning">
          {excluded.size} {t("exclusion.banner")}{" "}
          <button onClick={onClearExclusions} className="btn btn-ghost btn-sm">
            {t("exclusion.includeAll")}
          </button>
        </div>
      )}
      {selectionMode && (
        <div className="control-row">
          {activeRepos.some(r => r.private) && <span>{t("owner.export")}</span>}
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setSelected(new Set(visible.filter(r => !r.private).map((r) => r.fullName || r.name)))}
          >
            {t("repos.export.selectAll")}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>
            {t("repos.export.deselectAll")}
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={exportSelected}
            disabled={exporting || !selected.size}
          >
            {exporting ? t("repos.export.exporting") : t("repos.export.button")} ({selected.size})
          </button>
          <button
            onClick={() => {
              setSelectionMode(false);
              setSelected(new Set());
            }}
          >
            {t("action.cancel")}
          </button>
          {error && <span role="alert">{t("error.generic")}</span>}
        </div>
      )}
      {tab === "contributed" && contributedLoading ? (
        <p className="p-6 t-small">{t("repos.contributedLoading")}</p>
      ) : tab === "contributed" && failed ? (
        <div className="control-row">
          {t("error.generic")}
          <button className="btn btn-ghost" onClick={() => fetchContributed(owner)}>
            {t("cache.refresh")}
          </button>
        </div>
      ) : !rows.length && tab === "owned" && !filtering && collections.active ? (
        <EmptyState
          title={t("collections.empty")}
          action={
            <button className="btn btn-soft" onClick={() => collections.open({ folder: collections.active })}>
              {t("collections.edit")}
            </button>
          }
        />
      ) : !rows.length ? (
        <EmptyState
          title={
            filtering || collections.unfiled
              ? t("repos.noMatch")
              : tab === "owned"
                ? t("repos.notFound")
                : t("repos.contributedEmpty")
          }
          action={
            (filtering || collections.unfiled) && (
              <button className="btn btn-ghost" onClick={clearFilters}>
                {t("action.clearFilters")}
              </button>
            )
          }
        />
      ) : (
        <>
          {head}
          {rows.map((repo) => (
            <RepoCard
              key={repo.fullName || repo.name}
              owner={owner}
              repo={repo}
              isExcluded={tab === "owned" && excluded.has(repo.name)}
              collectionButton={tab === "owned" && collections.ready ? (
                <CollectionButton
                  repo={repo}
                  groups={collections.byRepo.get(repoKey(repo)) ?? []}
                  open={() => collections.open({ repo })}
                />
              ) : undefined}
              onToggleExclude={onToggleExclude}
              selectionMode={selectionMode}
              selected={selected.has(repo.fullName || repo.name)}
              onToggleSelect={toggleSelect}
              sample={isSample}
            />
          ))}
          {pages > 1 && (
            <div className="control-row justify-end">
              <button
                disabled={!index}
                className="btn btn-ghost btn-sm"
                onClick={() => changePage(index - 1)}
              >
                <ChevronLeft size={15} />
                {tr ? "Önceki" : "Previous"}
              </button>
              <span aria-live="polite">
                {index + 1} / {pages}
              </span>
              <button
                disabled={index === pages - 1}
                className="btn btn-ghost btn-sm"
                onClick={() => changePage(index + 1)}
              >
                {tr ? "Sonraki" : "Next"}
                <ChevronRight size={15} />
              </button>
            </div>
          )}
        </>
      )}
      {selectionMode && (
        <div className="export-list" ref={gridRef} aria-hidden inert>
          <h2>
            @{owner} · Repo Monitor{isSample && (tr ? " · Örnek veri" : " · Sample data")}
          </h2>
          {head}
          {activeRepos
            .filter((r) => !r.private && selected.has(r.fullName || r.name))
            .map((r) => (
              <RepoCard
                key={r.fullName || r.name}
                repo={r}
                owner={owner}
                sample={isSample}
                isExcluded={false}
                onToggleExclude={onToggleExclude}
              />
            ))}
        </div>
      )}
    </section>
  );
}
