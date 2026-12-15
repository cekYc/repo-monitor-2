"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, LockKeyhole, RefreshCw, ShieldCheck } from "lucide-react";
import { useLocale } from "./LocaleProvider";
import { combineLanguages, sumLanguages, type Language, type PrivateReport, type PrivateRepo } from "@/lib/private-report";
import { formatBytes, getLanguageColor } from "@/lib/utils";

type Report = PrivateReport & { login: string; install: string };
type Failure = "signin" | "denied" | "unavailable" | "limit" | "failed";
const installations = "https://github.com/settings/installations";

function LanguageBar({ items }: { items: Language[] }) {
  const total = sumLanguages(items);
  return (
    <div className="pm-bar" aria-hidden>
      {items.map(({ name, bytes }, i) => (
        <span key={name} style={{ background: getLanguageColor(name, i), width: 100 * bytes / total + "%" }} />
      ))}
    </div>
  );
}

function Distribution({ items }: { items: Language[] }) {
  const { t, locale } = useLocale();
  const [all, setAll] = useState(false);
  const total = sumLanguages(items);
  if (!items.length) return <p className="text-muted">{t("private.noLang")}</p>;
  return (
    <div className="pm-distribution">
      <LanguageBar items={items} />
      <ul>
        {items.slice(0, all ? undefined : 5).map(({ name, bytes }, i) => (
          <li key={name}>
            <i style={{ background: getLanguageColor(name, i) }} />
            <span>{name}</span>
            <span title={bytes.toLocaleString(locale) + " " + t("private.bytes")}>{formatBytes(bytes)}</span>
            <b>{(bytes / total).toLocaleString(locale, { style: "percent", maximumFractionDigits: 2 })}</b>
          </li>
        ))}
      </ul>
      {items.length > 5 && <button className="btn btn-soft btn-sm" onClick={() => setAll(!all)}
        aria-expanded={all}>{t(all ? "private.less" : "private.all")}</button>}
    </div>
  );
}

