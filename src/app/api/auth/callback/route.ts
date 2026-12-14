import { NextRequest, NextResponse } from "next/server";
import { loginConfig, acceptedGrant, appOrigin, requestOrigin } from "@/lib/app-config";
import { createSessionToken, cookieOptions, SESSION_COOKIE, SESSION_TTL } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const origin = requestOrigin(request);
  const [state, verifier, next] = (request.cookies.get("oauth_state")?.value ?? "").split(".");
  const base = appOrigin(origin, next === "private");
  const config = loginConfig(base, next === "private");
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const redirect = (path: string) => {
    const response = NextResponse.redirect(base + path);
    response.cookies.delete("oauth_state");
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  };
  if (!config || !code || params.has("error") || base !== origin ||
      !state || state !== params.get("state") || !verifier || !/^[a-zA-Z0-9_-]{64}$/.test(verifier)) {
    return redirect(next === "private" ? "/private?auth_error=invalid" : "/?auth_error=invalid");
  }
  try {
    const exchange = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST", redirect: "error", cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: config.clientId, client_secret: config.clientSecret, code,
        redirect_uri: base + "/api/auth/callback", code_verifier: verifier,
      }),
    });
    if (!exchange.ok) throw new Error();
    const grant = await exchange.json();
    if (!acceptedGrant(config.kind, grant)) throw new Error();
    const maxAge = Math.min(SESSION_TTL, grant.expires_in ?? SESSION_TTL);
    if (!Number.isSafeInteger(maxAge) || maxAge < 1) throw new Error();
    const identity = await fetch("https://api.github.com/user", {
      headers: { Authorization: "Bearer " + grant.access_token, Accept: "application/vnd.github+json" },
      cache: "no-store", redirect: "error",
    });
    if (!identity.ok) throw new Error();
    const user = await identity.json();
    if (!user.login || !Number.isSafeInteger(user.id)) throw new Error();
    const session = await createSessionToken({
      login: user.login, avatarUrl: user.avatar_url, userId: user.id,
      ...(config.kind === "metadata" ? { appToken: grant.access_token } : { publicToken: grant.access_token }),
    }, maxAge);
    const response = redirect(next === "private" ? "/private" : "/");
    response.cookies.set(SESSION_COOKIE, session, { ...cookieOptions, maxAge });
    return response;
  } catch {
    return redirect(next === "private" ? "/private?auth_error=failed" : "/?auth_error=failed");
  }
}
