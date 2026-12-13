"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CornerDownLeft, History, Search, X } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import { getRecentSearches, type RecentSearch } from "@/lib/recent";
import { parseTarget, targetHref, targetLabel } from "@/lib/target";
import { FOCUS_SEARCH_EVENT } from "@/lib/ui-events";

export default function GlobalSearch({ home }: { home: boolean }) {
  const { t, locale } = useLocale();
  const tr = locale === "tr";
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<RecentSearch[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const target = parseTarget(query);

  function focus() {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    input.current?.focus();
    input.current?.scrollIntoView({ block: "nearest" });
    setRecent(getRecentSearches());
    setOpen(true);
  }

  function go(raw: string) {
    const parsed = parseTarget(raw);
    if (!parsed) return focus();
    setOpen(false);
    setQuery("");
    input.current?.blur();
    dialog.current?.close();
    window.scrollTo({ top: 0, behavior: "instant" });
    router.push(targetHref(parsed));
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.matches("input,textarea,select") || e.target.isContentEditable);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        focus();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(FOCUS_SEARCH_EVENT, focus);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(FOCUS_SEARCH_EVENT, focus);
    };
  }, []);

  const search = (
    <div
      className="finder"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go(query);
        }}
      >
        <Search size={20} />
        <input
          ref={input}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setRecent(getRecentSearches());
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              input.current?.blur();
            }
          }}
          placeholder={tr ? "Kullanıcı, repo veya URL" : "User, repo or URL"}
          aria-label={t("search.placeholder")}
          autoComplete="off"
          spellCheck={false}
        />
        {query ? (
          <button
            type="button"
            className="tool"
            onClick={() => {
              setQuery("");
              focus();
            }}
            aria-label={tr ? "Temizle" : "Clear"}
          >
            <X size={16} />
          </button>
        ) : (
          <kbd>/</kbd>
        )}
        <button className="btn btn-primary">
          {tr ? "Analiz et" : "Analyze"} <ArrowRight size={17} />
        </button>
      </form>
      {open && (
        <div className="pop suggestions">
          {query.trim() ? (
            target ? (
              <button onClick={() => go(query)}>
                <strong className="truncate">{targetLabel(target)}</strong>
                <span className="ml-auto text-faint">
                  {target.kind === "repo" ? t("search.asRepo") : t("search.asUser")}
                </span>
                <CornerDownLeft size={15} />
              </button>
            ) : (
              <p>{t("search.invalid")}</p>
            )
          ) : recent.length ? (
            <>
              <p>{t("search.recent")}</p>
              {recent.map((r) => (
                <button key={r.username} onClick={() => go(r.username)}>
                  <History size={15} />
                  {r.username}
                </button>
              ))}
            </>
          ) : (
            <p>
              {tr
                ? "Kullanıcı, organizasyon veya sahip/repo yaz. GitHub bağlantısı da yapıştırabilirsin."
                : "Enter a user, organization or owner/repo, or paste a GitHub link."}
            </p>
          )}
        </div>
      )}
    </div>
  );

  if (!home)
    return (
      <dialog
        className="search-dialog"
        ref={dialog}
        aria-label={t("search.placeholder")}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        {search}
      </dialog>
    );

  return (
    <section className="sunset">
      <h1>
        {tr ? "GitHub’ı keşfet" : "Explore GitHub"}
        <span className="spark" aria-hidden />
      </h1>
      <p>
        {tr
          ? "Profil, organizasyon ve repoları tek bakışta analiz et."
          : "Analyze profiles, organizations and repositories at a glance."}
      </p>
      {search}
    </section>
  );
}
