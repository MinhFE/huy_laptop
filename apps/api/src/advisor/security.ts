import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import type { AuthRequest } from "../auth/security";
export const ADVISOR_COOKIE = "huy_advisor";
export const hashToken = (token?: string) =>
  token && /^[A-Za-z0-9_-]{43}$/.test(token)
    ? createHash("sha256").update(token).digest("hex")
    : null;
export function advisorToken(request: AuthRequest) {
  const raw = request.headers.cookie;
  if (typeof raw !== "string") return undefined;
  const matches = raw
    .split(";")
    .map((v) => v.trim())
    .filter((v) => v.startsWith(ADVISOR_COOKIE + "="));
  return matches.length === 1
    ? matches[0].slice(ADVISOR_COOKIE.length + 1)
    : undefined;
}
export function advisorCookie(token = "", clear = false) {
  return `${ADVISOR_COOKIE}=${clear ? "" : token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : 604800}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
export async function revokeAdvisor(client: PoolClient, token?: string) {
  const hash = hashToken(token);
  if (hash)
    await client.query(
      "UPDATE advisor_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL",
      [hash],
    );
}
