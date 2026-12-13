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
  type LucideIcon,
} from "lucide-react";
import { tokenHeaders } from "@/lib/token";
import { useLocale } from "@/components/LocaleProvider";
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

  const dayChartData = data
    ? data.commitDays.map((count, i) => ({
        day: dayNames[i],
        commits: count,
      }))
    : [];

  const earnedBadges = data?.badges.filter((b) => b.earned) || [];

  return (
    <div className="bg-surface rounded-2xl border border-hairline overflow-hidden">
      <div className="p-5 flex flex-wrap items-center gap-4">
        <UserRound className="text-accent" size={30} />
        <div className="min-w-48 flex-1">
          <h2 className="t-title">{t("persona.title")}</h2>
          <p className="t-small text-muted mt-1">
            {locale === "tr"
              ? "Commit saatlerini, en aktif günleri ve kazanılan rozetleri incele."
              : "Explore commit times, peak days and earned badges."}
          </p>
        </div>
        {!data && (
          <button className="btn btn-primary" onClick={fetchPersona} disabled={loading}>
            {loading ? t("persona.loading") : locale === "tr" ? "Personayı göster" : "Show persona"}
          </button>
        )}
      </div>
      {data && (
        <div className="px-5 pb-5 space-y-6 border-t border-hairline">
          {/* Badges */}
          {earnedBadges.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-fg mb-3 mt-4">{t("persona.badges")}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {earnedBadges.map((badge) => {
                  const Icon = badgeIcons[badge.id] ?? UserRound;
                  const nameKey = `persona.${badge.id}` as Parameters<typeof t>[0];
                  const descKey = `persona.${badge.id}Desc` as Parameters<typeof t>[0];
                  return (
                    <div key={badge.id} className="rounded-xl border border-hairline p-4 bg-panel">
                      <div className="flex items-start gap-3">
                        <Icon size={22} className="text-accent-text" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-fg">{t(nameKey)}</p>
                          <p className="text-xs text-muted mt-0.5">{t(descKey)}</p>
                          {badge.value && (
                            <p className="text-xs font-mono text-accent-text mt-1">{badge.value}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {data.totalCommits === 0 && (
            <p className="text-sm text-gray-400 text-center py-4">{t("persona.noData")}</p>
          )}

          {data.totalCommits > 0 && (
            <>
              {/* Stats Row */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-panel rounded-xl p-3 text-center">
                  <div className="text-base font-semibold text-fg">
                    {`${data.peakHour.toString().padStart(2, "0")}:00`}
                  </div>
                  <div className="text-xs text-muted">{t("persona.productivePeak")}</div>
                </div>
                <div className="bg-panel rounded-xl p-3 text-center">
                  <div className="text-base font-semibold text-fg">{dayNames[data.peakDay]}</div>
                  <div className="text-xs text-muted">{t("persona.activeDays")}</div>
                </div>
                <div className="bg-panel rounded-xl p-3 text-center">
                  <div className="text-base font-semibold text-fg">{data.longestStreak}</div>
                  <div className="text-xs text-muted">
                    {locale === "tr" ? "Seri (gün)" : "Streak (days)"}
                  </div>
                </div>
              </div>

              {/* Commit Hour Distribution */}
              <div>
                <h3 className="text-sm font-semibold text-fg mb-3">{t("persona.commitHours")}</h3>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={hourChartData}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="#e5e7eb"
                        className="dark:opacity-20"
                      />
                      <XAxis dataKey="hour" tick={{ fontSize: 10 }} interval={2} stroke="#9ca3af" />
                      <YAxis tick={{ fontSize: 10 }} stroke="#9ca3af" />
                      <Tooltip
                        contentStyle={{
                          borderRadius: 12,
                          border: "1px solid var(--hairline)",
                          background: "var(--surface)",
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="commits" fill="var(--line)" radius={[4, 4, 0, 0]} name="Commits" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Day Distribution */}
              <div>
                <h3 className="text-sm font-semibold text-fg mb-3">{t("persona.activeDays")}</h3>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dayChartData}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="#e5e7eb"
                        className="dark:opacity-20"
                      />
                      <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#9ca3af" />
                      <YAxis tick={{ fontSize: 10 }} stroke="#9ca3af" />
                      <Tooltip
                        contentStyle={{
                          borderRadius: 12,
                          border: "1px solid var(--hairline)",
                          background: "var(--surface)",
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="commits" fill="#35afa8" radius={[4, 4, 0, 0]} name="Commits" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="px-5 pb-4">
          <p className="text-sm text-red-500">{error}</p>
        </div>
      )}
    </div>
  );
}
