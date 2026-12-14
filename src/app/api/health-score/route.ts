import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { Octokit } from "@octokit/rest";
import { healthCacheKey } from "@/lib/cache";
import { resolveToken } from "@/lib/request-token";
import { classifyGithubError } from "@/lib/api-error";
import { cachedHealth, githubStatus, scanHealth } from "@/lib/health-scan";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const username = request.nextUrl.searchParams.get("username");
  if (!username) return NextResponse.json({ code: "bad_request" }, { status: 400 });

  const { token } = await resolveToken(request);
  // A quota-limited or permission-limited result belongs to this credential
  // only. Keep the credential itself out of the shared cache and its keys.
  const scope = token ? createHash("sha256").update(token).digest("hex") : "public";
  const cacheKey = scope + ":" + healthCacheKey(username);
  const refresh = request.nextUrl.searchParams.get("refresh") === "1";

  try {
    const { result, status } = await cachedHealth(cacheKey, refresh, () =>
      scanHealth(new Octokit({ auth: token }), username)
    );
    return NextResponse.json(result, { headers: { "X-Cache": status } });
  } catch (error) {
    const status = githubStatus(error);
    if (status === 401) return NextResponse.json({ code: "bad_credentials" }, { status });
    if (status === 429) {
      return NextResponse.json({ code: "rate_limit" }, { status: 429 });
    }
    const failure = classifyGithubError(error);
    return NextResponse.json({ code: failure.code }, { status: failure.status });
  }
}
