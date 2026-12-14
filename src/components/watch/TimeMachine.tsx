"use client";

import { useState, type ReactNode } from "react";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, History, Star } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "@/components/useFormat";
import type { TranslationKey } from "@/lib/i18n";
import { getLanguageColor } from "@/lib/utils";
import {
  computeDiff, differentScope, MAX_SNAPSHOTS_PER_ITEM,
  type Snapshot, type WatchItem,
} from "@/lib/watchlist";

interface Props {
  watch: WatchItem;
  snapshots: Snapshot[];
  children: ReactNode;
}

export default function TimeMachine({ watch, snapshots, children }: Props) {
  const { t } = useLocale();
  const fmt = useFormat();
  // Keys survive a new check even when the oldest snapshot rolls off the list.
  const [selected, setSelected] = useState<number>();
  const latest = snapshots.at(-1);
  const earlier = snapshots.slice(0, -1);
  const selection = earlier.findIndex((s) => s.id === selected);
  const index = selection >= 0 ? selection : Math.max(0,
    earlier.findIndex((s) => latest && !differentScope(s, latest)),
  );
  const start = earlier[index];
  const checkedToday = latest && new Date(latest.timestamp).toDateString() === new Date().toDateString();
  const date = new Intl.DateTimeFormat(fmt.tag, { dateStyle: "medium", timeStyle: "medium" });
  const stamp = (s: Snapshot) => date.format(s.timestamp);
  const stars = snapshots.map(({ data }) => "stars" in data ? data.stars : data.totalStars);
  const maxStars = Math.max(1, ...stars);
  const sameScope = latest && !snapshots.some((s) => differentScope(s, latest));

  return (
    <section className="time-machine" aria-label={t("time.title") + " · " + watch.label}>
      {latest && start ? (
        <>
          <div className="time-range">
            <div className="time-picker">
              <label>
                <span>{t("time.compareFrom")}</span>
                <select value={start.id} onChange={(event) => setSelected(Number(event.target.value))}>
                  {earlier.map((s, i) => (
                    <option key={s.id} value={s.id}>{stamp(s)} · #{i + 1}</option>
                  ))}
                </select>
              </label>
              <button className="tool" aria-label={t("time.older")} disabled={index <= 0}
                onClick={() => setSelected(earlier[index - 1].id)}>
                <ChevronLeft size={16} />
              </button>
              <button className="tool" aria-label={t("time.newer")} disabled={start === earlier.at(-1)}
                onClick={() => setSelected(earlier[index + 1].id)}>
                <ChevronRight size={16} />
              </button>
            </div>
            <ArrowRight size={17} aria-hidden />
            <div className="time-latest">
              <span>{t(checkedToday ? "time.today" : "time.latest")}</span>
              <time dateTime={new Date(latest.timestamp).toISOString()}>{stamp(latest)}</time>
            </div>
            <span className="time-count"><History size={14} />{snapshots.length} {t("watch.snapshots")}</span>
          </div>
          {selected !== undefined && selection < 0 && <p className="time-note" role="status">{t("time.pruned")}</p>}
          {!checkedToday && (
            <p className="time-note">{t("time.stale")}</p>
          )}
          {snapshots.length > 3 && sameScope && (
            <figure className="time-series">
              <figcaption><Star size={14} />{t("time.stars")}</figcaption>
              <div className="time-bars">
                {snapshots.map((s, i) => (
                  <button key={s.id} type="button" tabIndex={-1}
                    aria-label={stamp(s) + " · " + fmt.num(stars[i]) + " " + t("metric.stars")}
                    title={stamp(s) + " · " + fmt.num(stars[i]) + " " + t("metric.stars")}
                    disabled={s === latest} aria-pressed={s === start}
                    onClick={() => setSelected(s.id)}>
                    <span style={{ height: (100 * stars[i]) / maxStars + "%" }} />
                  </button>
                ))}
              </div>
            </figure>
          )}
          <div aria-live="polite">
            {differentScope(start, latest) ? (
              <p className="time-note">{t("time.scopeChanged")}</p>
            ) : (
              <Comparison start={start} latest={latest} />
            )}
          </div>
        </>
      ) : (
        <div className="time-empty">
          <CalendarDays size={20} />
          <div>
            {latest && <strong>{stamp(latest)}</strong>}
            <p>{t(latest ? "time.oneRecord" : "watch.noBaseline")}</p>
          </div>
        </div>
      )}
      <footer className="time-foot">
        <div>
          <p>
            {t("time.tracked")} <b>{fmt.date(watch.addedAt)}</b>
            {latest && <> · {t("time.earliest")} <b>{fmt.date(snapshots[0].timestamp)}</b></>}
          </p>
          <p>{t("time.retention").replace("{limit}", String(MAX_SNAPSHOTS_PER_ITEM))}</p>
        </div>
        {latest && (
          <details>
            <summary>{t("time.history")} ({snapshots.length})</summary>
            {children}
          </details>
        )}
      </footer>
    </section>
  );
}

