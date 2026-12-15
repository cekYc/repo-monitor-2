import { getSession } from "@/lib/auth";
import { appConfig } from "@/lib/app-config";
import { MetadataError, privateReport } from "@/lib/private-metadata";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const config = appConfig();
  const respond = (value: unknown, status = 200) => Response.json(value, {
    status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
  if (!config) return respond({ code: "unavailable" }, 503);
  const session = await getSession();
  if (!session?.appToken) return respond({ code: "signin" }, 401);
  const params = new URL(request.url).searchParams;
  const profile = params.get("profile");
  if (profile !== null && profile.toLowerCase() !== session.login.toLowerCase()) {
    return respond({ code: "denied" }, 403);
  }
  const offset = Number(params.get("offset") ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0) return respond({ code: "bad_request" }, 400);
  try {
    const report = await privateReport({
      userId: session.userId, appToken: session.appToken, appId: config.id,
      ownerLogin: profile === null ? undefined : session.login,
      signal: request.signal,
    }, offset);
    return respond({ ...report, login: session.login, install: "https://github.com/apps/" + config.slug + "/installations/new" });
  } catch (error) {
    const status = error instanceof MetadataError ? error.status : 502;
    if (status === 401) return respond({ code: "signin" }, 401);
    if (status === 429) return respond({ code: "limit" }, 429);
    if (status === 403 || status === 404) return respond({ code: "denied" }, 403);
    return respond({ code: "failed" }, 502);
  }
}
