"use client";

import { useState } from "react";
import { useLocale } from "@/components/LocaleProvider";

interface BadgeGeneratorProps {
  username: string;
}

export default function BadgeGenerator({ username }: BadgeGeneratorProps) {
  const { t, locale } = useLocale();
  const [failed,setFailed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://ceky-repo-monitor.vercel.app";
  const badgeShareUrl = `${baseUrl}/api/badge/${username}`;
  const profileUrl = `${baseUrl}/?user=${username}`;

  const markdownCode = `[![${username}'s Languages](${badgeShareUrl})](${profileUrl})`;
  const htmlCode = `<a href="${profileUrl}"><img src="${badgeShareUrl}" alt="${username}'s Languages" /></a>`;

  const handleCopy = async (text: string, type: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(type);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // fallback
    }
  };

  return (
    <div className="bg-surface rounded-2xl p-6 border border-hairline">
      <h2 className="text-base font-semibold text-fg mb-1">
        {t("badge.title")}
      </h2>
      <p className="text-sm text-muted mb-5">
        {t("badge.description")}
      </p>

      {/* Preview */}
      <div className="mb-5">
        <h3 className="text-xs font-semibold text-faint uppercase tracking-wide mb-2">
          {t("badge.preview")}
        </h3>
        <div className="bg-panel rounded-xl p-4 border border-hairline overflow-x-auto">
          {failed ? <p className="t-small text-muted">{locale==="tr"?"Rozet önizlemesi yüklenemedi.":"Badge preview unavailable."}</p> :
            // eslint-disable-next-line @next/next/no-img-element
            <img src={badgeShareUrl} alt={username} onError={()=>setFailed(true)} className="max-w-full" />}
        </div>
      </div>

      {/* Markdown */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-1.5">
          <h3 className="text-xs font-semibold text-faint uppercase tracking-wide">
            {t("badge.markdown")}
          </h3>
          <button
            onClick={() => handleCopy(markdownCode, "md")}
            className="text-xs text-accent-text hover:underline font-medium cursor-pointer transition-colors"
          >
            {copied === "md" ? `✓ ${t("badge.copied")}` : t("badge.copy")}
          </button>
        </div>
        <pre className="bg-panel rounded-lg p-3 text-xs font-mono text-fg overflow-x-auto border border-hairline select-all">
          {markdownCode}
        </pre>
      </div>

      {/* HTML */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <h3 className="text-xs font-semibold text-faint uppercase tracking-wide">
            {t("badge.html")}
          </h3>
          <button
            onClick={() => handleCopy(htmlCode, "html")}
            className="text-xs text-accent-text hover:underline font-medium cursor-pointer transition-colors"
          >
            {copied === "html" ? `✓ ${t("badge.copied")}` : t("badge.copy")}
          </button>
        </div>
        <pre className="bg-panel rounded-lg p-3 text-xs font-mono text-fg overflow-x-auto border border-hairline select-all">
          {htmlCode}
        </pre>
      </div>
    </div>
  );
}
