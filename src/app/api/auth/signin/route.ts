import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { loginConfig, appOrigin, requestOrigin } from "@/lib/app-config";
import { cookieOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = requestOrigin(request);
  const target = request.nextUrl.searchParams.get("next") === "private" ? "private" : "home";
  const base = appOrigin(origin, target === "private");
  const config = loginConfig(base, target === "private");
  if (!config) {
    const legacy = process.env.NEXTAUTH_URL;
    if (target === "home" && legacy && new URL(legacy).origin !== base && loginConfig(new URL(legacy).origin, false)) {
      return NextResponse.redirect(new URL("/api/auth/signin", legacy));
    }
    return NextResponse.redirect(base + "/?auth_error=unavailable");
  }
  if (base !== origin) {
    return NextResponse.redirect(base + "/api/auth/signin?next=" + target);
  }
  const state = randomBytes(32).toString("hex");
  const verifier = randomBytes(48).toString("base64url");
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: base + "/api/auth/callback", state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    ...(config.kind === "profile" ? { scope: "read:user" } : {}),
  }).toString();
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set("oauth_state", [state, verifier, target].join("."), { ...cookieOptions, maxAge: 600 });
  return response;
}
