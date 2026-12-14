"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown, ArrowUp, ArrowUpRight, Check, ChevronDown, Copy, FlaskConical,
  GitFork, GitCommitHorizontal, Link2, ListFilter, Search, Star, X,
} from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import ThemeToggle from "@/components/shell/ThemeToggle";
import LocaleToggle from "@/components/shell/LocaleToggle";
import Avatar from "@/components/ui/Avatar";
import useFormat from "@/components/useFormat";
import { buildSampleAnalysis, SAMPLE_DATE } from "@/lib/sample-analysis";
import { getLanguageColor } from "@/lib/utils";
import {
  MAX_FEATURED, publicSummary, selection, showcasePath, validLogin,
  type PublicProject, type Showcase,
} from "@/lib/showcase";
import type { TranslationKey } from "@/lib/i18n";

function sampleProfile(): Showcase {
  const { user, repos } = buildSampleAnalysis();
  return {
    login: user.login, name: user.name, avatar: "/demo.svg", bio: null,
    partial: false, checkedAt: Date.parse(SAMPLE_DATE + "T23:59:59Z"),
    projects: repos.filter((r) => r.private === false).map((r, i) => ({
      key: String(i), name: r.name, description: r.description,
      language: r.languagePercentages[0]?.name ?? null, stars: r.stargazers_count,
      forks: r.forks_count, pushedAt: r.pushed_at ?? null,
    })),
  };
}

type LoadState = { data: Showcase; picks: string | null } | { error: TranslationKey } | null;

export default function PublicShowcase({ login }: { login: string }) {
  const { t } = useLocale();
  const [state, setState] = useState<LoadState>(() => !login ? { data: sampleProfile(), picks: null }
    : validLogin(login) ? null : { error: "showcase.missing" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!validLogin(login)) return;
    let request: AbortController | undefined;
    async function load() {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      try {
        const response = await fetch("/api/public-profile?user=" + encodeURIComponent(login), {
          credentials: "omit", cache: "no-store", signal,
        });
        if (!response.ok) {
          if (!signal.aborted) setState({ error: response.status === 429 ? "showcase.quota"
            : response.status === 404 ? "showcase.missing" : "showcase.failure" });
          return;
        }
        const data: Showcase = await response.json();
        if (!signal.aborted) setState({ data, picks: new URLSearchParams(location.search).get("pick") });
      } catch {
        if (!signal.aborted) setState({ error: "showcase.failure" });
      }
    }
    function suspend() {
      request?.abort();
      setState(null);
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) void load();
    }
    void load();
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", restored);
    return () => {
      request?.abort();
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", restored);
    };
  }, [login, attempt]);

  return (
    <div className="showcase">
      <header className="folio-nav">
        <Link className="wordmark" href="/" prefetch={false}><span className="cat" aria-hidden />Repo Monitor<span className="version">2</span></Link>
        <div><LocaleToggle /><ThemeToggle /></div>
      </header>
      <main>
        {!state ? (
          <div role="status" className="folio-message">{t("showcase.loading")}</div>
        ) : "error" in state ? (
          <div className="folio-message">
            <h1>{t("showcase.unavailable")}</h1>
            <p role="alert">{t(state.error)}</p>
            {state.error !== "showcase.missing" && (
              <button className="btn btn-ghost" onClick={() => { setState(null); setAttempt((n) => n + 1); }}>
                {t("action.retry")}
              </button>
            )}
            <Link href="/" prefetch={false} className="btn btn-soft">{t("showcase.home")}</Link>
          </div>
        ) : (
          <Portfolio data={state.data} picks={state.picks} sample={!login} />
        )}
      </main>
    </div>
  );
}

