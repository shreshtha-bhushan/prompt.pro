/**
 * Extension refresh token.
 *
 * Clerk session tokens live for about a minute and only a page running Clerk can
 * renew them, so the extension used to lose access soon after the dashboard tab was
 * closed. The extension swaps a valid session token for this signed refresh token,
 * and swaps that for a new session token when it needs one.
 *
 * It names one Clerk session and is worthless once that session ends: the caller must
 * check with Clerk that the session is still active on every use.
 */

import crypto from "node:crypto";

export const EXTENSION_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface ExtensionTokenClaims {
  userId: string;
  sessionId: string;
}

/** Separate key per purpose, so this signature is no use anywhere else. */
function signingKey(secret: string): Buffer {
  return Buffer.from(
    crypto.hkdfSync("sha256", secret, "", "promptpro/extension-refresh/v1", 32)
  );
}

function sign(payload: string, secret: string): Buffer {
  return crypto.createHmac("sha256", signingKey(secret)).update(payload).digest();
}

export function issueExtensionToken(
  claims: ExtensionTokenClaims,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): string {
  const payload = Buffer.from(
    JSON.stringify({ ...claims, exp: nowSeconds + EXTENSION_TOKEN_TTL_SECONDS })
  ).toString("base64url");
  return `${payload}.${sign(payload, secret).toString("base64url")}`;
}

export function verifyExtensionToken(
  token: string,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): ExtensionTokenClaims | null {
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) return null;

  const given = Buffer.from(signature, "base64url");
  const expected = sign(payload, secret);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;

  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof claims.userId !== "string" || typeof claims.sessionId !== "string") return null;
    if (typeof claims.exp !== "number" || claims.exp <= nowSeconds) return null;
    return { userId: claims.userId, sessionId: claims.sessionId };
  } catch {
    return null;
  }
}

export interface ExtensionTokenDeps {
  secret: string;
  /** Resolves a signed, unexpired Clerk session token; null when it is not valid */
  verifySessionToken: (token: string) => Promise<ExtensionTokenClaims | null>;
  /** Null when Clerk does not know the session; throws when Clerk cannot be reached */
  getSession: (sessionId: string) => Promise<{ userId: string; status: string } | null>;
  createSessionToken: (sessionId: string) => Promise<string>;
  /** False when this user has asked too often */
  allow: (userId: string) => Promise<boolean>;
}

export type ExtensionTokenReply =
  | { status: 200; body: { refreshToken: string } | { token: string } }
  | { status: 401 | 429 | 503; body: { error: string; code: string } };

const UNAUTHORIZED: ExtensionTokenReply = {
  status: 401,
  body: { error: "unauthorized", code: "AUTH_REQUIRED" },
};
const TOO_MANY: ExtensionTokenReply = {
  status: 429,
  body: { error: "too_many_requests", code: "RATE_LIMITED" },
};

/**
 * With a refresh token: returns a new session token. Without one: returns a refresh
 * token for the session named by `bearerToken`.
 */
export async function handleExtensionToken(
  input: { bearerToken: string | null; refreshToken: string | null },
  deps: ExtensionTokenDeps
): Promise<ExtensionTokenReply> {
  if (!input.refreshToken) {
    const claims = input.bearerToken ? await deps.verifySessionToken(input.bearerToken) : null;
    if (!claims) return UNAUTHORIZED;
    if (!(await deps.allow(claims.userId))) return TOO_MANY;
    return { status: 200, body: { refreshToken: issueExtensionToken(claims, deps.secret) } };
  }

  const claims = verifyExtensionToken(input.refreshToken, deps.secret);
  if (!claims) return UNAUTHORIZED;
  if (!(await deps.allow(claims.userId))) return TOO_MANY;

  try {
    const session = await deps.getSession(claims.sessionId);
    // Signed out, revoked or expired
    if (!session || session.status !== "active" || session.userId !== claims.userId) {
      return UNAUTHORIZED;
    }
    return { status: 200, body: { token: await deps.createSessionToken(claims.sessionId) } };
  } catch (err) {
    console.error("[extension-token] Clerk request failed:", err);
    return { status: 503, body: { error: "auth_unavailable", code: "AUTH_UNAVAILABLE" } };
  }
}
