import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Octokit } from "@octokit/rest";
import { resolveToken } from "@/lib/request-token";
import { cachedResume, scanResume } from "@/lib/resume-scan";
import { githubStatus } from "@/lib/health-scan";
import { classifyGithubError } from "@/lib/api-error";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const { owner, repo, defaultBranch = null } = body ?? {};
  if (typeof owner !== "string" || !/^[a-z0-9-]{1,39}$/i.test(owner) ||
      typeof repo !== "string" || !/^[\w.-]{1,100}$/.test(repo) || repo === "." || repo === ".." ||
      (defaultBranch !== null && (typeof defaultBranch !== "string" || defaultBranch.length > 1024))) {
    return NextResponse.json({ code: "bad_request" }, { status: 400 });
  }
  const { token } = await resolveToken(request);
  // Never put private names or credentials into URLs or shared public entries.
  const key = "resume:" + createHash("sha256").update(JSON.stringify([
    token ?? null, owner.toLowerCase(), repo.toLowerCase(), defaultBranch,
  ])).digest("hex");
  try {
    const result = await cachedResume(key, () =>
      scanResume(new Octokit({ auth: token }), owner, repo, defaultBranch));
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (githubStatus(error) === 401) return NextResponse.json({ code: "bad_credentials" }, { status: 401 });
    const { code, status } = classifyGithubError(error);
    return NextResponse.json({ code }, { status });
  }
}
