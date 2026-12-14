import { publicOctokit } from "@/lib/public-octokit";
import { resolveToken } from "@/lib/request-token";

export async function GET() {
  const { token } = await resolveToken();
  const octokit = publicOctokit(token);

  try {
    const { data } = await octokit.rateLimit.get();
    const core = data.resources.core;

    return Response.json(
      {
        limit: core.limit,
        remaining: core.remaining,
        reset: core.reset, // unix seconds
        used: core.used,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return Response.json({ code: "unknown", error: "rate limit unavailable" }, { status: 500 });
  }
}
