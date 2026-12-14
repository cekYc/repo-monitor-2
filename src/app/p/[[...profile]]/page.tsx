import { cookies } from "next/headers";
import type { Metadata } from "next";
import PublicShowcase from "@/components/public/PublicShowcase";
import { t } from "@/lib/i18n";
import { validLogin } from "@/lib/showcase";
import "../showcase.css";

type Params = { params: Promise<{ profile?: string[] }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { profile } = await params;
  const locale = (await cookies()).get("repo-monitor-locale")?.value === "en" ? "en" : "tr";
  const name = profile?.length === 1 && validLogin(profile[0]) ? "@" + profile[0] : t("showcase.title", locale);
  const title = name + " · Repo Monitor";
  const description = t("showcase.description", locale);
  return {
    title, description, referrer: "no-referrer",
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

export default async function Page({ params }: Params) {
  const { profile } = await params;
  const login = profile?.join("/") ?? "";
  return <PublicShowcase key={login} login={login} />;
}
