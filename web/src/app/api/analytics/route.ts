import { auth } from "@clerk/nextjs/server";
import { getAnalytics } from "@/lib/analytics";

export const dynamic = "force-dynamic";

/** For the browser when the answer that came with the page is missing or old */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    return Response.json(await getAnalytics(userId), { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "analytics_unavailable" }, { status: 503 });
  }
}
