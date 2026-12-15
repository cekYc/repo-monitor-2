"use client";

import { useMemo } from "react";
import type { UserAnalysis } from "@/lib/github";
import { calculateProfileVisibility } from "@/lib/profile-visibility";
import { formatBytes, getLanguageColor } from "@/lib/utils";
import { useLocale } from "@/components/LocaleProvider";
import SegmentBar from "@/components/SegmentBar";

interface ProfileVisibilityProps {
  analysis: UserAnalysis;
}

function LanguageList({
  languages,
  emptyLabel,
}: {
  languages: { name: string; value: number }[];
  emptyLabel: string;
}) {
  if (languages.length === 0) {
    return <span className="text-xs text-faint">{emptyLabel}</span>;
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {languages.slice(0, 5).map((language, index) => (
        <span
          key={language.name}
          className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2 py-1 text-xs text-muted"
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: getLanguageColor(language.name, index) }}
          />
          {language.name}
          <span className="tnum text-faint">{language.value.toFixed(1)}%</span>
        </span>
      ))}
    </div>
  );
}

export default function ProfileVisibility({ analysis }: ProfileVisibilityProps) {
  const { t, locale } = useLocale();
  const metrics = useMemo(() => calculateProfileVisibility(analysis), [analysis]);
  const numberFormat = useMemo(
    () => new Intl.NumberFormat(locale === "tr" ? "tr-TR" : "en-US", { maximumFractionDigits: 1 }),
    [locale],
  );

  if (analysis.analysisScope !== "owner") return null;
  if (analysis.repos.some(r => r.privateMetadata?.languages === null)) {
    return <p className="note">{t("private.missing")}</p>;
  }

  const percent = (value: number) =>
    locale === "tr" ? `%${numberFormat.format(value)}` : `${numberFormat.format(value)}%`;
  const privateLanguageSummary =
    metrics.privateOnlyLanguages.length > 0
      ? metrics.privateOnlyLanguages.slice(0, 4).join(" · ")
      : t("visibility.noPrivateOnly");

  const m = metrics;
  return (
    <section className="card pad flow-panel">
      <div className="panel-heading flex-wrap">
        <h3>{t("visibility.title")}</h3>
        <span className="demo">{t("visibility.ownerOnly")}</span>
      </div>
      <div className="visibility-split">
        <div>
          <h3>
            {percent(m.publicVisibilityRatio)} · {t("visibility.ratio")}
          </h3>
          <p className="note my-2">{t("visibility.description")}</p>
          <div className="meter flex">
            <i style={{ background: "var(--line)", width: m.publicVisibilityRatio + "%" }} />
            <i style={{ background: "#9173e6", width: m.privateCodeRatio + "%" }} />
          </div>
          <p className="note mt-2">
            {t("visibility.publicCode")} {formatBytes(m.publicBytes)} · {t("visibility.privateCode")}{" "}
            {formatBytes(m.privateBytes)} ({percent(m.privateCodeRatio)})
          </p>
        </div>
        <div>
          <h3>{t("visibility.hiddenTitle")}</h3>
          {m.privateRepoCount ? (
            <>
              <p className="t-small my-2">
                {t("visibility.privateLanguageDelta")} · {m.privateOnlyLanguages.length} ·{" "}
                {privateLanguageSummary}
              </p>
              <p className="note" title={t("visibility.profileDifferenceDesc")}>
                {t("visibility.profileDifference")} · {percent(m.skillProfileDifference)}
              </p>
            </>
          ) : (
            <p className="note">{t("visibility.noPrivate")}</p>
          )}
        </div>
      </div>
      <div className="visibility-split">
        {[true, false].map((pub) => {
          const langs = pub ? m.publicLanguages : m.fullLanguages;
          return (
            <div key={String(pub)} className="space-y-3">
              <b className="text-sm">{pub ? t("visibility.outsider") : t("visibility.full")}</b>
              <p className="note">
                {pub ? m.publicRepoCount : m.totalRepoCount} repo ·{" "}
                {formatBytes(pub ? m.publicBytes : m.totalBytes)} · {langs.length}{" "}
                {t("visibility.languages")}
              </p>
              <SegmentBar segments={langs} height={8} />
              <LanguageList languages={langs} emptyLabel={t("visibility.noCode")} />
            </div>
          );
        })}
      </div>
      {m.privateRepoCount > 0 && (
        <div className="visibility-split">
          <div className="min-w-0">
            <h4 className="text-xs font-semibold text-fg">{t("visibility.languageShifts")}</h4>
            <div className="mt-3 space-y-2.5">
              {metrics.languageShifts.slice(0, 5).map((language, index) => (
                <div key={language.name} className="flex items-center gap-3 text-xs">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: getLanguageColor(language.name, index) }}
                  />
                  <span className="min-w-0 flex-1 truncate text-muted">{language.name}</span>
                  <span className="tnum text-faint">
                    {numberFormat.format(language.publicShare)}% →{" "}
                    {numberFormat.format(language.fullShare)}%
                  </span>
                  <span
                    className={`tnum w-14 text-right font-medium ${language.delta >= 0 ? "text-success" : "text-warning"}`}
                  >
                    {language.delta > 0 ? "+" : ""}
                    {numberFormat.format(language.delta)} pp
                  </span>
                </div>
              ))}
              {metrics.languageShifts.length === 0 && (
                <p className="text-xs text-faint">{t("visibility.noLanguageShift")}</p>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <h4 className="text-xs font-semibold text-fg">{t("visibility.flagships")}</h4>
            <p className="mt-1 text-[11px] text-faint">{t("visibility.flagshipDesc")}</p>
            <div className="mt-3 space-y-2.5">
              {metrics.privateFlagships.map((repo) => (
                <a
                  key={repo.name}
                  href={repo.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex gap-4 items-center justify-between hover:text-accent-text"
                >
                  <div className="truncate text-xs font-medium text-fg">{repo.name}</div>
                  <div className="flex items-center shrink-0 gap-2 text-[10px] text-faint">
                    <span>{repo.privateMetadata?.languages === null ? "—" : formatBytes(repo.totalBytes)}</span>
                    {repo.advancedMetrics && <span className="tnum">
                      {t("timeline.projectScore")} {Math.round(repo.advancedMetrics.projectScore)}
                    </span>}
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}
      <p className="note">{t("visibility.privacyNote")}</p>
    </section>
  );
}
