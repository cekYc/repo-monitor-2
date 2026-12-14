"use client";

import { useId, useMemo, useState } from "react";
import {
  Area,
  ComposedChart,
  Bar,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Switch } from "../ui/ReportParts";
import { useLocale } from "@/components/LocaleProvider";
import useFormat from "@/components/useFormat";
import type { DailyActivityEntry } from "@/lib/github";
import type { TranslationKey } from "@/lib/i18n";

type Grain = "day" | "week" | "month";

interface TrendPoint {
  key: string; // YYYY-MM-DD of the bucket's first day
  commits: number;
  added: number;
  deleted: number; // negative: drawn below the zero line
  /** Some commits here only carry a day, so the count is a lower bound. */
  countIsLowerBound: boolean;
  /** Some commits here have no line stats, so the line totals undercount. */
  linesPartial: boolean;
  hasStats?: boolean;
}

const GRAIN_LABEL: Record<Grain, TranslationKey> = {
  day: "daily.trend.grain.day",
  week: "daily.trend.grain.week",
  month: "daily.trend.grain.month",
};

const AXIS_TICK = { fill: "var(--faint)", fontSize: 11 };

const toUtc = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);

/** Long ranges are bucketed so the line shows a shape instead of 600 spikes. */
function pickGrain(first: string, last: string): Grain {
  const spanDays = (toUtc(last).getTime() - toUtc(first).getTime()) / 86_400_000;
  if (spanDays <= 62) return "day";
  if (spanDays <= 370) return "week";
  return "month";
}

function bucketStart(day: string, grain: Grain): string {
  if (grain === "day") return day;
  if (grain === "month") return `${day.slice(0, 7)}-01`;
  const d = toUtc(day);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // back to Monday
  return toDay(d);
}

function nextBucket(key: string, grain: Grain): string {
  const d = toUtc(key);
  if (grain === "day") d.setUTCDate(d.getUTCDate() + 1);
  else if (grain === "week") d.setUTCDate(d.getUTCDate() + 7);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return toDay(d);
}

