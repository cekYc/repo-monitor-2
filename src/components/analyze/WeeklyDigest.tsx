"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight, BookPlus, CalendarDays, CalendarRange, ChevronDown, FolderGit2, Lock, X,
} from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "@/components/useFormat";
import type { RepoInfo } from "@/lib/github";
import type { TranslationKey } from "@/lib/i18n";
import { SAMPLE_DATE } from "@/lib/sample-analysis";
import { getLanguageColor } from "@/lib/utils";
import { getSnapshots, listWatches, makeWatchId } from "@/lib/watchlist";
import { buildWeeklyDigest, DAY_MS, utcDay, watchedChange, type DayCount } from "@/lib/weekly";

type Props = {
  owner: string;
  repos: RepoInfo[];
  excluded: number;
  sample: boolean;
  analyzedAt: number | null;
};

function signed(value: number, format: (n: number) => string) {
  return (value > 0 ? "+" : value < 0 ? "−" : "") + format(Math.abs(value));
}

export default function WeeklyDigest({ repos, owner, excluded, sample, analyzedAt }: Props) {
  const { t } = useLocale();
  const fmt = useFormat();
  const [today, setToday] = useState(() => utcDay(Date.now()));
  const [selected, setSelected] = useState("");
  const [expanded, setExpanded] = useState(false);
  const end = sample ? SAMPLE_DATE : today;
  const asOf = sample || !analyzedAt ? end : utcDay(analyzedAt);
  const digest = useMemo(() => buildWeeklyDigest(repos, end, asOf), [repos, end, asOf]);
  const { current, previous, delta, days, priorDays, projects, start } = digest;
  const day = days.findIndex((d) => d.date === selected);
  const visible = day < 0 ? projects : projects.filter((p) => p.days[day].count || p.days[day].created);
  const max = Math.max(1, ...days.concat(priorDays).map((d) => d.count));
  const count = (item: Pick<DayCount, "count" | "partial">) =>
    item.partial && !item.count ? "—" : (item.partial ? "≥" : "") + fmt.num(item.count);
  const short = new Intl.DateTimeFormat(fmt.tag, { day: "numeric", month: "short", timeZone: "UTC" });
  const weekday = new Intl.DateTimeFormat(fmt.tag, { weekday: "short", timeZone: "UTC" });
  const date = (key: string) => short.format(Date.parse(key));
  const range = short.formatRange(Date.parse(start), Date.parse(end));
  const dayLabel = (d: DayCount) => date(d.date) + " · " + t("weekly.commits") + " " + count(d);

  useEffect(() => {
    if (sample) return;
    const update = () => setToday(utcDay(Date.now()));
    const timer = window.setTimeout(update, DAY_MS - Date.now() % DAY_MS + 100);
    window.addEventListener("focus", update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", update);
    };
  }, [today, sample]);

  function select(date: string) {
    setSelected((last) => last === date ? "" : date);
    setExpanded(false);
  }

  return (
    <section className="weekly" aria-label={t("weekly.title")}>
      <div className="card week-hero">
        <div className="week-lead">
          <div className="week-date">
            <CalendarRange size={16} />
            <h2>{t("weekly.period")}</h2>
            <span>{range} · UTC</span>
          </div>
          <div className="week-total">
            <b>{count(current)}</b> {t("weekly.commits")}
          </div>
          <div className="week-comparison">
            {delta !== null && <strong data-direction={Math.sign(delta)}>{signed(delta, fmt.num)}</strong>}
            {t("weekly.previous")} · {count(previous)}
          </div>
          <dl className="week-facts">
            <div><dt><CalendarDays size={14} />{t("weekly.days")}</dt>
              <dd>{count({ count: current.activeDays, partial: current.partial && current.activeDays < 7 })}</dd>
            </div>
            <div><dt><FolderGit2 size={14} />{t("weekly.projects")}</dt>
              <dd>{count({ count: projects.length, partial: current.partial && projects.length < repos.length })}</dd>
            </div>
            <div><dt><BookPlus size={14} />{t("weekly.new")}</dt>
              <dd>{asOf < end && !current.created ? "—" : (asOf < end ? "≥" : "") + fmt.num(current.created)}</dd>
            </div>
          </dl>
        </div>
        <div className="week-chart">
          <div className="week-key">
            <span>{t("weekly.period")}</span><span>{t("weekly.previous")}</span>
          </div>
          <div className="week-bars" role="group" aria-label={t("weekly.pick")}>
            {days.map((d, i) => {
              const prior = priorDays[i];
              const label = dayLabel(d) + " · " + dayLabel(prior);
              return (
                <button key={d.date} aria-label={label} title={label} aria-pressed={day === i}
                  onClick={() => select(d.date)}>
                  <b>{count(d)}</b>
                  <span className="week-pair" aria-hidden>
                    {[prior, d].map((bar) => (
                      <i key={bar.date} data-unknown={bar.partial && !bar.count}
                        style={{ height: bar.count ? Math.max(4, 100 * bar.count / max) + "%" : undefined }} />
                    ))}
                  </span>
                  <span>{weekday.format(Date.parse(d.date))}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="week-meta note">
        <span>{t("weekly.scope")}{excluded > 0 && " · " + t("weekly.excluded").replace("{n}", fmt.num(excluded))}</span>
        {!sample && analyzedAt && <span>{t("weekly.asOf")} {new Date(analyzedAt).toLocaleString(fmt.tag,
          { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</span>}
      </div>
      {(current.partial || previous.partial) && (
        <p className="week-warning" role="status">{t("weekly.partial")}</p>
      )}

      <section className="card week-projects">
        <header>
          <h3>{day < 0 ? t("weekly.breakdown") : date(selected)} <span className="counter">{visible.length}</span></h3>
          {day < 0 ? <p className="note">{t("weekly.pick")}</p> : (
            <button className="btn btn-soft btn-sm" onClick={() => select("")}>
              {t("weekly.reset")} <X size={14} />
            </button>
          )}
        </header>
        {visible.length ? (
          <>
            <div className="week-line week-head">
              <span>{t("weekly.repo")}</span>
              <div className="week-cells">{days.map((d) => <span key={d.date}>{Number(d.date.slice(-2))}</span>)}</div>
              <span>{t("weekly.commits")}</span>
              <span>{day < 0 ? t("weekly.change") : t("weekly.priorDay")}</span>
            </div>
            {(expanded ? visible : visible.slice(0, 8)).map((p) => {
              const { repo } = p;
              const entry = day < 0 ? p.current : p.days[day];
              const diff = day < 0 ? p.delta : entry.partial || p.priorDays[day].partial
                ? null : entry.count - p.priorDays[day].count;
              const language = repo.languagePercentages[0]?.name;
              return (
                <div className="week-line week-row" key={repo.name}>
                  <div className="week-name">
                    <i style={{ background: language ? getLanguageColor(language) : "var(--hairline-strong)" }}
                      title={language} />
                    {repo.private && <Lock size={13} aria-label={t("repo.private")} />}
                    {sample ? <strong className="truncate">{repo.name}</strong> : (
                      <a href={`/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo.name)}`}>
                        <strong className="truncate">{repo.name}</strong><ArrowUpRight size={14} />
                      </a>
                    )}
                    {!!entry.created && <small>{t("weekly.created")}</small>}
                  </div>
                  <div className="week-cells">
                    {p.days.map((d, i) => (
                      <button key={d.date} title={dayLabel(d)} aria-label={repo.name + " · " + dayLabel(d)}
                        aria-pressed={day === i} onClick={() => select(d.date)}
                        data-unknown={!d.count && d.partial} data-created={!!d.created}>
                        <i style={{ opacity: d.count ? 0.18 + 0.82 * d.count / max : 0 }} />
                      </button>
                    ))}
                  </div>
                  <b>{count(entry)}</b>
                  <span className="week-delta" data-direction={diff === null ? undefined : Math.sign(diff)}>
                    {diff === null ? "—" : signed(diff, fmt.num)}
                  </span>
                </div>
              );
            })}
            {visible.length > 8 && (
              <button className="btn btn-ghost btn-sm m-4" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {t(expanded ? "weekly.less" : "weekly.more")} <ChevronDown size={14} />
              </button>
            )}
          </>
        ) : (
          <p className="week-empty">{t(!repos.length && excluded ? "weekly.allExcluded"
            : (day < 0 ? current : days[day]).partial ? "weekly.missing" : "weekly.empty")}</p>
        )}
      </section>
      {!sample && <WatchedChanges repos={repos} owner={owner} start={start} />}
    </section>
  );
}

type Change = NonNullable<ReturnType<typeof watchedChange>> & { name: string };

function WatchedChanges({ owner, repos, start }: Pick<Props, "owner" | "repos"> & { start: string }) {
  const { t } = useLocale();
  const fmt = useFormat();
  const [changes, setChanges] = useState<Change[]>([]);
  const [insufficient, setInsufficient] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function read() {
      const ids = new Set((await listWatches()).filter((w) => w.type === "repo").map((w) => w.id));
      const rows: Change[] = [];
      let skipped = 0;
      const now = Date.now();
      for (const repo of repos) {
        if (cancelled) return;
        const id = makeWatchId("repo", owner + "/" + repo.name);
        if (!ids.has(id)) continue;
        const change = watchedChange(await getSnapshots(id), id, start, now);
        if (change) rows.push({ ...change, name: repo.name });
        else skipped++;
      }
      if (!cancelled) {
        setChanges(rows);
        setInsufficient(skipped);
        setFailed(false);
      }
    }
    read().catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [owner, repos, start]);

  if (failed) return <p className="note">{t("weekly.storage")}</p>;
  if (!changes.length && !insufficient) return null;
  const date = new Intl.DateTimeFormat(fmt.tag, {
    timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  return (
    <section className="card week-watches">
      <header><h3>{t("weekly.watch")}</h3><span className="note">{t("weekly.interval")}</span></header>
      {changes.map(({ name, from, to, metrics, release }) => (
        <div className="week-watch" key={name}>
          <div><strong>{name}</strong><p className="note">{date.format(from)} – {date.format(to)} UTC</p></div>
          <div>
            {metrics.map((m) => (
              <span key={m.key}>{t(("metric." + m.key) as TranslationKey)} <b>{signed(m.delta, fmt.num)}</b></span>
            ))}
            {release && <span>{t("weekly.release")} <b>{release}</b></span>}
            {!metrics.length && !release && <span>{t("weekly.noChange")}</span>}
          </div>
        </div>
      ))}
      {!!insufficient && <p className="note">{t("weekly.needChecks").replace("{n}", fmt.num(insufficient))}</p>}
    </section>
  );
}