function RepoRow({ repo }: { repo: PrivateRepo }) {
  const { t, locale } = useLocale();
  const date = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(locale, { dateStyle: "medium" }) : "—";
  const fields = [
    [t("private.created"), date(repo.created)], [t("private.updated"), date(repo.updated)],
    [t("private.lastPush"), date(repo.pushed)], [t("private.branch"), repo.branch],
    [t("private.stars"), repo.stars], [t("private.forks"), repo.forks],
    [t("private.open"), repo.openItems], [t("private.license"), repo.license],
  ] as const;
  return (
    <details className="pm-row">
      <summary>
        <strong><LockKeyhole size={15} />{repo.fullName}</strong>
        <span>{repo.languages?.[0]?.name ?? repo.primary ?? "—"}<LanguageBar items={repo.languages ?? []} /></span>
        <span><small>{t("private.code")}</small>{repo.languages ? formatBytes(sumLanguages(repo.languages)) : "—"}</span>
        <span><small>{t("private.disk")}</small>{repo.diskBytes === null ? "—" : formatBytes(repo.diskBytes)}</span>
        <span><small>{t("private.lastPush")}</small>{date(repo.pushed)}</span>
        <ChevronDown size={16} />
      </summary>
      <div className="pm-detail">
        <div>
          <dl>{fields.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}</dl>
          <div className="pm-tags">
            {repo.archived && <span>{t("private.archived")}</span>}
            {repo.fork && <span>{t("private.fork")}</span>}
            {repo.topics.map(topic => <span key={topic}>#{topic}</span>)}
          </div>
        </div>
        {repo.languages ? <Distribution items={repo.languages} /> : <p>{t("private.missing")}</p>}
      </div>
    </details>
  );
}

function Summary({ repos }: { repos: PrivateRepo[] }) {
  const { t, locale } = useLocale();
  const items = combineLanguages(repos);
  const bytes = sumLanguages(items);
  const measured = repos.some(repo => repo.languages !== null);
  const disk = repos.reduce((total, repo) => total + (repo.diskBytes ?? 0), 0);
  return (
    <section className="pm-summary card">
      <div>
        <p>{t("private.code")}</p>
        <h2 title={bytes.toLocaleString(locale) + " " + t("private.bytes")}>{measured ? formatBytes(bytes) : "—"}</h2>
        <dl>
          <div><dt>{t("private.count")}</dt><dd>{repos.length}</dd></div>
          <div><dt>{t("private.disk")}</dt><dd>{repos.some(r => r.diskBytes === null) ? "—" : formatBytes(disk)}</dd></div>
        </dl>
        <p>{t("private.explain")}</p>
        {repos.some(r => !r.languages) && <p className="text-warning" role="status">{t("private.missing")}</p>}
      </div>
      <div><h3>{t("private.share")}</h3>{measured && <Distribution items={items} />}</div>
    </section>
  );
}

export default function PrivateWorkspace({ authFailed }: { authFailed: boolean }) {
  const { t } = useLocale();
  const [report,setReport] = useState<Report | null>(null);
  const [error,setError] = useState<Failure | null>(null);
  const [busy,setBusy] = useState(true);
  const [query,setQuery] = useState("");
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (prior?: Report) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    if (!prior) { setReport(null); setQuery(""); }
    try {
      const url = prior ? "/api/private?offset=" + prior.repos.length : "/api/private";
      const res = await fetch(url, { cache: "no-store", signal: controller.signal });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok) {
        setReport(null);
        setError(["signin","unavailable","limit","denied"].includes(data.code) ? data.code : "failed");
        return;
      }
      const page: Report = data;
      if (prior) {
        if (page.login !== prior.login || page.total !== prior.total ||
            page.repos.some(repo => prior.repos.some(r => r.id === repo.id))) {
          setReport(null);
          setError("failed");
          return;
        }
        page.repos = [...prior.repos, ...page.repos];
      }
      setReport(page);
    } catch {
      if (!controller.signal.aborted) { setReport(null); setError("failed"); }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }, []);
  useEffect(() => {
    const refresh = () => { void load(); };
    const hide = () => { request.current?.abort(); setReport(null); setQuery(""); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    const visibility = () => document.hidden ? hide() : refresh();
    refresh();
    window.addEventListener("pagehide",hide);
    window.addEventListener("pageshow",restore);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      request.current?.abort();
      window.removeEventListener("pagehide",hide);
      window.removeEventListener("pageshow",restore);
      document.removeEventListener("visibilitychange",visibility);
    };
  }, [load]);

  const match = query.trim().toLowerCase();
  const repos = (report?.repos ?? []).filter(r => r.fullName.toLowerCase().includes(match) ||
    r.languages?.some(lang => lang.name.toLowerCase().includes(match)));
  return (
    <div className="pm">
      <header>
        <div>
          <span className="pm-seal"><ShieldCheck size={16}/>{t("private.access")}{report && " · @" + report.login}</span>
          <h1>{t("private.title")}</h1>
          <p>{t("private.permission")}</p>
        </div>
        {report && report.total > 0 && <div className="pm-actions">
          <Link href={"/?user=" + encodeURIComponent(report.login)} className="btn btn-primary">
            {t("owner.overview")}
          </Link>
          <a className="btn btn-soft" href={installations} target="_blank"
            rel="noreferrer">{t("private.manage")}<ArrowUpRight size={15} /></a>
          <button className="btn btn-ghost" aria-label={t("private.recheck")} title={t("private.recheck")}
            disabled={busy} onClick={() => load()}><RefreshCw size={16} /></button>
        </div>}
      </header>
      {busy && !report && <p role="status">{t("private.loading")}</p>}
      {!busy && (!report || !report.total) && (
        <section className="pm-welcome card">
          <div className="pm-icon"><LockKeyhole size={30}/></div>
          {report ? <>
            <h2>{t(report.connected ? "private.zero" : "private.pending")}</h2>
            <p>{t(report.connected ? "private.addRepos" : "private.installHelp")}</p>
            <div className="pm-actions">
              <a className="btn btn-primary" href={report.connected ? installations : report.install}
                target="_blank" rel="noopener noreferrer">
                {t(report.connected ? "private.manage" : "private.select")}<ArrowUpRight size={16} />
              </a>
              <button className="btn btn-soft" onClick={() => load()}>
                <RefreshCw size={15} />{t("private.checkInstall")}
              </button>
            </div>
            {!report.connected && <details className="pm-help">
              <summary>{t("private.installProblem")}</summary>
              <p>{t("private.installRetry")}</p>
              <a className="btn btn-ghost btn-sm" href={installations} target="_blank" rel="noopener noreferrer">
                {t("private.installedApps")}<ArrowUpRight size={15} />
              </a>
            </details>}
          </> : error && error !== "signin" ? <>
            <p role="alert">{t(`private.${error}`)}</p>
            <button className="btn btn-soft" onClick={() => load()}>{t("action.retry")}</button>
            {error === "denied" && <a className="btn btn-soft" href={installations} target="_blank"
              rel="noopener noreferrer">{t("private.manage")}<ArrowUpRight size={15} /></a>}
            <Link href="/" className="btn btn-ghost">{t("private.public")}</Link>
          </> : <>
            <h2>{t("private.notInstalled")}</h2>
            {authFailed ? <p role="alert">{t("private.authFailed")}</p> : <p>{t("private.intro")}</p>}
            <a className="btn btn-primary" href="/api/auth/signin?next=private" rel="noreferrer">
              {t("private.signin")}<ArrowUpRight size={16} />
            </a>
          </>}
        </section>
      )}
      {report && report.total > 0 && <>
        <div className="pm-toolbar">
          <label>{t("private.loaded")} <b>{report.repos.length} / {report.total}</b></label>
          <input type="search" className="field" autoComplete="off" placeholder={t("private.search")}
            aria-label={t("private.search")} value={query} onChange={e => setQuery(e.target.value)}/>
        </div>
        {repos.length ? <>
          <Summary repos={repos} />
          <section className="card pm-repos" aria-label={t("private.filter")}>
            {repos.map(repo => <RepoRow key={repo.id} repo={repo} />)}
          </section>
        </> : <p role="status">{t("private.none")}</p>}
        {report.more && <button className="btn btn-soft" disabled={busy} onClick={() => load(report)}>
          {t(busy ? "private.loading" : "private.more")}</button>}
      </>}
      <p className="pm-note"><LockKeyhole size={14} />{t("private.privacy")}</p>
    </div>
  );
}
