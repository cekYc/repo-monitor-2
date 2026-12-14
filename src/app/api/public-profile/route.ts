import { NextRequest, NextResponse } from "next/server";
import { loadPublicProfile, PublicProfileError } from "@/lib/public-profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store, max-age=0" };

// This endpoint must never resolve session cookies, query tokens or PATs.
export async function GET(request: NextRequest) {
  try {
    const data = await loadPublicProfile(request.nextUrl.searchParams.get("user") ?? "");
    return NextResponse.json(data, { headers });
  } catch (error) {
    const status = error instanceof PublicProfileError ? error.status : 502;
    return NextResponse.json({ unavailable: true }, { status, headers });
  }
}
