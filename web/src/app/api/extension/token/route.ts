/**
 * POST /api/extension/token — keeps the extension signed in while the dashboard is closed.
 *
 *   Authorization: Bearer <session token>   → { refreshToken }
 *   { "refreshToken": "..." }               → { token }
 *
 * Cookies are never accepted here: a refresh token is only given to a caller that
 * already holds the session token itself.
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { clerkClient, verifyToken } from "@clerk/nextjs/server";
import { tokenAuthorizedParties } from "@/lib/clerk-env";
import { getCorsHeaders, handleOptions } from "@/lib/cors";
import { handleExtensionToken } from "@/lib/extension-token";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

export async function POST(request: NextRequest) {
  const headers = { ...getCorsHeaders(request), "Cache-Control": "no-store" };
  const secret = process.env.CLERK_SECRET_KEY;
  if (!secret) {
    return NextResponse.json(
      { error: "auth_unavailable", code: "AUTH_UNAVAILABLE" },
      { status: 503, headers }
    );
  }

  const body: { refreshToken?: unknown } | null = await request.json().catch(() => null);
  const refreshToken = typeof body?.refreshToken === "string" ? body.refreshToken : null;
  const bearerToken =
    request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;

  const reply = await handleExtensionToken(
    { bearerToken, refreshToken },
    {
      secret,
      verifySessionToken: async (token) => {
        try {
          const claims = await verifyToken(token, { secretKey: secret, authorizedParties: tokenAuthorizedParties(token) });
          return claims.sub && claims.sid ? { userId: claims.sub, sessionId: claims.sid } : null;
        } catch {
          return null;
        }
      },
      getSession: async (sessionId) => {
        const client = await clerkClient();
        try {
          const session = await client.sessions.getSession(sessionId);
          return { userId: session.userId, status: session.status };
        } catch (err) {
          if ((err as { status?: number })?.status === 404) return null;
          throw err;
        }
      },
      createSessionToken: async (sessionId) => {
        const client = await clerkClient();
        return (await client.sessions.getToken(sessionId)).jwt;
      },
      allow: async (userId) => (await rateLimit("sync", `token:${userId}`)).success,
    }
  );
  return NextResponse.json(reply.body, { status: reply.status, headers });
}
