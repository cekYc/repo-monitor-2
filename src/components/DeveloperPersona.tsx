"use client";

import { useState, useCallback } from "react";
import {
  Moon,
  Sunrise,
  CalendarDays,
  Globe,
  Flame,
  Recycle,
  UserRound,
  Clock3,
  GitCommitHorizontal,
  Medal,
  type LucideIcon,
} from "lucide-react";
import { tokenHeaders } from "@/lib/token";
import { useLocale } from "@/components/LocaleProvider";
import { Figures, Bar as Meter } from "./ui/ReportParts";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

interface Badge {
  id: string;
  earned: boolean;
  value?: string;
}

interface PersonaResult {
  username: string;
  commitHours: number[];
  commitDays: number[];
  badges: Badge[];
  peakHour: number;
  peakDay: number;
  totalCommits: number;
  languageCount: number;
  longestStreak: number;
}

interface DeveloperPersonaProps {
  username: string;
}

const badgeIcons: Record<string, LucideIcon> = {
  nightOwl: Moon,
  earlyBird: Sunrise,
  weekendWarrior: CalendarDays,
  polyglot: Globe,
  streaker: Flame,
  refactorMaster: Recycle,
};

export default function DeveloperPersona({ username }: DeveloperPersonaProps) {
  const { t, locale } = useLocale();
  const [data, setData] = useState<PersonaResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const DAY_NAMES_TR = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  const DAY_NAMES_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayNames = locale === "tr" ? DAY_NAMES_TR : DAY_NAMES_EN;

  const fetchPersona = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({ username });
      const res = await fetch(`/api/persona?${params}`, { headers: tokenHeaders() });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Error");
      }
      const result: PersonaResult = await res.json();
      setData(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [username]);

  // Build chart data
  const hourChartData = data
    ? data.commitHours.map((count, hour) => ({
        hour: `${hour.toString().padStart(2, "0")}:00`,
        commits: count,
      }))
    : [];
  const tr = locale === "tr";
  const hour = (n: number) => String(n).padStart(2, "0") + ":00";
  if (!data)
    return (
      <section className="card pad action-intro persona-start">
        <span className="mark violet">
          <UserRound size={26} />
        </span>
        <div>
          <h3 className="studio-title">{t("persona.title")}</h3>
          <p className="text-muted t-small mt-1">
            {tr
              ? "Commit saatlerini, en aktif günleri ve kazanılan rozetleri incele."
              : "Explore commit times, peak days and earned badges."}
          </p>
          <div className="criteria">
            {[Moon, Sunrise, CalendarDays, Globe, Flame, Recycle].map((Icon, i) => (
              <span className="mark" key={i}>
                <Icon size={16} />
              </span>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-danger mt-3">
              {error}
            </p>
          )}
        </div>
        <button className="btn btn-primary" onClick={fetchPersona} disabled={loading}>
          {loading
            ? t("persona.loading")
            : error
              ? t("action.retry")
              : tr
                ? "Personayı göster"
                : "Show persona"}
        </button>
      </section>
    );
  if (!data.totalCommits) return <p className="card pad">{t("persona.noData")}</p>;
  const badges = data.badges.filter((b) => b.earned);
  const max = Math.max(...data.commitDays);
  return (
    <>
      <div className="duo">
        <section className="card pad flow-panel">
          <Figures
            items={[
              [Clock3, tr ? "En aktif saat" : "Peak hour", hour(data.peakHour), "#9473de"],
              [CalendarDays, tr ? "En aktif gün" : "Peak day", dayNames[data.peakDay], "var(--line)"],
              [Flame, tr ? "Seri (gün)" : "Streak (days)", data.longestStreak, "#e59d15"],
              [
                GitCommitHorizontal,
                "Commit",
                data.totalCommits.toLocaleString(locale),
                "var(--success)",
              ],
            ]}
          />
          <div className="panel-heading">
            <h3>{tr ? "Saatlere göre commit" : "Commits by hour"}</h3>
            <span className="note">UTC</span>
          </div>
          <div className="grow min-h-44">
            <ResponsiveContainer height={184} width="100%" minWidth={0}>
              <BarChart data={hourChartData} margin={{ left: -26, right: 6 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="var(--hairline)" />
                <XAxis
                  dataKey="hour"
                  interval={3}
                  fontSize={11}
                  tickLine={false}
                  tick={{ fill: "var(--faint)" }}
                  axisLine={false}
                />
                <YAxis
                  fontSize={11}
                  tick={{ fill: "var(--faint)" }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={{ fill: "var(--panel)" }}
                  contentStyle={{
                    background: "var(--surface)",
                    borderColor: "var(--hairline)",
                    borderRadius: 10,
                  }}
                />
                <Bar
                  dataKey="commits"
                  name="Commit"
                  fill="var(--line)"
                  radius={[5, 5, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card pad flow-panel">
          <h3>{tr ? "Haftanın ritmi" : "Weekly rhythm"}</h3>
          <div className="ranking days-bars">
            {[1, 2, 3, 4, 5, 6, 0].map((index) => (
              <div key={index}>
                <span>{dayNames[index]}</span>
                <Meter
                  value={data.commitDays[index]}
                  max={max}
                  color={index === data.peakDay ? "var(--line)" : "#9875e0"}
                />
                <b>{data.commitDays[index]}</b>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="card pad">
        <div className="panel-heading">
          <h3>
            <Medal size={18} className="text-warning" />
            {t("persona.badges")} <span className="counter">{badges.length}</span>
          </h3>
          <span className="note">
            {data.languageCount} {tr ? "dil" : "languages"}
          </span>
        </div>
        <div className="honours">
          {badges.map((b, i) => {
            const Icon = badgeIcons[b.id] ?? UserRound;
            return (
              <div key={b.id}>
                <span className={"mark " + ["violet", "gold", "mint", ""][i % 4]}>
                  <Icon size={19} />
                </span>
                <div>
                  <b>{t(("persona." + b.id) as Parameters<typeof t>[0])}</b>
                  <p className="note">{t(("persona." + b.id + "Desc") as Parameters<typeof t>[0])}</p>
                </div>
                <strong>{b.value}</strong>
              </div>
            );
          })}
        </div>
        {!badges.length && (
          <p className="note mt-4">{tr ? "Henüz kazanılmış rozet yok." : "No badges earned yet."}</p>
        )}
      </section>
    </>
  );
}