function Portfolio({ data, picks, sample }: { data: Showcase; picks: string | null; sample: boolean }) {
  const { t } = useLocale();
  const fmt = useFormat();
  const [selected, setSelected] = useState(() => selection(data.projects, picks));
  const [custom, setCustom] = useState(picks !== null);
  const [editing, setEditing] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const [more, setMore] = useState(false);
  const { stars, recent, languages } = publicSummary(data);
  const github = "https://github.com/" + data.login;
  const url = () => location.origin + showcasePath(data.login, selected);
  const visible = more ? languages : languages.slice(0, 6);

  useEffect(() => {
    if (copy !== "copied") return;
    const timer = window.setTimeout(() => setCopy("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [copy]);

  function apply(projects: PublicProject[]) {
    setSelected(projects);
    setCustom(true);
    setEditing(false);
    setCopy("idle");
    if (!sample) window.history.replaceState(null, "", showcasePath(data.login, projects));
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(url());
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }

  return (
    <>
      <section className="folio-cover">
        <div className="folio-identity" onErrorCapture={() => setAvatarFailed(true)}>
          <Avatar src={avatarFailed ? undefined : data.avatar} label={data.login} size={76} rounded="lg"
            className="folio-avatar" />
          <div>
            <div className="folio-label">
              {sample ? <><FlaskConical size={14} /> {t("showcase.sample")}</> : t("showcase.title")}
            </div>
            <h1>{data.name || data.login}</h1>
            {sample ? <span>@{data.login}</span> : (
              <a href={github} target="_blank" rel="noreferrer">@{data.login} <ArrowUpRight size={15} /></a>
            )}
          </div>
        </div>
        {data.bio && <p>{data.bio}</p>}
      </section>

      <div className="folio-meta">
        <dl>
          <div><dt>{t("showcase.repos")}</dt><dd>{fmt.num(data.projects.length)}</dd></div>
          <div><dt>{t("metric.stars")}</dt><dd>{fmt.num(stars)}</dd></div>
          <div><dt>{t("showcase.recent")}</dt><dd>{fmt.num(recent)}</dd></div>
        </dl>
        {!sample && !!selected.length && (
          <button className="btn btn-primary" onClick={share} aria-live="polite">
            {copy === "copied" ? <Check size={16} /> : <Link2 size={16} />}
            {t(copy === "copied" ? "showcase.copied" : "showcase.copy")}
          </button>
        )}
      </div>
      {copy === "manual" && (
        <label className="folio-manual">
          <Copy size={16} /> {t("showcase.manual")}
          <input className="field" readOnly value={url()} onFocus={(e) => e.target.select()} />
        </label>
      )}
      {data.partial && <p className="folio-warning" role="status">{t("showcase.partial")}</p>}
      <div className="folio-body">
        <section>
          <header className="folio-heading">
            <h2>{t(custom ? "showcase.selected" : "showcase.featured")}</h2>
            {!!data.projects.length && (
              <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)} aria-haspopup="dialog">
                <ListFilter size={15} /> {t("showcase.choose")}
              </button>
            )}
          </header>
          <ol className="folio-list">
            {selected.map((repo, index) => (
              <li key={repo.key}>
                <span className="folio-index" aria-hidden>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{sample ? repo.name : (
                    <a href={github + "/" + encodeURIComponent(repo.name)} target="_blank" rel="noreferrer">
                      {repo.name}<ArrowUpRight size={17} />
                    </a>
                  )}</h3>
                  {repo.description && <p>{repo.description}</p>}
                  <div className="folio-info">
                    {repo.language && <span><i style={{ background: getLanguageColor(repo.language) }} />{repo.language}</span>}
                    <span aria-label={t("metric.stars") + " " + repo.stars}><Star size={14} />{fmt.num(repo.stars)}</span>
                    <span aria-label={t("metric.forks") + " " + repo.forks}><GitFork size={14} />{fmt.num(repo.forks)}</span>
                    {repo.pushedAt && <span title={t("showcase.pushed")}><GitCommitHorizontal size={14} />{fmt.date(repo.pushedAt)}</span>}
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {!selected.length && <p className="folio-empty">{t(data.projects.length ? "showcase.gone" : "showcase.empty")}</p>}
        </section>
        <aside className="folio-languages">
          <h2>{t("showcase.languages")}</h2>
          <p>{t("showcase.scope")}</p>
          {languages.length ? (
            <>
              <div className="folio-strip" aria-hidden>
                {languages.map(([lang, count], i) => (
                  <i key={lang} style={{ flex: count, background: getLanguageColor(lang, i) }} />
                ))}
              </div>
              <dl>
                {visible.map(([lang, count], i) => (
                  <div key={lang}>
                    <dt><i style={{ background: getLanguageColor(lang, i) }} />{lang}</dt>
                    <dd>{fmt.num(count)}</dd>
                  </div>
                ))}
              </dl>
              {languages.length > 6 && (
                <button className="btn btn-ghost btn-sm" onClick={() => setMore(!more)} aria-expanded={more}>
                  {t(more ? "showcase.less" : "showcase.more")} <ChevronDown size={14} />
                </button>
              )}
            </>
          ) : <p className="folio-empty">{t("showcase.noLanguages")}</p>}
        </aside>
      </div>
      <footer className="folio-foot">
        <span>{t(sample ? "showcase.demoNote" : "showcase.note")}</span>
        <a href={sample ? "/" : "/?user=" + encodeURIComponent(data.login)}>
          {t("showcase.analyze")} <ArrowUpRight size={14} />
        </a>
      </footer>
      {editing && <Picker projects={data.projects} selected={selected} apply={apply} close={() => setEditing(false)} />}
    </>
  );
}

function Picker({ projects, selected, apply, close }: {
  projects: PublicProject[]; selected: PublicProject[]; apply: (items: PublicProject[]) => void; close: () => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState(selected);
  const [search, setSearch] = useState("");
  const matches = projects.filter((p) => !chosen.includes(p) &&
    p.name.toLowerCase().includes(search.trim().toLowerCase()));
  function move(index: number, amount: number) {
    const next = [...chosen];
    next.splice(index + amount, 0, ...next.splice(index, 1));
    setChosen(next);
  }
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog ref={dialog} className="sheet folio-picker" aria-labelledby="pick-title" onCancel={close}>
      <header className="folio-heading">
        <h2 id="pick-title">{t("showcase.choose")} · {chosen.length}/{MAX_FEATURED}</h2>
        <button className="tool" onClick={close} aria-label={t("showcase.close")}><X size={18} /></button>
      </header>
      <p>{t("showcase.help")}</p>
      <ol>
        {chosen.map((p, index) => (
          <li key={p.key}>
            <strong className="truncate">{index + 1}. {p.name}</strong>
            <button className="tool" aria-label={t("showcase.up") + " · " + p.name} disabled={!index}
              onClick={() => move(index, -1)}><ArrowUp size={16} /></button>
            <button className="tool" aria-label={t("showcase.down") + " · " + p.name} disabled={index === chosen.length - 1}
              onClick={() => move(index, 1)}><ArrowDown size={16} /></button>
            <button className="tool" aria-label={t("showcase.remove") + " · " + p.name}
              onClick={() => setChosen(chosen.filter((item) => item !== p))}><X size={16} /></button>
          </li>
        ))}
      </ol>
      <label><Search size={15} /><input type="search" className="field" value={search}
        placeholder={t("showcase.search")} aria-label={t("showcase.search")} onChange={(e) => setSearch(e.target.value)} /></label>
      <div className="folio-options">
        {matches.map((p) => (
          <button key={p.key} disabled={chosen.length >= MAX_FEATURED} onClick={() => setChosen([...chosen, p])}>
            <span className="truncate">{p.name}</span><span>{t("showcase.add")}</span>
          </button>
        ))}
        {!matches.length && <p>{t("showcase.noMatch")}</p>}
      </div>
      <footer>
        <button className="btn btn-ghost" onClick={close}>{t("action.cancel")}</button>
        <button className="btn btn-primary" disabled={!chosen.length} onClick={() => apply(chosen)}>{t("showcase.apply")}</button>
      </footer>
    </dialog>
  );
}
