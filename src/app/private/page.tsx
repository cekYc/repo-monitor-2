import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { privateRedirect } from "@/lib/app-config";
import PrivateWorkspace from "@/components/PrivateWorkspace";
import "./private.css";

export const metadata = { robots: { index: false, follow: false } };

export default async function PrivatePage({ searchParams }: {
  searchParams: Promise<{ auth_error?: string }>;
}) {
  const target = privateRedirect("https://" + (await headers()).get("host"));
  if (target) redirect(target + "/private");
  const { auth_error } = await searchParams;
  return <PrivateWorkspace authFailed={auth_error === "invalid" || auth_error === "failed"} />;
}
