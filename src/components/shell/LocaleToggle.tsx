"use client";
import { Globe } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";

export default function LocaleToggle() {
  const { locale, setLocale, t } = useLocale();
  return (
    <button
      className="tool"
      title={t("locale.switch")}
      aria-label={t("locale.switch")}
      onClick={() => setLocale(locale === "tr" ? "en" : "tr")}
    >
      <Globe size={16} />
      {locale.toUpperCase()}
    </button>
  );
}