function Comparison({ start, latest }: { start: Snapshot; latest: Snapshot }) {
  const { t } = useLocale();
  const fmt = useFormat();
  const diff = computeDiff(start, latest, true);
  const before = start.data;
  const after = latest.data;
  const unknownScope = "repoCount" in before && "repoCount" in after && (!before.analysisScope || !after.analysisScope);
  const percent = (value?: number) => value === undefined ? "—"
    : (value / 100).toLocaleString(fmt.tag, { style: "percent", maximumFractionDigits: 2 });
  const bytes = (n: number) => {
    const step = n === 0 ? 0 : Math.min(4, Math.floor(Math.log(Math.abs(n)) / Math.log(1024)));
    return (n / 1024 ** step).toLocaleString(fmt.tag, { maximumFractionDigits: 2 }) + " " + ["B", "KB", "MB", "GB", "TB"][step];
  };
  const rows = diff.metrics.map((m) => ({
    ...m, label: t(`metric.${m.key}` as TranslationKey),
    format: m.key === "totalBytes" ? bytes : fmt.num,
  }));
  if ("sizeKb" in before && "sizeKb" in after) {
    rows.push({
      key: "sizeKb", label: t("time.size"), format: bytes,
      before: before.sizeKb * 1024, after: after.sizeKb * 1024, delta: (after.sizeKb - before.sizeKb) * 1024,
    });
  }
  const pushed = (value: string) => value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString(fmt.tag, { dateStyle: "medium", timeStyle: "short" }) : "—";

  return (
    <>
      {unknownScope && <p className="time-note">{t("time.scopeUnknown")}</p>}
      <div className="time-comparison">
        <table>
          <thead>
            <tr>
              <th scope="col">{t("time.values")}</th>
              <th scope="col">{t("time.before")}</th>
              <th scope="col">{t("time.latest")}</th>
              <th scope="col">{t("time.delta")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, before, after, delta, format }) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{format(before)}</td>
                <td>{format(after)}</td>
                <td><span className={delta > 0 ? "gain" : delta < 0 ? "loss" : ""}>
                  {delta > 0 ? "+" : ""}{format(delta)}
                </span></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <table className="time-languages">
            <thead>
              <tr>
                <th scope="col">{t("time.languages")}</th>
                <th scope="col">{t("time.before")}</th>
                <th scope="col">{t("time.latest")}</th>
              </tr>
            </thead>
            <tbody>
              {diff.languageShifts.map(({ name, before, after }, i) => {
                const color = getLanguageColor(name, i);
                return (
                  <tr key={name}>
                    <th scope="row"><i style={{ background: color }} />{name}</th>
                    {[before, after].map((value, j) => (
                      <td key={j}>
                        {percent(value)}
                        {value !== undefined && (
                          <span className="time-track"><i style={{ background: color, width: value + "%" }} /></span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="note mt-3">{t(diff.languageShifts.length ? "time.languageHint" : "visibility.noCode")}</p>
          {!!(diff.addedRepos.length || diff.removedRepos.length) && (
            <p className="time-event">
              {t("time.added")} <strong>{diff.addedRepos.length}</strong> · {t("time.removed")} <strong>{diff.removedRepos.length}</strong>
            </p>
          )}
          {"pushedAt" in before && "pushedAt" in after && (
            <>
              {before.latestReleaseTag !== after.latestReleaseTag && (
                <p className="time-event">
                  {t("time.release")} <strong>{before.latestReleaseTag ?? "—"} → {after.latestReleaseTag ?? "—"}</strong>
                </p>
              )}
              {diff.pushed && (
                <p className="time-event">
                  {t("time.pushed")} <strong>{pushed(before.pushedAt)} → {pushed(after.pushedAt)}</strong>
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
