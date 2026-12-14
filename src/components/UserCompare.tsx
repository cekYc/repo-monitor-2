"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import Avatar from "./ui/Avatar";
import { Bar } from "./ui/ReportParts";
import { ChevronDown, Download } from "lucide-react";
import { downloadPng } from "@/lib/export-png";
import { useLocale } from "@/components/LocaleProvider";
import {
  calculateDeveloperCharacteristics,
  type DeveloperCharacteristics,
  type TechnicalDomain,
} from "@/lib/comparison";
import type { UserAnalysis } from "@/lib/github";
import type { TranslationKey } from "@/lib/i18n";
import { formatBytes, getLanguageColor } from "@/lib/utils";

interface UserCompareProps {
  userA: UserAnalysis;
  userB: UserAnalysis;
}

interface CharacterMetric {
  label: string;
  valueA: string;
  valueB: string;
  note?: string;
}

interface CharacteristicCardProps {
  title: string;
  description: string;
  insight: string;
  loginA: string;
  loginB: string;
  scoreA: number;
  scoreB: number;
  metrics: CharacterMetric[];
  signalLabel: string;
  children?: ReactNode;
}

type Translate = (key: TranslationKey) => string;

const DOMAIN_COLORS: Record<TechnicalDomain, string> = {
  systems: "#0891b2",
  web: "#f16651",
  data: "#f59e0b",
  other: "#a1a1aa",
};

function fillTemplate(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, value),
    template,
  );
}

function formatNumber(value: number, locale: "tr" | "en", digits = 1): string {
  return new Intl.NumberFormat(locale === "tr" ? "tr-TR" : "en-US", {
    maximumFractionDigits: digits,
  }).format(value);
}

