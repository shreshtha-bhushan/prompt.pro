import { auth } from "@clerk/nextjs/server";
import { getAnalytics } from "@/lib/analytics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const range = searchParams.get("range") || "30d";
  if (!["7d", "30d", "90d", "1y"].includes(range))
    return Response.json({ error: "invalid_range" }, { status: 400 });
  try {
    return Response.json(await getAnalytics(userId, range), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json({ error: "analytics_unavailable" }, { status: 503 });
  }
}
