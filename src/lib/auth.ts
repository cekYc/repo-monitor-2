import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "repo_monitor_session";
export const SESSION_TTL = 8 * 60 * 60;
export const cookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/",
};

export interface SessionPayload {
  login: string;
  avatarUrl: string;
  userId: number;
  appToken?: string;
  publicToken?: string;
}

function key() {
  const secret = process.env.APP_SESSION_KEY || process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("Missing session key");
  return createHash("sha256").update("repo-monitor/app-session/v2:").update(secret).digest();
}

export function createSessionToken(payload: SessionPayload, maxAge = SESSION_TTL) {
  return new EncryptJWT({ ...payload })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience("repo-monitor-metadata").setIssuedAt()
    .setExpirationTime(Math.floor(Date.now()/1000) + Math.min(SESSION_TTL, maxAge))
    .encrypt(key());
}

export async function verifySessionToken(value: string): Promise<SessionPayload | null> {
  try {
    const { payload: p } = await jwtDecrypt(value, key(), {
      keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"],
      audience: "repo-monitor-metadata", requiredClaims: ["exp", "iat"],
    });
    if (typeof p.login !== "string" || typeof p.avatarUrl !== "string" ||
        typeof p.userId !== "number" || !Number.isSafeInteger(p.userId) ||
        (!!p.appToken === !!p.publicToken)) return null;
    const identity = { login: p.login, avatarUrl: p.avatarUrl, userId: p.userId };
    if (typeof p.appToken === "string" && p.appToken.startsWith("ghu_")) return { ...identity, appToken: p.appToken };
    if (typeof p.publicToken === "string" && p.publicToken.startsWith("gho_")) return { ...identity, publicToken: p.publicToken };
    return null;
  } catch {
    // Pre-migration signed cookies and all invalid/expired sessions fail closed.
    return null;
  }
}

export async function getSession() {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  return value ? verifySessionToken(value) : null;
}