function formatCompact(value: number, locale: "tr" | "en"): string {
  return new Intl.NumberFormat(locale === "tr" ? "tr-TR" : "en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function formatPercent(value: number, locale: "tr" | "en"): string {
  return `${formatNumber(value, locale)}%`;
}

function formatDuration(days: number, locale: "tr" | "en"): string {
  if (days >= 365) {
    return `${formatNumber(days / 365, locale)} ${locale === "tr" ? "yıl" : "yr"}`;
  }
  if (days >= 30) {
    return `${formatNumber(days / 30, locale)} ${locale === "tr" ? "ay" : "mo"}`;
  }
  return `${formatNumber(days, locale, 0)} ${locale === "tr" ? "gün" : "days"}`;
}

function getTraitLabels(characteristics: DeveloperCharacteristics, t: Translate): string[] {
  const breadth =
    characteristics.breadth.score >= 70
      ? t("compare.trait.breadthHigh")
      : characteristics.breadth.score >= 40
        ? t("compare.trait.breadthMid")
        : t("compare.trait.breadthLow");
  const depth =
    characteristics.depth.score >= 65
      ? t("compare.trait.depthHigh")
      : characteristics.depth.score >= 35
        ? t("compare.trait.depthMid")
        : t("compare.trait.depthLow");
  const community =
    characteristics.community.score >= 65
      ? t("compare.trait.communityHigh")
      : characteristics.community.score >= 30
        ? t("compare.trait.communityMid")
        : t("compare.trait.communityLow");
  const focus =
    characteristics.focus.score >= 80
      ? t("compare.trait.focusHigh")
      : characteristics.focus.score >= 60
        ? t("compare.trait.focusMid")
        : t("compare.trait.focusLow");
  return [breadth, depth, community, focus];
}

function getDimensionInsight(
  scoreA: number,
  scoreB: number,
  loginA: string,
  loginB: string,
  similarKey: TranslationKey,
  moreKey: TranslationKey,
  t: Translate,
): string {
  if (Math.abs(scoreA - scoreB) < 8) return t(similarKey);
  const user = scoreA > scoreB ? `@${loginA}` : `@${loginB}`;
  const other = scoreA > scoreB ? `@${loginB}` : `@${loginA}`;
  return fillTemplate(t(moreKey), { user, other });
}
function Dimension({
  title,
  description,
  insight,
  loginA,
  loginB,
  scoreA,
  scoreB,
  metrics,
  signalLabel,
  children,
}: CharacteristicCardProps) {
  return (
    <details className="dimension">
      <summary>
        <div>
          <h4>{title}</h4>
          <p className="note">{insight}</p>
        </div>
        <div className="pair-bars" title={signalLabel}>
          {[scoreA, scoreB].map((score, i) => (
            <div key={i}>
              <span className="sr-only">{i ? loginB : loginA}</span>
              <Bar value={score} color={i ? "#478ddb" : "var(--line)"} />
              <b>{score}</b>
            </div>
          ))}
        </div>
        <ChevronDown size={17} />
      </summary>
      <div className="dimension-more">
        <p className="t-small text-muted mb-4">{description}</p>
        <div className="metric-pair">
          <span>{signalLabel}</span>
          <b>@{loginA}</b>
          <b>@{loginB}</b>
        </div>
        {metrics.map((m) => (
          <div className="metric-pair" key={m.label}>
            <div>
              {m.label}
              {m.note && <p className="note mt-1">{m.note}</p>}
            </div>
            <strong>{m.valueA}</strong>
            <strong>{m.valueB}</strong>
          </div>
        ))}
        {children}
      </div>
    </details>
  );
}
function DomainDistribution({
  loginA,
  loginB,
  distributionA,
  distributionB,
  t,
}: {
  loginA: string;
  loginB: string;
  distributionA: Record<TechnicalDomain, number>;
  distributionB: Record<TechnicalDomain, number>;
  t: Translate;
}) {
  const domains: TechnicalDomain[] = ["systems", "web", "data", "other"];
  return (
    <div className="mt-4 border-t border-hairline pt-4">
      <p className="mb-3 text-[11px] font-medium text-muted">{t("compare.metric.domainMix")}</p>
      <div className="space-y-3">
        {[
          { login: loginA, distribution: distributionA },
          { login: loginB, distribution: distributionB },
        ].map(({ login, distribution }, index) => (
          <div key={index}>
            <div className="mb-1 flex items-center justify-between text-[10px] text-faint">
              <span>@{login}</span>
              <span className="tnum">
                S {Math.round(distribution.systems)} · W {Math.round(distribution.web)} · D{" "}
                {Math.round(distribution.data)}
              </span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-panel">
              {domains.map((domain) => (
                <span
                  key={domain}
                  style={{
                    width: `${distribution[domain]}%`,
                    backgroundColor: DOMAIN_COLORS[domain],
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5">
        {domains.map((domain) => (
          <span key={domain} className="inline-flex items-center gap-1.5 text-[10px] text-faint">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: DOMAIN_COLORS[domain] }} />
            {t(`compare.metric.${domain}` as TranslationKey)}
          </span>
        ))}
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-faint">{t("compare.metric.domainMixNote")}</p>
    </div>
  );
}

export default function UserCompare({ userA, userB }: UserCompareProps) {
  const { t, locale } = useLocale();
  const compareRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const characteristicsA = calculateDeveloperCharacteristics(userA);
  const characteristicsB = calculateDeveloperCharacteristics(userB);
  const loginA = userA.user.login;
  const loginB = userB.user.login;
  const [failed, setFailed] = useState(false);
  const tr = locale === "tr";
  const handleExportPng = useCallback(async () => {
    const el = compareRef.current;
    if (!el) return;
    const closed = Array.from(el.querySelectorAll<HTMLDetailsElement>("details:not([open])"));
    setExporting(true);
    setFailed(false);
    try {
      closed.forEach((d) => (d.open = true));
      await downloadPng(el, "compare-" + loginA + "-vs-" + loginB);
    } catch {
      setFailed(true);
    } finally {
      closed.forEach((d) => (d.open = false));
      setExporting(false);
    }
  }, [loginA, loginB]);
  const langsA = new Set(userA.overallLanguages.map((language) => language.name));
  const langsB = new Set(userB.overallLanguages.map((language) => language.name));
  const shared = [...langsA].filter((language) => langsB.has(language));
  const uniqueA = [...langsA].filter((language) => !langsB.has(language));
  const uniqueB = [...langsB].filter((language) => !langsA.has(language));
  const allLanguages = new Set([...langsA, ...langsB]);
  const languageChartData = [...allLanguages]
    .map((language) => ({
      name: language,
      userA: userA.overallLanguages.find((item) => item.name === language)?.value ?? 0,
      userB: userB.overallLanguages.find((item) => item.name === language)?.value ?? 0,
    }))
    .sort((a, b) => Math.max(b.userA, b.userB) - Math.max(a.userA, a.userB))
    .slice(0, 15);

  const radarData = [
    {
      dimension: t("compare.dimension.breadth"),
      userA: characteristicsA.breadth.score,
      userB: characteristicsB.breadth.score,
    },
    {
      dimension: t("compare.dimension.depth"),
      userA: characteristicsA.depth.score,
      userB: characteristicsB.depth.score,
    },
    {
      dimension: t("compare.dimension.community"),
      userA: characteristicsA.community.score,
      userB: characteristicsB.community.score,
    },
    {
      dimension: t("compare.dimension.focus"),
      userA: characteristicsA.focus.score,
      userB: characteristicsB.focus.score,
    },
  ];

  const insights = {
    breadth: getDimensionInsight(
      characteristicsA.breadth.score,
      characteristicsB.breadth.score,
      loginA,
      loginB,
      "compare.insight.breadthSimilar",
      "compare.insight.breadthMore",
      t,
    ),
    depth: getDimensionInsight(
      characteristicsA.depth.score,
      characteristicsB.depth.score,
      loginA,
      loginB,
      "compare.insight.depthSimilar",
      "compare.insight.depthMore",
      t,
    ),
    community: getDimensionInsight(
      characteristicsA.community.score,
      characteristicsB.community.score,
      loginA,
      loginB,
      "compare.insight.communitySimilar",
      "compare.insight.communityMore",
      t,
    ),
    focus: getDimensionInsight(
      characteristicsA.focus.score,
      characteristicsB.focus.score,
      loginA,
      loginB,
      "compare.insight.focusSimilar",
      "compare.insight.focusMore",
      t,
    ),
  };

  const tooltipStyle = {
    borderRadius: "12px",
    border: "1px solid var(--hairline)",
    backgroundColor: "var(--surface)",
    color: "var(--fg)",
    boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
  };

  return (
    <div className="compare-results space-y-4" ref={compareRef}>
      <div className="duo vs-top">
        <section className="card pad flow-panel">
          <div className="panel-heading flex-wrap">
            <h3>{tr ? "Yan yana" : "Side by side"}</h3>
            <button
              data-no-export
              disabled={exporting}
              onClick={handleExportPng}
              className="btn btn-ghost btn-sm"
            >
              <Download size={14} />
              {exporting ? t("stats.exporting") : t("compare.exportPng")}
            </button>
          </div>
          {failed && <p role="alert">{t("error.generic")}</p>}
          <div className="vs-people">
            {[userA, userB].map(({ user }, i) => (
              <a key={i} href={user.html_url} rel="noreferrer" target="_blank">
                <Avatar src={user.avatar_url} label={user.login} size={42} />
                <div className="min-w-0">
                  <strong className="block truncate">{user.name || user.login}</strong>
                  <span className="note block truncate">@{user.login}</span>
                </div>
              </a>
            ))}
          </div>
          <div className="duels">
            {(
              [
                [t("compare.totalRepos"), userA.totalRepos, userB.totalRepos],
                [t("compare.totalCode"), userA.totalBytes, userB.totalBytes],
                [t("compare.metric.followers"), userA.user.followers, userB.user.followers],
                [t("visibility.languages"), langsA.size, langsB.size],
              ] as const
            ).map(([key, a, b], i) => (
              <div key={key}>
                <b>{i === 1 ? formatBytes(a) : formatCompact(a, locale)}</b>
                <span>{key}</span>
                <b>{i === 1 ? formatBytes(b) : formatCompact(b, locale)}</b>
                <div aria-hidden>
                  <i style={{ width: (a + b ? (a / (a + b)) * 100 : 50) + "%" }} />
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="card pad flow-panel">
          <h3>{t("compare.character.mapTitle")}</h3>
          <div className="vs-radar">
            {" "}
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} outerRadius="63%">
                <PolarGrid stroke="var(--hairline-strong)" />
                <PolarAngleAxis dataKey="dimension" tick={{ fill: "var(--muted)", fontSize: 11 }} />
                <PolarRadiusAxis angle={45} domain={[0, 100]} tick={false} axisLine={false} />
                <Radar
                  isAnimationActive={false}
                  name={loginA}
                  dataKey="userA"
                  stroke="#f16651"
                  fill="#f16651"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Radar
                  isAnimationActive={false}
                  name={loginB}
                  dataKey="userB"
                  stroke="#478ddb"
                  fill="#478ddb"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Tooltip contentStyle={tooltipStyle} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
          <div className="vs-labels">
            <span>@{loginA}</span>
            <span>@{loginB}</span>
          </div>
        </section>
      </div>
      <section className="card pad">
        <div className="panel-heading flex-wrap">
          <h3>{t("compare.character.title")}</h3>
          <div className="vs-labels">
            <span>@{loginA}</span>
            <span>@{loginB}</span>
          </div>
        </div>
        <div className="trait-pair">
          {[characteristicsA, characteristicsB].map((ch, i) => (
            <p key={i}>
              <b>@{i ? loginB : loginA}</b> · {getTraitLabels(ch, t).join(" · ")}
            </p>
          ))}
        </div>
        <Dimension
          title={t("compare.dimension.breadth")}
          description={t("compare.dimension.breadthDesc")}
          insight={insights.breadth}
          loginA={loginA}
          loginB={loginB}
          scoreA={characteristicsA.breadth.score}
          scoreB={characteristicsB.breadth.score}
          signalLabel={t("compare.character.signal")}
          metrics={[
            {
              label: t("compare.metric.languageDiversity"),
              valueA: `${formatNumber(characteristicsA.breadth.effectiveLanguages, locale)} / ${characteristicsA.breadth.languageCount}`,
              valueB: `${formatNumber(characteristicsB.breadth.effectiveLanguages, locale)} / ${characteristicsB.breadth.languageCount}`,
              note: t("compare.metric.effectiveLanguages"),
            },
            {
              label: t("compare.metric.ecosystemDiversity"),
              valueA: `${characteristicsA.breadth.ecosystemDiversity}`,
              valueB: `${characteristicsB.breadth.ecosystemDiversity}`,
              note: t("compare.metric.activeEcosystems"),
            },
          ]}
        >
          <DomainDistribution
            loginA={loginA}
            loginB={loginB}
            distributionA={characteristicsA.breadth.domainDistribution}
            distributionB={characteristicsB.breadth.domainDistribution}
            t={t}
          />
        </Dimension>

        <Dimension
          title={t("compare.dimension.depth")}
          description={t("compare.dimension.depthDesc")}
          insight={insights.depth}
          loginA={loginA}
          loginB={loginB}
          scoreA={characteristicsA.depth.score}
          scoreB={characteristicsB.depth.score}
          signalLabel={t("compare.character.signal")}
          metrics={[
            {
              label: t("compare.metric.codePerRepo"),
              valueA: formatBytes(characteristicsA.depth.codePerRepo),
              valueB: formatBytes(characteristicsB.depth.codePerRepo),
            },
            {
              label: t("compare.metric.activeDevelopment"),
              valueA: formatDuration(characteristicsA.depth.activeDevelopmentDays, locale),
              valueB: formatDuration(characteristicsB.depth.activeDevelopmentDays, locale),
              note: t("compare.metric.activeDevelopmentNote"),
            },
            {
              label: t("compare.metric.commitSpan"),
              valueA: formatDuration(characteristicsA.depth.commitSpanDays, locale),
              valueB: formatDuration(characteristicsB.depth.commitSpanDays, locale),
            },
            {
              label: t("compare.metric.longTermRevisit"),
              valueA: formatPercent(characteristicsA.depth.longTermRevisitRate, locale),
              valueB: formatPercent(characteristicsB.depth.longTermRevisitRate, locale),
            },
            {
              label: t("compare.metric.historyCoverage"),
              valueA: formatPercent(characteristicsA.depth.historyCoverage, locale),
              valueB: formatPercent(characteristicsB.depth.historyCoverage, locale),
              note: t("compare.metric.commitNote"),
            },
          ]}
        />

        <Dimension
          title={t("compare.dimension.community")}
          description={t("compare.dimension.communityDesc")}
          insight={insights.community}
          loginA={loginA}
          loginB={loginB}
          scoreA={characteristicsA.community.score}
          scoreB={characteristicsB.community.score}
          signalLabel={t("compare.character.signal")}
          metrics={[
            {
              label: t("compare.metric.starsPerRepo"),
              valueA: formatNumber(characteristicsA.community.starsPerRepo, locale),
              valueB: formatNumber(characteristicsB.community.starsPerRepo, locale),
            },
            {
              label: t("compare.metric.forksPerRepo"),
              valueA: formatNumber(characteristicsA.community.forksPerRepo, locale),
              valueB: formatNumber(characteristicsB.community.forksPerRepo, locale),
            },
            {
              label: t("compare.metric.followers"),
              valueA: formatCompact(characteristicsA.community.followers, locale),
              valueB: formatCompact(characteristicsB.community.followers, locale),
            },
            {
              label: t("compare.metric.externalAdoption"),
              valueA: formatPercent(characteristicsA.community.externalAdoptionRate, locale),
              valueB: formatPercent(characteristicsB.community.externalAdoptionRate, locale),
              note: t("compare.metric.externalAdoptionNote"),
            },
          ]}
        />

        <Dimension
          title={t("compare.dimension.focus")}
          description={t("compare.dimension.focusDesc")}
          insight={insights.focus}
          loginA={loginA}
          loginB={loginB}
          scoreA={characteristicsA.focus.score}
          scoreB={characteristicsB.focus.score}
          signalLabel={t("compare.character.signal")}
          metrics={[
            {
              label: t("compare.metric.top1Share"),
              valueA: formatPercent(characteristicsA.focus.top1Share, locale),
              valueB: formatPercent(characteristicsB.focus.top1Share, locale),
            },
            {
              label: t("compare.metric.top3Share"),
              valueA: formatPercent(characteristicsA.focus.top3Share, locale),
              valueB: formatPercent(characteristicsB.focus.top3Share, locale),
            },
            {
              label: t("compare.metric.coreLanguages"),
              valueA:
                characteristicsA.focus.topLanguages.map((language) => language.name).join(" · ") || "—",
              valueB:
                characteristicsB.focus.topLanguages.map((language) => language.name).join(" · ") || "—",
            },
          ]}
        />
      </section>
      <section className="card pad flow-panel">
        <div className="panel-heading flex-wrap">
          <h3>{t("compare.langDistribution")}</h3>
          <div className="vs-labels">
            <span>@{loginA}</span>
            <span>@{loginB}</span>
          </div>
        </div>
        <div className="duo">
          <div className="langs-vs">
            {languageChartData.map(({ name, userA: a, userB: b }) => (
              <div key={name}>
                <span className="truncate">{name}</span>
                <div className="pair-bars">
                  {[a, b].map((v, i) => (
                    <div key={i}>
                      <Bar value={v} color={i ? "#478ddb" : "var(--line)"} />
                      <b>{formatPercent(v, locale)}</b>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="lang-groups">
            {(
              [
                [t("compare.sharedLangs"), shared],
                ["@" + loginA + " · " + t("compare.uniqueLangs"), uniqueA],
                ["@" + loginB + " · " + t("compare.uniqueLangs"), uniqueB],
              ] as const
            ).map(([title, names], i) => (
              <div key={i}>
                <h4>
                  {title} ({names.length})
                </h4>
                <div className="flex gap-x-4 gap-y-2 flex-wrap mt-3">
                  {names.length
                    ? names.map((name, j) => (
                        <span className="row-lang gap-1.5 t-small text-muted" key={name}>
                          <i style={{ background: getLanguageColor(name, j) }} />
                          {name}
                        </span>
                      ))
                    : "—"}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
