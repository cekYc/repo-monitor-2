"use client";

import { useState, type ReactNode } from "react";
import type { View } from "./Report";
import { formatBytes } from "@/lib/utils";
import Collapsible from "@/components/ui/Collapsible";
import InsightsPanel from "@/components/analyze/InsightsPanel";
import OrgPanel from "@/components/analyze/OrgPanel";
import BadgeGenerator from "@/components/BadgeGenerator";
import ContributionHeatmap from "@/components/ContributionHeatmap";
import CustomExtensionScanner from "@/components/CustomExtensionScanner";
import DeveloperPersona from "@/components/DeveloperPersona";
import HealthScore from "@/components/HealthScore";
import ProfileVisibility from "@/components/ProfileVisibility";
import ProjectLeaderboard from "@/components/ProjectLeaderboard";
import RepoSuggestions from "@/components/RepoSuggestions";
import RepoTimeline from "@/components/RepoTimeline";
import { useLocale } from "@/components/LocaleProvider";
import type { UserAnalysis } from "@/lib/github";

// Preserve loaded tools when switching views without spending quota up front.
function Pane({ active, children }: { active: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  if (!visited) return null;
  return (
    <section hidden={!active} className="reports space-y-4">
      {children}
    </section>
  );
}

export default function SecondaryPanels({
  analysis,
  view,
  sample,
  included,
}: {
  analysis: UserAnalysis;
  included: UserAnalysis["repos"];
  view: View;
  sample: boolean;
}) {
  const { t, locale } = useLocale();
  const login = analysis.user.login;
  const { repos } = analysis;
  const tr = locale === "tr";
  return (
    <>
      <Pane active={view === "activity"}>
        {!sample && <ContributionHeatmap username={login} />}
        <RepoTimeline repos={repos} />
      </Pane>
      <Pane active={view === "quality"}>
        <HealthScore username={login} preview={sample ? repos : undefined} />
        <ProjectLeaderboard repos={repos} />
      </Pane>
      <Pane active={view === "persona"}>
        <DeveloperPersona username={login} />
      </Pane>
      <Pane active={view === "insights"}>
        <div className="card p-5">
          <h3 className="t-title mb-4">
            {tr ? "Özete dahil edilen repolar" : "Repositories in overview"}
          </h3>
          <dl className="figures">
            <div>
              <dt>
                {t("metric.activeRepos")} · {t("metric.lastMonth")}
              </dt>
              <dd>{included.filter((r) => r.advancedMetrics?.commitsLastMonth).length}</dd>
            </div>
            <div>
              <dt>Commit · {t("metric.lastMonth")}</dt>
              <dd>{included.reduce((a, r) => a + (r.advancedMetrics?.commitsLastMonth ?? 0), 0)}</dd>
            </div>
            <div>
              <dt>{t("metric.avgRepoSize")}</dt>
              <dd>
                {formatBytes(included.reduce((a, r) => a + r.totalBytes, 0) / (included.length || 1))}
              </dd>
            </div>
            <div>
              <dt>{t("metric.avgLanguages")}</dt>
              <dd>
                {(
                  included.reduce((a, r) => a + r.languagePercentages.length, 0) / (included.length || 1)
                ).toFixed(1)}
              </dd>
            </div>
          </dl>
        </div>
        <InsightsPanel repos={repos} />
        {analysis.analysisScope === "owner" && <ProfileVisibility analysis={analysis} />}
      </Pane>
      <Pane active={view === "tools"}>
        <Collapsible
          title={t("org.title")}
          hint={
            tr
              ? "Organizasyonun üyelerini ve projelerini incele"
              : "Explore members and projects in this organization"
          }
        >
          <OrgPanel login={login} />
        </Collapsible>
        <Collapsible title={t("badge.title")} hint={t("badge.description")}>
          <BadgeGenerator username={login} />
        </Collapsible>
        <CustomExtensionScanner username={login} />
        <RepoSuggestions topLanguages={analysis.overallLanguages.slice(0, 3).map((l) => l.name)} />
      </Pane>
    </>
  );
}
