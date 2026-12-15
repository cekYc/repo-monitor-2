import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { appConfig } from "@/lib/app-config";

export async function GET() {
  const session = await getSession();
  return NextResponse.json({
    appReady: Boolean(appConfig()),
    user: session ? {
      login: session.login, avatarUrl: session.avatarUrl, hasMetadata: Boolean(session.appToken),
    } : null,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
