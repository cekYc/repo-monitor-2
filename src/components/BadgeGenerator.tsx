"use client";

import { useState } from "react";
import { useLocale } from "@/components/LocaleProvider";

interface BadgeGeneratorProps {
  username: string;
}

export default function BadgeGenerator({ username }: BadgeGeneratorProps) {
  const { t, locale } = useLocale();
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const baseUrl =
    typeof window !== "undefined" ? window.location.origin : "https://ceky-repo-monitor.vercel.app";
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
      setCopied("error");
    }
  };

  const [format, setFormat] = useState<"md" | "html">("md");
  const code = format === "md" ? markdownCode : htmlCode;
  return (
    <>
      <p className="t-small text-muted">{t("badge.description")}</p>
      <div className="badge-preview">
        {failed ? (
          <p className="note">
            {locale === "tr" ? "Rozet önizlemesi yüklenemedi." : "Badge preview unavailable."}
          </p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={badgeShareUrl}
            alt={username}
            onError={() => setFailed(true)}
            className="max-w-full"
          />
        )}
      </div>
      <div className="panel-heading flex-wrap">
        <div className="view-choice">
          <button aria-pressed={format === "md"} onClick={() => setFormat("md")}>
            Markdown
          </button>
          <button aria-pressed={format === "html"} onClick={() => setFormat("html")}>
            HTML
          </button>
        </div>
        <button className="btn btn-primary" onClick={() => handleCopy(code, format)}>
          {copied === format ? t("badge.copied") : t("badge.copy")}
        </button>
      </div>
      <pre className="snippet">{code}</pre>
      {copied === "error" && (
        <p role="alert" className="note">
          {locale === "tr" ? "Kodu seçip kopyalayabilirsin." : "Select the code to copy it manually."}
        </p>
      )}
    </>
  );
}
