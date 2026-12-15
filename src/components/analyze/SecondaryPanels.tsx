"use client";

import { useState, type ReactNode } from "react";
import type { View } from "./Report";
import { Building2, FileCode2, Compass, Tag } from "lucide-react";

import InsightsPanel from "@/components/analyze/InsightsPanel";
import OrgPanel from "@/components/analyze/OrgPanel";
import BadgeGenerator from "@/components/BadgeGenerator";
import CustomExtensionScanner from "@/components/CustomExtensionScanner";
import DeveloperPersona from "@/components/DeveloperPersona";
import HealthScore from "@/components/HealthScore";
import ResumeProjects from "./ResumeProjects";
import ProfileVisibility from "@/components/ProfileVisibility";
import ProjectLeaderboard from "@/components/ProjectLeaderboard";
import RepoSuggestions from "@/components/RepoSuggestions";
import { useLocale } from "@/components/LocaleProvider";
import type { UserAnalysis } from "@/lib/github";
import { Switch } from "../ui/ReportParts";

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
  insightRepos,
}: {
  analysis: UserAnalysis;
  insightRepos: UserAnalysis["repos"];
  included: UserAnalysis["repos"];
  view: View;
  sample: boolean;
}) {
  const login = analysis.user.login;
  const { repos } = analysis;
  const { locale } = useLocale();
  const tr = locale === "tr";
  const [scope, setScope] = useState<"selected" | "all">("selected");
  const includeAll = scope === "all" || !included.length;

  return (
    <>
      <Pane active={view === "resume"}>
        <ResumeProjects key={sample ? "sample" : analysis.analysisScope} owner={login} repos={repos} sample={sample} />
      </Pane>
      <Pane active={view === "quality"}>
        <HealthScore username={login} preview={sample ? repos : undefined} />
        <ProjectLeaderboard repos={repos} />
      </Pane>
      <Pane active={view === "persona"}>
        <DeveloperPersona username={login} />
      </Pane>
      <Pane active={view === "insights"}>
        {insightRepos.length !== included.length && (
          <div className="panel-heading flex-wrap">
            <p className="t-small text-muted">
              {insightRepos.length - included.length}{" "}
              {tr ? "repo özetin dışında." : "repositories excluded from the overview."}
            </p>
            {included.length > 0 && (
              <Switch
                value={scope}
                onChange={setScope}
                label={tr ? "İçgörü kapsamı" : "Insight scope"}
                options={[
                  ["selected", tr ? "Özettekiler" : "In overview"],
                  ["all", tr ? "Tüm repolar" : "All repositories"],
                ]}
              />
            )}
          </div>
        )}
        <InsightsPanel repos={includeAll ? insightRepos : included} sample={sample} />
        {analysis.analysisScope === "owner" && <ProfileVisibility analysis={{...analysis, repos: insightRepos}} />}
      </Pane>
      <Pane active={view === "tools"}>
        <Tools analysis={analysis} />
      </Pane>
    </>
  );
}
function Tools({ analysis }: { analysis: UserAnalysis }) {
  const { t, locale } = useLocale();
  const tr = locale === "tr";
  const login = analysis.user.login;
  const [current, setCurrent] = useState(0);
  const panels = [
    [
      Tag,
      t("badge.title"),
      tr ? "Profil README dosyası" : "Profile README",
      <BadgeGenerator key="badge" username={login} />,
    ],
    [Building2, t("org.title"), "@" + login, <OrgPanel key="org" login={login} />],
    [
      FileCode2,
      t("extensions.title"),
      tr ? "Dosya türleri" : "File types",
      <CustomExtensionScanner key="extensions" username={login} />,
    ],
    [
      Compass,
      t("suggestions.title"),
      tr ? "Benzer projeler" : "Similar projects",
      <RepoSuggestions
        key="suggestions"
        topLanguages={analysis.overallLanguages.slice(0, 3).map((l) => l.name)}
      />,
    ],
  ] as const;
  return (
    <section className="card toolkit">
      <nav aria-label={t("panels.tools")}>
        {panels.map(([Icon, title, hint], i) => (
          <button key={title} aria-pressed={current === i} onClick={() => setCurrent(i)}>
            <Icon size={19} />
            <span>
              {title}
              <small className="note block truncate">{hint}</small>
            </span>
          </button>
        ))}
      </nav>
      <div className="pad">
        <h3 className="studio-title mb-3">{panels[current][1]}</h3>
        {panels.map(([, , , child], i) => (
          <Pane key={i} active={current === i}>
            {child}
          </Pane>
        ))}
      </div>
    </section>
  );
}
