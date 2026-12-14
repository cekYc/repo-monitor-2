"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import { getRecentSearches, type RecentSearch } from "@/lib/recent";
import WatchButton from "../WatchButton";
import { Switch } from "../ui/ReportParts";
import {
  Bookmark,
  RefreshCw,
  Search,
  ArrowUpRight,
  Star,
  Trash2,
  ChevronDown,
  History,
} from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useLocale } from "@/components/LocaleProvider";
import { errorTitleKey, codeFromResponse, toErrorCode, type ErrorCode } from "@/lib/errors";
import type { TranslationKey } from "@/lib/i18n";
import { formatBytes, formatRelative, getLanguageColor } from "@/lib/utils";
import useFormat from "@/components/useFormat";
import { tokenHeaders } from "@/lib/token";
import { FOCUS_SEARCH_EVENT } from "@/lib/ui-events";
import type { RepoDeepAnalysis, UserAnalysis } from "@/lib/github";
import {
  buildRepoSnapshotData,
  buildUserSnapshotData,
  computeDiff,
  getLatestSnapshot,
  getSnapshots,
  listWatches,
  removeWatch,
  saveSnapshot,
  type RepoSnapshotData,
  type Snapshot,
  type UserSnapshotData,
  type WatchDiff,
  type WatchItem,
} from "@/lib/watchlist";

interface ItemState {
  watch: WatchItem;
  snapshots: Snapshot[];
  diff: WatchDiff | null;
  baseline: boolean;
  checking: boolean;
  error: ErrorCode | null;
}

const BYTE_METRICS = new Set(["totalBytes"]);

/** The Watch screen: what changed since the last check, per tracked item.
 *
 *  Strictly about change over time — the current-state read lives on Analyze,
 *  so the two screens never say the same thing twice. */
