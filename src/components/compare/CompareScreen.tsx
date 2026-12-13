"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeftRight, ChartNoAxesCombined } from "lucide-react";
import ErrorNotice from "@/components/ui/ErrorNotice";
import UserCompare from "@/components/UserCompare";
import { Skeleton } from "@/components/ui/Skeleton";
import { useLocale } from "@/components/LocaleProvider";
import { codeFromResponse, toErrorCode, type ErrorCode } from "@/lib/errors";
import { getLastUser } from "@/lib/recent";
import { tokenHeaders } from "@/lib/token";
import type { UserAnalysis } from "@/lib/github";

/** A vs B. The action stays disabled until both sides are named — there is no
 *  half comparison to render, so the button never pretends otherwise. */
export default function CompareScreen() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [a, setA] = useState(searchParams.get("a") ?? "");
  const [b, setB] = useState(searchParams.get("b") ?? "");
  const [userA, setUserA] = useState<UserAnalysis | null>(null);
  const [userB, setUserB] = useState<UserAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const autoRan = useRef(false);

  // Side A defaults to the last profile the visitor looked at, so the common
  // case is "compare me with someone" in one keystroke.
  useEffect(() => {
    const last = getLastUser();
    if (last) setA((current) => current || last);
  }, []);

  const fetchUser = async (login: string): Promise<UserAnalysis> => {
    const res = await fetch(`/api/analyze?username=${encodeURIComponent(login)}`, {
      headers: tokenHeaders(),
    });
    const payload = await res.json();
    if (!res.ok) {
      throw Object.assign(new Error("compare"), {
        appCode: codeFromResponse(payload, res.status),
      });
    }
    return payload as UserAnalysis;
  };

  const run = useCallback(
    async (left: string, right: string) => {
      left = left.trim().replace(/^@/, "");
      right = right.trim().replace(/^@/, "");
      if (!left.trim() || !right.trim()) return;
      autoRan.current = true;
      setLoading(true);
      setErrorCode(null);
      setUserA(null);
      setUserB(null);
      router.replace(
        `/compare?a=${encodeURIComponent(left.trim())}&b=${encodeURIComponent(right.trim())}`,
        { scroll: false },
      );
      try {
        const [ra, rb] = await Promise.all([fetchUser(left.trim()), fetchUser(right.trim())]);
        setUserA(ra);
        setUserB(rb);
      } catch (err: unknown) {
        setErrorCode((err as { appCode?: ErrorCode }).appCode ?? toErrorCode(err));
      } finally {
        setLoading(false);
      }
    },
    [router],
  );

  // A shared /compare?a=…&b=… link runs itself.
  useEffect(() => {
    const qa = searchParams.get("a");
    const qb = searchParams.get("b");
    if (!autoRan.current && qa && qb) {
      run(qa, qb);
    }
  }, [searchParams, run]);

  const ready = Boolean(a.trim() && b.trim());

  return (
    <div className="space-y-4">
      <div className="sunset short">
        <h1>{t("compare.pageTitle")}</h1>
        <p>
          {locale === "tr"
            ? "Kod, diller ve topluluk istatistiklerini yan yana incele."
            : "See code, languages and community stats side by side."}
        </p>
      </div>
      <form
        className="card compare-input"
        onSubmit={(e) => {
          e.preventDefault();
          run(a, b);
        }}
      >
        <label>
          {t("compare.sideA")}
          <span>
            <b>@</b>
            <input
              value={a}
              onChange={(e) => setA(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="octocat"
            />
          </span>
        </label>
        <button
          type="button"
          className="tool"
          title={locale === "tr" ? "Yer değiştir" : "Swap"}
          aria-label={locale === "tr" ? "Yer değiştir" : "Swap"}
          disabled={loading}
          onClick={() => {
            setA(b);
            setB(a);
          }}
        >
          <ArrowLeftRight size={18} />
        </button>
        <label>
          {t("compare.sideB")}
          <span>
            <b>@</b>
            <input
              value={b}
              onChange={(e) => setB(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="torvalds"
            />
          </span>
        </label>
        <button type="submit" disabled={!ready || loading} className="btn btn-primary">
          <ChartNoAxesCombined size={17} />
          {loading ? t("compare.running") : t("compare.run")}
        </button>
      </form>

      {errorCode && <ErrorNotice code={errorCode} onRetry={() => run(a, b)} />}

      {loading && (
        <div className="space-y-3" aria-hidden>
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-64 rounded-card" />
        </div>
      )}

      {userA && userB && <UserCompare userA={userA} userB={userB} />}
    </div>
  );
}
