"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import GitHubAvatar from "@/components/GitHubAvatar";
import { ChevronDown } from "lucide-react";
import PwaInstallButton from "@/components/shell/PwaInstallButton";
import { useLocale } from "@/components/LocaleProvider";
import { useSession } from "@/components/SessionProvider";
import { OPEN_SESSION_EVENT, QUOTA_STALE_EVENT } from "@/lib/ui-events";
import {
  formatCountdown,
  isAlarming,
  quotaBarClass,
  quotaLevel,
  quotaToneClass,
  type RateLimitInfo,
} from "@/lib/quota";

/** The only identity/quota control in the app.
 *
 *  Everything that used to be its own header button or floating widget —
 *  sign in, sign out, the rate-limit badge, the PWA install
 *  prompt — is one trigger and one popover here. */
export default function SessionMenu() {
  const path = usePathname();
  const { t } = useLocale();
  const { user, loading, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<RateLimitInfo | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const wrapRef = useRef<HTMLDivElement>(null);

  const loadQuota = useCallback(async () => {
    try {
      const res = await fetch("/api/rate-limit", {
        cache: "no-store",
      });
      if (res.ok) setInfo((await res.json()) as RateLimitInfo);
    } catch {
      // a missing quota readout must never break the header
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await loadQuota();
    })();
    const id = setInterval(loadQuota, 60_000);
    const onStale = () => void loadQuota();
    window.addEventListener(QUOTA_STALE_EVENT, onStale);
    return () => {
      clearInterval(id);
      window.removeEventListener(QUOTA_STALE_EVENT, onStale);
    };
  }, [loadQuota]);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [open]);

  // Rate-limit banners elsewhere in the app open this popover instead of
  // growing a second quota UI next to it.
  useEffect(() => {
    const handler = () => {
      setOpen(true);
    };
    window.addEventListener(OPEN_SESSION_EVENT, handler);
    return () => window.removeEventListener(OPEN_SESSION_EVENT, handler);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const level = info ? quotaLevel(info) : "neutral";
  const exhausted = level === "critical";
  // A 60/60 anonymous ceiling is shown in alarm colours too — it reads full but
  // is one analysis from empty, and the fix is the same action.
  const alarm = info ? isAlarming(info) : false;
  const pct = info && info.limit > 0 ? Math.round((info.remaining / info.limit) * 100) : 0;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t("auth.account")}
        className="btn account"
        title={info ? t("quota.label") + " · " + info.remaining + "/" + info.limit : t("auth.account")}
      >
        {user ? (
          <GitHubAvatar src={user.avatarUrl} alt="" width={22} height={22} className="rounded-full" />
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden>
            <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.82-.26.82-.58v-2.24c-3.35.72-4.05-1.43-4.05-1.43-.55-1.39-1.34-1.76-1.34-1.76-1.1-.75.08-.74.08-.74 1.21.09 1.85 1.25 1.85 1.25 1.08 1.84 2.82 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.34-5.47-5.95 0-1.31.47-2.39 1.24-3.23-.13-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.24a11.6 11.6 0 0 1 6 0c2.29-1.56 3.3-1.24 3.3-1.24.66 1.66.25 2.88.12 3.18a4.64 4.64 0 0 1 1.24 3.23c0 4.62-2.81 5.64-5.48 5.94.43.37.82 1.1.82 2.23v3.31c0 .32.22.69.83.58A12 12 0 0 0 12 .5Z" />
          </svg>
        )}
        <span className="truncate">{user?.login ?? (loading ? "GitHub" : t("auth.signIn"))}</span>
        <ChevronDown size={14} />
        {exhausted && <i className="quota-warning" />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("auth.account")}
          className="pop absolute right-0 top-[calc(100%+8px)] w-[21rem] max-h-[75dvh] overflow-y-auto max-w-[calc(100vw-2rem)] p-4 z-50"
        >
          {/* Identity */}
          <div className="flex items-center gap-2.5">
            {user ? (
              <>
                <GitHubAvatar
                  src={user.avatarUrl}
                  alt={user.login}
                  identity={user.login}
                  width={34}
                  height={34}
                  className="rounded-full"
                />
                <div className="min-w-0 flex-1">
                  <div className="t-small font-medium text-fg truncate">{user.login}</div>
                  <div className="t-caption text-faint">{t("auth.signedIn")}</div>
                </div>
                <button type="button" onClick={signOut} className="btn btn-ghost btn-sm">
                  {t("auth.signOut")}
                </button>
              </>
            ) : (
              <>
                <div className="min-w-0 flex-1">
                  <div className="t-small font-medium text-fg">{t("auth.anonymous")}</div>
                  <div className="t-caption text-faint">{t("auth.anonymousHint")}</div>
                </div>
                <a href={path === "/private" ? "/api/auth/signin?next=private" : "/api/auth/signin"} className="btn btn-primary btn-sm">
                  {t("auth.signIn")}
                </a>
              </>
            )}
          </div>

          {/* Quota */}
          <div className="mt-3 pt-3 border-t border-hairline">
            <div className="flex items-center justify-between">
              <span className="t-caption text-muted">{t("quota.label")}</span>
              {info && (
                <span className={`t-caption tnum ${quotaToneClass(level)}`}>
                  {info.remaining}/{info.limit}
                </span>
              )}
            </div>
            {info ? (
              <>
                <div className="mt-2 h-1.5 rounded-full bg-panel overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${quotaBarClass(alarm ? "critical" : level)}`}
                    style={{ width: `${Math.max(pct, info.remaining > 0 ? 2 : 0)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between mt-1.5 t-caption text-faint tnum">
                  <span>
                    {info.used} {t("quota.used")}
                  </span>
                  <span>
                    {t("quota.reset")} {formatCountdown(info.reset, now)}
                  </span>
                </div>
                {alarm && (
                  <p className="t-caption text-danger mt-2">
                    {exhausted ? t("quota.exhausted") : t("quota.lowCeiling")}
                  </p>
                )}
              </>
            ) : (
              <div className="skeleton h-1.5 mt-2" />
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-hairline">
            <a href="/private" className="btn btn-soft w-full">{t("private.title")}</a>
            <p className="t-caption text-muted mt-2">{t("private.permission")}</p>
          </div>

          <PwaInstallButton />
        </div>
      )}
    </div>
  );
}
