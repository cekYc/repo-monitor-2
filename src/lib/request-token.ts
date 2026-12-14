import { getSession } from "@/lib/auth";

/** Public reports can only use a verified, profile-only OAuth grant.
 * Never pass a GitHub App user token into the general GitHub client. */
export async function resolveToken() {
  const session = await getSession();
  if (session?.publicToken) return { token: session.publicToken, source: "session", session } as const;
  return { token: undefined, source: "none", session: null } as const;
}
