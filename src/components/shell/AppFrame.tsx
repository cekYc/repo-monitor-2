"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesCombined, Columns2, Bookmark, Search, LockKeyhole } from "lucide-react";
import { type ReactNode } from "react";
import { useLocale } from "@/components/LocaleProvider";
import { SessionProvider } from "@/components/SessionProvider";
import { FOCUS_SEARCH_EVENT } from "@/lib/ui-events";
import useWatchCount from "./useWatchCount";
import GlobalSearch from "./GlobalSearch";
import LocaleToggle from "./LocaleToggle";
import SessionMenu from "./SessionMenu";
import ThemeToggle from "./ThemeToggle";

const pages = [
  ["/", "nav.analyze", ChartNoAxesCombined],
  ["/compare", "nav.compare", Columns2],
  ["/watch", "nav.watch", Bookmark],
  ["/private", "private.nav", LockKeyhole],
] as const;

export default function AppFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  // Public profiles have their own navigation and never mount session,
  // recent-search, quota or local watchlist controls.
  if (path === "/p" || path.startsWith("/p/")) return children;
  return <SessionProvider><Workspace path={path}>{children}</Workspace></SessionProvider>;
}

function Workspace({ children, path }: { children: ReactNode; path: string }) {
  const { t, locale } = useLocale();
  const count = useWatchCount();
  const home = path === "/";
  return (
    <>
      <a className="skip" href="#content">
        {locale === "tr" ? "İçeriğe geç" : "Skip to content"}
      </a>
      <header className="mast">
        <div className="wrap mast-inner">
          <Link className="wordmark" href="/">
            <span className="cat" aria-hidden />
            Repo Monitor<span className="version">2</span>
          </Link>
          <nav aria-label={locale === "tr" ? "Ana menü" : "Main navigation"}>
            {pages.map(([href, label, Icon]) => (
              <Link
                key={href}
                href={href}
                aria-current={
                  path === href || (href === "/" && path.startsWith("/repo/")) ? "page" : undefined
                }
              >
                <Icon size={17} />
                {t(label)}
                {href === "/watch" && count > 0 && <span className="counter">{count}</span>}
              </Link>
            ))}
          </nav>
          <div className="preferences">
            {!home && (
              <button
                className="tool"
                onClick={() => window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT))}
                aria-label={t("search.placeholder")}
              >
                <Search size={18} />
              </button>
            )}
            <LocaleToggle />
            <ThemeToggle />
            <SessionMenu />
          </div>
        </div>
      </header>
      <main id="content" className="wrap">
        <GlobalSearch key={path} home={home} />
        {children}
      </main>
      <footer className="wrap site-foot">
        <span>{t("footer.copyright")}</span>
        <a href="https://github.com/cekYc" target="_blank" rel="noopener noreferrer">
          github.com/cekYc ↗
        </a>
      </footer>
    </>
  );
}
