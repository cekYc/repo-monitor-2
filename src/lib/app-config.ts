const metadataSite = "https://repom.eraycicek.dev";
const aliases = new Set([
  "https://ceky-repo-monitor.vercel.app",
  "https://repo-monitor-2.vercel.app",
]);

export function requestOrigin(request: Request) {
  // Next normalizes 127.0.0.1 to localhost in nextUrl. Only trust an exact
  // match with a registered callback host, never forwarded URL parameters.
  const host = request.headers.get("host");
  const configured = process.env.NEXTAUTH_URL;
  if (configured && new URL(configured).host === host) return new URL(configured).origin;
  if (host && ("https://" + host === metadataSite || aliases.has("https://" + host))) return "https://" + host;
  return new URL(request.url).origin;
}

// The GitHub App has one production callback and setup URL. Both the PKCE
// cookie and the resulting session must be issued on that same host.
export function privateRedirect(origin: string) {
  return aliases.has(origin) ? metadataSite : null;
}

export function appOrigin(origin: string, privateArea = false) {
  if (aliases.has(origin)) return privateArea ? metadataSite : origin;
  if (process.env.NEXTAUTH_URL && new URL(process.env.NEXTAUTH_URL).origin === origin) return origin;
  return metadataSite;
}

export function appConfig() {
  const { GITHUB_APP_CLIENT_ID: clientId, GITHUB_APP_CLIENT_SECRET: clientSecret,
    GITHUB_APP_ID: id, GITHUB_APP_SLUG: slug } = process.env;
  const secret = process.env.APP_SESSION_KEY || process.env.JWT_SECRET;
  if (!clientId || !clientSecret || !id || !/^\d+$/.test(id) || !slug || !/^[a-z0-9-]+$/i.test(slug)
    || !secret || Buffer.byteLength(secret) < 32) return null;
  return { clientId, clientSecret, id: Number(id), slug };
}

// The original hostname can retain the public GraphQL experience. No repo scope.
export function loginConfig(base: string, privateArea: boolean) {
  const { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: clientSecret, NEXTAUTH_URL } = process.env;
  if (!privateArea && clientId && clientSecret && NEXTAUTH_URL && base === new URL(NEXTAUTH_URL).origin) {
    return { clientId, clientSecret, kind: "profile" as const };
  }
  const app = appConfig();
  return app ? { ...app, kind: "metadata" as const } : null;
}

export function acceptedGrant(kind: "profile" | "metadata", grant: { access_token?: unknown; scope?: unknown }) {
  const token = grant.access_token;
  if (typeof token !== "string") return false;
  if (kind === "metadata") return !grant.scope && token.startsWith("ghu_");
  return grant.scope === "read:user" && token.startsWith("gho_");
}