// Bucket only the dated records. The all-time summary may cover more commits.
export default function ActivityTrendChart({
  days,
  span,
  setSpan,
}: {
  days: DailyActivityEntry[];
  span: number;
  setSpan: (span: number) => void;
}) {
  const id = useId();
  const [metric, setMetric] = useState<"commits" | "lines">("commits");
  const { t, locale } = useLocale();
  const fmt = useFormat();

  const { points, grain, firstDay, lastDay } = useMemo(() => {
    const active = days.filter((d) => d.repoCommits.length > 0);
    if (active.length === 0) {
      return { points: [] as TrendPoint[], grain: "day" as Grain, firstDay: "", lastDay: "" };
    }

    const sorted = active.map((d) => d.date).sort();
    const grain = pickGrain(sorted[0], sorted[sorted.length - 1]);

    const buckets = new Map<string, TrendPoint>();
    for (const day of active) {
      const key = bucketStart(day.date, grain);
      const point = buckets.get(key) ?? {
        key,
        commits: 0,
        added: 0,
        deleted: 0,
        countIsLowerBound: false,
        linesPartial: false,
      };
      for (const rc of day.repoCommits) {
        point.commits += rc.commitCount;
        if (rc.linesKnown) {
          point.hasStats = true;
          point.added += rc.additions;
          point.deleted -= rc.deletions;
        } else {
          point.linesPartial = true;
        }
        if (rc.commits.length === 0 && !rc.linesKnown) point.countIsLowerBound = true;
      }
      buckets.set(key, point);
    }

    // Quiet periods are real zeros: fill them so the line does not bridge gaps.
    const points: TrendPoint[] = [];
    const lastKey = bucketStart(sorted[sorted.length - 1], grain);
    for (let key = bucketStart(sorted[0], grain); key <= lastKey; key = nextBucket(key, grain)) {
      points.push(
        buckets.get(key) ?? {
          key,
          commits: 0,
          added: 0,
          deleted: 0,
          countIsLowerBound: false,
          linesPartial: false,
        },
      );
    }
    return { points, grain, firstDay: sorted[0], lastDay: sorted[sorted.length - 1] };
  }, [days]);

  const dateTag = locale === "tr" ? "tr-TR" : "en-US";
  const compact = useMemo(
    () => new Intl.NumberFormat(fmt.tag, { notation: "compact", maximumFractionDigits: 1 }),
    [fmt.tag],
  );
  const signedCompact = (n: number) => (n < 0 ? `-${compact.format(-n)}` : compact.format(n));

  const formatTick = (key: string) =>
    new Intl.DateTimeFormat(dateTag, {
      ...(grain === "month" ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" }),
      timeZone: "UTC",
    }).format(toUtc(key));

  const formatPeriod = (key: string) => {
    const long = (d: Date, opts: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(dateTag, { ...opts, timeZone: "UTC" }).format(d);
    if (grain === "day") return long(toUtc(key), { day: "numeric", month: "long", year: "numeric" });
    if (grain === "month") return long(toUtc(key), { month: "long", year: "numeric" });
    const end = toUtc(key);
    end.setUTCDate(end.getUTCDate() + 6);
    return `${long(toUtc(key), { day: "numeric", month: "short" })} – ${long(end, {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}`;
  };
  const lines = metric === "lines";
  const hasLines = days.some((d) => d.repoCommits.some((c) => c.linesKnown));
  const series = lines
    ? [
        ["added", "var(--success)"],
        ["deleted", "var(--danger)"],
      ]
    : [["commits", "var(--line)"]];
  const renderTooltip = ({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: readonly { payload: TrendPoint }[];
  }) => {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload;
    return (
      <div className="pop px-3 py-2 min-w-[168px] space-y-1">
        <p className="t-caption text-muted">{formatPeriod(p.key)}</p>
        <TooltipRow
          color="var(--accent)"
          value={`${p.countIsLowerBound ? "≥" : ""}${fmt.num(p.commits)}`}
          label={t("daily.trend.commits")}
        />
        {p.hasStats && (
          <>
            <TooltipRow
              color="var(--chart-add)"
              value={`+${fmt.num(p.added)}`}
              label={t("daily.trend.added")}
            />
            <TooltipRow
              color="var(--chart-del)"
              value={`−${fmt.num(Math.abs(p.deleted))}`}
              label={t("daily.trend.deleted")}
            />
          </>
        )}
        {p.linesPartial && (
          <p className="t-caption text-faint max-w-[200px] pt-0.5">{t("daily.trend.partial")}</p>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="panel-heading rhythm-head">
        <div>
          <h3>{locale === "tr" ? "Aktivite ritmi" : "Activity rhythm"}</h3>
          {firstDay && (
            <span className="note">
              {t(GRAIN_LABEL[grain])} · {fmt.date(firstDay + "T12:00:00Z")}
              {firstDay !== lastDay && " – " + fmt.date(lastDay + "T12:00:00Z")}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            className="span-pick"
            value={span}
            aria-label={locale === "tr" ? "Grafik aralığı" : "Chart range"}
            onChange={(e) => setSpan(+e.target.value)}
          >
            {[30, 60, 365, 0].map((n) => (
              <option key={n} value={n}>
                {n ? n + (locale === "tr" ? " gün" : " days") : locale === "tr" ? "Tümü" : "All"}
              </option>
            ))}
          </select>
          <Switch
            value={metric}
            label={t("daily.trend.title")}
            onChange={setMetric}
            options={[
              ["commits", t("daily.trend.commits")],
              ["lines", locale === "tr" ? "Satırlar" : "Lines"],
            ]}
          />
        </div>
      </div>
      {!points.length || (lines && !hasLines) ? (
        <p className="grow grid place-items-center min-h-28 text-muted">
          {lines ? t("daily.lines.none") : t("daily.empty.title")}
        </p>
      ) : (
        <div className="rhythm-chart">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <ComposedChart
              stackOffset="sign"
              data={
                lines
                  ? points.map((p) =>
                      p.commits && !p.hasStats ? { ...p, added: null, deleted: null } : p,
                    )
                  : points
              }
              margin={{ top: 8, right: 12, bottom: 0, left: -20 }}
            >
              <defs>
                {series.map(([key, color]) => (
                  <linearGradient
                    key={key}
                    id={id + key}
                    x1="0"
                    y1={key === "deleted" ? 1 : 0}
                    x2="0"
                    y2={key === "deleted" ? 0 : 1}
                  >
                    <stop offset="0%" stopColor={color} stopOpacity={0.31} />
                    <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid vertical={false} stroke="var(--hairline)" strokeDasharray="3 4" />
              <XAxis
                axisLine={false}
                tickLine={false}
                tickMargin={8}
                minTickGap={23}
                dataKey="key"
                tickFormatter={formatTick}
                tick={AXIS_TICK}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={AXIS_TICK}
                tickFormatter={signedCompact}
                allowDecimals={false}
                tickCount={4}
              />
              <Tooltip
                cursor={{ stroke: "var(--hairline-strong)" }}
                content={renderTooltip}
                isAnimationActive={false}
              />
              {lines && <ReferenceLine y={0} stroke="var(--hairline-strong)" />}
              {series.map(([key, color]) =>
                lines ? (
                  <Bar
                    key={key}
                    dataKey={key}
                    stackId="lines"
                    isAnimationActive={false}
                    maxBarSize={18}
                    fill={color}
                    radius={key === "added" ? [4, 4, 0, 0] : [0, 0, 4, 4]}
                  />
                ) : (
                  <Area
                    key={key}
                    type="monotone"
                    dataKey={key}
                    stroke={color}
                    strokeWidth={2.5}
                    isAnimationActive={false}
                    fill={"url(#" + id + key + ")"}
                    dot={points.length === 1 ? { r: 2.5, strokeWidth: 1 } : false}
                    activeDot={{ r: 5 }}
                  />
                ),
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </>
  );
}
/** Value first and strong, series name after: the reader already knows the
 *  series and came for the number. */
function TooltipRow({ color, value, label }: { color: string; value: string; label: string }) {
  return (
    <p className="flex items-center gap-2 t-caption">
      <span className="w-3 h-0.5 rounded-full shrink-0" style={{ background: color }} aria-hidden />
      <span className="text-fg font-semibold tnum">{value}</span>
      <span className="text-muted">{label}</span>
    </p>
  );
}