export default function WatchScreen() {
  const { t, locale } = useLocale();
  const [items, setItems] = useState<ItemState[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [checkingAll, setCheckingAll] = useState(false);
  const [recent, setRecent] = useState<RecentSearch[]>([]);
  const [filter, setFilter] = useState<"all" | "changed" | "repo" | "user">("all");
  const mounted = useRef(true);

  const load = useCallback(async () => {
    setRecent(
      getRecentSearches()
        .filter((r) => !r.username.includes("/"))
        .slice(0, 4),
    );
    const watches = await listWatches().catch(() => [] as WatchItem[]);
    const states = await Promise.all(
      watches.map(async (watch) => {
        const snapshots = await getSnapshots(watch.id);
        return {
          watch,
          snapshots,
          diff:
            snapshots.length >= 2
              ? computeDiff(snapshots[snapshots.length - 2], snapshots[snapshots.length - 1])
              : null,
          baseline: snapshots.length === 1,
          checking: false,
          error: null,
        } satisfies ItemState;
      }),
    );
    if (mounted.current) {
      setItems(states);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void (async () => {
      await load();
    })();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const patch = (id: string, changes: Partial<ItemState>) =>
    setItems((prev) => prev.map((it) => (it.watch.id === id ? { ...it, ...changes } : it)));

  const checkOne = useCallback(
    async (id: string) => {
      const item = items.find((it) => it.watch.id === id);
      if (!item) return;
      patch(id, { checking: true, error: null });

      try {
        const previous = await getLatestSnapshot(id);
        let snapshot: Omit<Snapshot, "id">;

        if (item.watch.type === "user") {
          const res = await fetch(`/api/analyze?username=${encodeURIComponent(item.watch.label)}`, {
            headers: tokenHeaders(),
          });
          const payload = await res.json();
          if (!res.ok) {
            patch(id, { checking: false, error: codeFromResponse(payload, res.status) });
            return;
          }
          snapshot = {
            watchId: id,
            type: "user",
            timestamp: Date.now(),
            data: buildUserSnapshotData(payload as UserAnalysis),
          };
        } else {
          const [owner, repo] = item.watch.label.split("/");
          const res = await fetch(
            `/api/repo-analysis?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`,
            { headers: tokenHeaders() },
          );
          const payload = await res.json();
          if (!res.ok) {
            patch(id, { checking: false, error: codeFromResponse(payload, res.status) });
            return;
          }
          snapshot = {
            watchId: id,
            type: "repo",
            timestamp: Date.now(),
            data: buildRepoSnapshotData(payload as RepoDeepAnalysis),
          };
        }

        await saveSnapshot(snapshot);
        const snapshots = await getSnapshots(id);
        if (!mounted.current) return;
        patch(id, {
          snapshots,
          diff: previous ? computeDiff(previous, snapshot as Snapshot) : null,
          baseline: snapshots.length === 1,
          checking: false,
          error: null,
        });
      } catch (err: unknown) {
        if (mounted.current) patch(id, { checking: false, error: toErrorCode(err) });
      }
    },
    [items],
  );

  const checkAll = useCallback(async () => {
    setCheckingAll(true);
    // Sequential on purpose: a burst of checks is the fastest way to burn the
    // hourly quota the rest of the app depends on.
    for (const it of items) {
      await checkOne(it.watch.id);
    }
    setCheckingAll(false);
  }, [items, checkOne]);

  const remove = useCallback(async (id: string) => {
    await removeWatch(id);
    setFilter("all");
    setItems((prev) => prev.filter((it) => it.watch.id !== id));
  }, []);

  if (!loaded) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-16 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
      </div>
    );
  }
  const tr = locale === "tr";
  const shown = items.filter(
    (item) =>
      filter === "all" || filter === item.watch.type || (filter === "changed" && item.diff?.hasChanges),
  );
  const changes = items.filter((item) => item.diff?.hasChanges).length;
  const busy = checkingAll || items.some((i) => i.checking);
  const search = () => window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT));
  return (
    <div className="space-y-4">
      <div className="sunset short">
        <h1>{t("watch.title")}</h1>
        <p>{t("watch.subtitle")}</p>
      </div>
      {!items.length ? (
        <section className="card pad watch-start">
          <div>
            <span className="mark violet">
              <Bookmark size={21} />
            </span>
            <h2 className="t-title mt-4">{t("watch.empty")}</h2>
            <p className="text-muted t-small mt-2 max-w-sm">{t("watch.emptyBody")}</p>
            <button className="btn btn-primary mt-5" onClick={search}>
              <Search size={16} />
              {t("watch.emptyCta")}
            </button>
          </div>
          <div>
            {recent.length ? (
              <>
                <h3 className="studio-title mb-3">{tr ? "Son profiller" : "Recent profiles"}</h3>
                {recent.map((r) => (
                  <div className="recent-watch" key={r.username}>
                    <Avatar src={r.avatarUrl} label={r.username} size={30} />
                    <span className="truncate">@{r.username}</span>
                    <WatchButton
                      size="sm"
                      type="user"
                      label={r.username}
                      avatarUrl={r.avatarUrl}
                      onChange={() => void load()}
                    />
                  </div>
                ))}
              </>
            ) : (
              <ol className="quick-guide">
                {(tr
                  ? [
                      "Profil veya repo sayfasında İzle’yi seç.",
                      "İlk kontrolle mevcut değerleri kaydet.",
                      "Tekrar kontrol edip değişimleri gör.",
                    ]
                  : [
                      "Select Watch on a profile or repository.",
                      "Run a check to record the current values.",
                      "Check again to see what changed.",
                    ]
                ).map((v, i) => (
                  <li key={i}>
                    <span>{i + 1}</span>
                    {v}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      ) : (
        <section className="card watch-list">
          <header className="list-header">
            <Switch
              value={filter}
              onChange={setFilter}
              label={t("watch.title")}
              options={[
                ["all", (tr ? "Tümü" : "All") + " " + items.length],
                ["changed", (tr ? "Değişen" : "Changed") + " " + changes],
                ["user", tr ? "Profiller" : "Profiles"],
                ["repo", tr ? "Repolar" : "Repos"],
              ]}
            />
            <div className="list-controls">
              <button className="btn btn-ghost" onClick={search}>
                <Search size={15} />
                {t("watch.emptyCta")}
              </button>
              <button className="btn btn-primary" disabled={busy} onClick={checkAll}>
                <RefreshCw size={15} className={checkingAll ? "animate-spin" : ""} />
                {checkingAll ? t("watch.checking") : t("watch.checkAll")}
              </button>
            </div>
          </header>
          {shown.length === 0 && (
            <p className="note pad">
              {filter === "changed"
                ? t("watch.noChanges")
                : tr
                  ? "Bu grupta kayıt yok."
                  : "Nothing in this group."}
            </p>
          )}
          {shown.map((item) => (
            <WatchCard
              key={item.watch.id}
              item={item}
              t={t}
              busy={checkingAll}
              locale={locale}
              onCheck={() => checkOne(item.watch.id)}
              onRemove={() => remove(item.watch.id)}
            />
          ))}
        </section>
      )}
    </div>
  );
}
function WatchCard({
  item,
  busy,
  locale,
  t,
  onCheck,
  onRemove,
}: {
  item: ItemState;
  busy: boolean;
  locale: "tr" | "en";
  t: (k: TranslationKey) => string;
  onCheck: () => void;
  onRemove: () => void;
}) {
  const fmt = useFormat();
  const { watch, diff, baseline, checking, error, snapshots } = item;
  const last = snapshots[snapshots.length - 1];
  const isRepo = watch.type === "repo";

  const [expanded, setExpanded] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const destination = isRepo ? "/repo/" + watch.label : "/?user=" + encodeURIComponent(watch.label);
  const tr = locale === "tr";
  return (
    <article className="watch-entry">
      <div className="watch-line">
        <Link
          href={destination}
          className="watch-name"
          title={isRepo ? t("repo.deepDive") : t("watch.viewProfile")}
        >
          <Avatar src={watch.avatarUrl} label={watch.label} size={37} rounded={isRepo ? "lg" : "full"} />
          <div className="min-w-0">
            <strong className="block truncate">{watch.label}</strong>
            <span className="note">
              {isRepo ? t("watch.typeRepo") : t("watch.typeUser")} ·{" "}
              {last ? formatRelative(last.timestamp, locale) : t("watch.never")}
            </span>
          </div>
          <ArrowUpRight size={14} />
        </Link>
        <div className="watch-changes">
          {error ? (
            <p className="t-caption text-danger">{t(errorTitleKey(error))}</p>
          ) : baseline ? (
            <p className="t-caption text-muted">{t("watch.baseline")}</p>
          ) : !diff ? (
            <p className="t-caption text-faint">{t("watch.noBaseline")}</p>
          ) : !diff.hasChanges ? (
            <p className="t-caption text-faint">{t("watch.noChanges")}</p>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {diff.newReleaseTag && (
                <Delta tone="accent">
                  {t("watch.newRelease")} {diff.newReleaseTag}
                </Delta>
              )}
              {diff.addedRepos.length > 0 && (
                <Delta tone="up">
                  +{diff.addedRepos.length} {t("watch.newRepos")}
                </Delta>
              )}
              {diff.removedRepos.length > 0 && (
                <Delta tone="down">
                  −{diff.removedRepos.length} {t("watch.removedRepos")}
                </Delta>
              )}
              {diff.metrics.map((m) => (
                <Delta key={m.key} tone={m.delta > 0 ? "up" : "down"}>
                  {t(`metric.${m.key}` as TranslationKey)} {deltaStr(m.key, m.delta, fmt.tag)}
                </Delta>
              ))}
              {diff.languageShifts.slice(0, 3).map((s) => (
                <span
                  key={s.name}
                  className="inline-flex items-center gap-1.5 h-6 px-2 rounded-pill bg-panel t-caption text-muted tnum"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ background: getLanguageColor(s.name, 0) }}
                  />
                  {s.name} {s.before.toFixed(0)}→{s.after.toFixed(0)}%
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="star-curve" title={t("metric.totalStars")}>
          {last && (
            <>
              <Star size={15} color="#e6a01d" />
              {fmt.num("stars" in last.data ? last.data.stars : last.data.totalStars)}
              <Sparkline values={sparkValues(item)} />
            </>
          )}
        </div>
        <div className="watch-actions">
          {confirm ? (
            <>
              <button
                className="btn btn-ghost text-danger"
                disabled={checking || busy}
                onClick={onRemove}
              >
                {tr ? "Kaydı sil" : "Remove"}
              </button>
              <button className="btn btn-ghost" onClick={() => setConfirm(false)}>
                {tr ? "Vazgeç" : "Cancel"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onCheck}
                disabled={busy || checking}
                className="btn btn-soft btn-sm"
              >
                <RefreshCw size={14} className={checking ? "animate-spin" : ""} />
                {checking ? t("watch.checking") : t("watch.checkNow")}
              </button>
              <button
                className="tool"
                disabled={!last}
                aria-label={tr ? "Kontrol geçmişi" : "Check history"}
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                <ChevronDown size={16} />
              </button>
              <button
                title={t("watch.remove")}
                aria-label={t("watch.remove")}
                className="tool"
                disabled={busy || checking}
                onClick={() => setConfirm(true)}
              >
                <Trash2 size={15} />
              </button>
            </>
          )}
        </div>
      </div>
      {expanded && last && (
        <div className="snapshot-table">
          <div>
            <History size={16} />
            <b>
              {snapshots.length} {t("watch.snapshots")}
            </b>
          </div>
          {[...snapshots].reverse().map(({ data, timestamp }, i) => (
            <dl key={i}>
              <div>
                <dt>{tr ? "Kontrol" : "Check"}</dt>
                <dd>
                  {new Date(timestamp).toLocaleString(fmt.tag, {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </dd>
              </div>
              {("repoCount" in data
                ? [
                    [t("metric.repoCount"), fmt.num(data.repoCount)],
                    [t("metric.totalStars"), fmt.num(data.totalStars)],
                    [t("metric.totalForks"), fmt.num(data.totalForks)],
                    [t("metric.totalBytes"), formatBytes(data.totalBytes)],
                  ]
                : [
                    [t("metric.totalStars"), fmt.num(data.stars)],
                    [t("metric.totalForks"), fmt.num(data.forks)],
                    [t("metric.openIssues"), fmt.num(data.openIssues)],
                    [t("metric.openPRs"), fmt.num(data.openPRs)],
                  ]
              ).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
      )}
    </article>
  );
}
function Delta({ tone, children }: { tone: "up" | "down" | "accent"; children: React.ReactNode }) {
  const cls =
    tone === "up"
      ? "bg-success-soft text-success"
      : tone === "down"
        ? "bg-danger-soft text-danger"
        : "bg-accent-soft text-accent-text";
  return (
    <span className={`inline-flex items-center h-6 px-2 rounded-pill t-caption font-medium tnum ${cls}`}>
      {children}
    </span>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 72;
  const h = 22;
  const step = w / (values.length - 1);
  const points = values
    .map((v, i) => `${(i * step).toFixed(1)},${(h - ((v - min) / range) * h).toFixed(1)}`)
    .join(" ");
  const rising = values[values.length - 1] >= values[0];
  return (
    <svg width={w} height={h} className="shrink-0 overflow-visible" aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke={rising ? "var(--success)" : "var(--danger)"}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function sparkValues(item: ItemState): number[] {
  if (item.watch.type === "user") {
    return item.snapshots.map((s) => (s.data as UserSnapshotData).totalStars);
  }
  return item.snapshots.map((s) => (s.data as RepoSnapshotData).stars);
}

function deltaStr(key: string, delta: number, numberTag: string): string {
  if (BYTE_METRICS.has(key)) {
    return (delta > 0 ? "+" : "−") + formatBytes(Math.abs(delta));
  }
  return (delta > 0 ? "+" : "") + delta.toLocaleString(numberTag);
}
